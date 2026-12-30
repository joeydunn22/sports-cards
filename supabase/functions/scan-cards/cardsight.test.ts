import { afterEach, describe, expect, it, vi } from 'vitest'
import { cardSightHint, compare, identify, needsAnotherPhoto, readResponse, surer, traceOf, withCardSight, type IdentifyResponse } from './cardsight'
import { triage } from './triage'

type Detection = NonNullable<IdentifyResponse['detections']>[number]
const answer = (card: Detection['card'] = {}, more: Partial<Detection> = {}): IdentifyResponse => ({
  success: true,
  detections: [
    {
      confidence: 'High',
      card: { id: 'c', year: '2023', manufacturer: 'Topps', releaseName: 'Chrome', setName: 'Base Set', name: 'Mike Trout', number: '27', ...card },
      ...more,
    },
  ],
})
const reading = {
  player: 'Mike Trout',
  year: '2023',
  set_name: 'Topps Chrome',
  insert_name: '',
  parallel: '',
  card_number: '27',
  print_run: null as number | null,
  uncertain_fields: [] as string[],
}
const seen = (card?: Detection['card'], more?: Partial<Detection>) => readResponse(answer(card, more))

describe('readResponse', () => {
  it('names the card the way the app does', () => {
    expect(seen().match).toMatchObject({ year: '2023', set_name: 'Topps Chrome', insert_name: '', card_number: '27' })
    expect(seen({ releaseName: 'Topps Chrome', setName: 'Future Stars' }).match).toMatchObject({
      set_name: 'Topps Chrome',
      insert_name: 'Future Stars',
    })
    expect(seen({ releaseName: 'Bowman Chrome' }).match?.set_name).toBe('Bowman Chrome')
  })

  it('has no opinion without an exact match', () => {
    expect(readResponse({ success: true, detections: [] }).kind).toBe('unknown')
    expect(readResponse({ success: false }).match).toBeUndefined()
    expect(readResponse({ success: true, detections: [{ confidence: 'Low', card: {} }] }).match).toBeUndefined()
    expect(seen({ id: undefined, name: undefined, number: undefined }).match).toBeUndefined()
  })

  it('goes by the card closest to the camera', () => {
    const [front] = answer({ name: 'Shohei Ohtani' }, { zIndex: 0 }).detections!
    const [behind] = answer({}, { zIndex: -1 }).detections!
    expect(readResponse({ success: true, detections: [behind, front] }).match?.player).toBe('Shohei Ohtani')
  })
})

describe('compare', () => {
  it('agrees across spelling and how products are named', () => {
    expect(compare(seen(), reading).kind).toBe('agrees')
    expect(compare(seen({ name: 'Michael Trout', number: '027' }), reading).kind).toBe('agrees')
    expect(compare(seen({ releaseName: 'Series 1' }), { ...reading, set_name: 'Topps' }).kind).toBe('agrees')
    expect(compare(seen({ manufacturer: 'Panini', releaseName: 'Optic' }), { ...reading, set_name: 'Donruss Optic' }).kind).toBe('agrees')
    expect(compare(seen({ year: '2023' }), { ...reading, year: '2023-24' }).kind).toBe('agrees')
    const prospect = { releaseName: 'Bowman', setName: 'Chrome Prospects' }
    expect(compare(seen(prospect), { ...reading, set_name: 'Bowman Chrome', insert_name: 'Prospects' }).kind).toBe('agrees')
  })

  it('names the fields that differ', () => {
    const other = compare(seen({ name: 'Shohei Ohtani', number: '1', year: '2024' }), reading)
    expect(other).toMatchObject({ kind: 'differs', fields: ['player', 'year', 'card_number'] })
    expect(other.note).toBe('CardSight says this is 2024 Topps Chrome #1 Shohei Ohtani.')
    expect(compare(seen({ releaseName: 'Finest' }), reading).fields).toEqual(['set_name'])
    expect(compare(seen({ releaseName: 'Bowman Chrome' }), reading).fields).toEqual(['set_name'])
    expect(compare(seen(), { ...reading, card_number: '' }).fields).toEqual(['card_number'])
  })

  it('doesn’t let a low-confidence match vote', () => {
    expect(compare(seen({ name: 'Shohei Ohtani' }, { confidence: 'Low' }), reading).kind).toBe('unknown')
  })

  it('questions the parallel only when it’s sure and the stamped number allows it', () => {
    const gold = (confidence: 'High' | 'Medium') => seen({ parallelSuggestions: [{ name: 'Gold Refractor', numberedTo: 50, confidence }] })
    expect(compare(gold('High'), reading)).toMatchObject({ kind: 'differs', fields: ['parallel'] })
    expect(compare(gold('High'), { ...reading, parallel: 'Gold' }).kind).toBe('agrees')
    expect(compare(gold('High'), { ...reading, parallel: 'Refractor' }).kind).toBe('differs')
    expect(compare(gold('High'), { ...reading, parallel: 'Orange Refractor', print_run: 25 }).kind).toBe('agrees')
    expect(compare(gold('Medium'), reading).kind).toBe('agrees')
  })
})

describe('withCardSight', () => {
  it('settles the AI’s doubts and guesses when both name the same card', () => {
    const doubtful = { ...reading, uncertain_fields: ['set_name', 'parallel'], inferred_fields: ['year'], check: null }
    const both = withCardSight(doubtful, seen())
    expect(both.uncertain_fields).toEqual(['parallel'])
    expect(triage(both, both.check)).toBe('ready')
    expect(triage(doubtful, null)).toBe('lookup')
  })

  it('sends a disagreement to a second look, even past a matching checklist', () => {
    const check = { kind: 'confirmed' as const, fields: [], note: '' }
    const both = withCardSight({ ...reading, check }, seen({ year: '2024' }))
    expect(both.check).toMatchObject({ kind: 'conflict', by: 'cardsight', fields: ['year'] })
    expect(triage(both, both.check)).toBe('lookup')
  })

  it('leaves the checklist’s objection standing', () => {
    const check = { kind: 'conflict' as const, fields: ['card_number'], note: 'No #27.' }
    expect(withCardSight({ ...reading, check, uncertain_fields: ['card_number'] }, seen())).toMatchObject({
      check,
      uncertain_fields: ['card_number'],
    })
  })

  it('changes nothing without an answer', () => {
    const plain = { ...reading, check: null }
    expect(withCardSight(plain, undefined)).toEqual(plain)
    expect(triage(withCardSight(plain, { kind: 'skipped', note: '' }), null)).toBe('ready')
  })
})

it('gives the second look its candidates', () => {
  const low = readResponse(answer({ suggestions: [{ id: 'd', year: '2022', releaseName: 'Topps Chrome', name: 'Mike Trout', number: '27' }] }, { confidence: 'Low' }))
  expect(cardSightHint(low)).toMatch(/- 2023 Topps Chrome #27 Mike Trout\n- 2022 Topps Chrome #27 Mike Trout$/)
  expect(cardSightHint(undefined)).toBe('')
})

describe('identify', () => {
  afterEach(() => vi.unstubAllGlobals())
  const respond = (status: number, body: unknown = {}) =>
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })))
  const photo = new Blob(['x'], { type: 'image/webp' })

  it('stops asking when the key is refused or the month’s limit is used up', async () => {
    respond(401)
    expect(await identify(photo, 'k')).toMatchObject({ stop: true, seen: { kind: 'skipped' } })
    respond(429)
    expect(await identify(photo, 'k')).toMatchObject({ stop: true, seen: { kind: 'skipped' } })
  })

  it('asks within the stack’s sport when there is one', async () => {
    respond(200, answer())
    await identify(photo, 'k', 'baseball')
    await identify(photo, 'k')
    expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toEqual([
      'https://api.cardsight.ai/v1/identify/card/baseball',
      'https://api.cardsight.ai/v1/identify/card',
    ])
  })

  it('tries the other photo without a sure match, and keeps the surer answer', () => {
    const none = readResponse({ success: false, detections: [] })
    const low = { ...readResponse(answer()), confidence: 'Low' as const }
    const high = { ...readResponse(answer()), confidence: 'High' as const }
    const skipped = { kind: 'skipped' as const, note: '' }
    expect([none, low, high, skipped, null].map(needsAnotherPhoto)).toEqual([true, true, false, false, false])
    expect(surer(none, low)).toBe(low)
    expect(surer(low, none)).toBe(low)
    expect(surer(none, skipped)).toBe(none)
    expect(surer(none, null)).toBe(none)
  })

  it('traces how it went without saying which card', async () => {
    respond(400, { error: 'Unsupported image' })
    expect((await identify(photo, 'k')).trace).toEqual({
      outcome: 'failed',
      details: { status: 400, error: '{"error":"Unsupported image"}' },
    })
    expect(traceOf(answer()).outcome).toBe('matched')
    expect(JSON.stringify(traceOf(answer()))).not.toMatch(/Trout|Topps|27/)
    expect(traceOf({ success: true, detections: [{ confidence: 'Low', card: {} }] }).outcome).toBe('not_identified')
    expect(traceOf({ success: true, detections: [], detectedCount: 0 }).outcome).toBe('no_card')
  })

  it('carries on past one failed card', async () => {
    respond(503)
    expect((await identify(photo, 'k')).stop).toBeUndefined()
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('offline'))))
    expect((await identify(photo, 'k')).seen.kind).toBe('skipped')
    respond(200, answer())
    expect((await identify(photo, 'k')).seen.match?.player).toBe('Mike Trout')
  })
})
