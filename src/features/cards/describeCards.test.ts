import { describe, expect, it } from 'vitest'
import { makeCard } from '../../test/makeCard'
import {
  draftTitle, expandDraft, extraRow, missing, parseDescription, playerSpots, rainbowSpot, startingTicks, storedDraft,
  type Draft, type DraftContext, type SetList,
} from './describeCards'
import type { Roster } from './rosters'

const context: DraftContext = {
  sets: ['Topps', 'Topps Series 1', 'Topps Chrome', 'Bowman Chrome', 'Topps Update'],
  players: ['Todd Frazier', 'Elly De La Cruz'],
  sport: 'Baseball',
}
const parse = (text: string) => parseDescription(text, context)

describe('parseDescription', () => {
  it('reads a complete set', () => {
    const d = parse('2021 Topps mlb complete set')
    expect(d).toMatchObject({ kind: 'complete', year: '2021', sets: ['Topps'], sport: 'Baseball', guesses: [] })
    expect(missing(d)).toEqual([])
  })

  it('asks for the product of a team set instead of guessing it', () => {
    const d = parse('2025 Yankees team set')
    expect(d).toMatchObject({ kind: 'team', year: '2025', team: 'New York Yankees', sets: [] })
    expect(missing(d)).toEqual(['sets'])
  })

  it('reads a rainbow', () => {
    const d = parse('2014 bowman chrome Todd Frazier rainbow')
    expect(d).toMatchObject({ kind: 'rainbow', year: '2014', sets: ['Bowman Chrome'], player: 'Todd Frazier', guesses: ['sport'] })
  })

  it('keeps every word of a set nobody has listed', () => {
    expect(parse('2019 Topps Gallery complete set').sets).toEqual(['Topps Gallery'])
    expect(parse('complete set of 1987 topps traded').sets).toEqual(['Topps Traded'])
    expect(parse('2024 Topps Series One complete set').sets).toEqual(['Topps Series 1'])
  })

  it('takes a product said with a team set', () => {
    expect(parse('my 2025 topps chrome Reds team set')).toMatchObject({ kind: 'team', team: 'Cincinnati Reds', sets: ['Topps Chrome'] })
  })

  it('marks a team’s “complete set” as a guess', () => {
    const d = parse('2025 Topps Yankees complete set')
    expect(d).toMatchObject({ kind: 'team', team: 'New York Yankees', sets: ['Topps'] })
    expect(d.guesses).toContain('kind')
  })

  it('asks what is meant when the sentence doesn’t say', () => {
    expect(missing(parse('2014 Bowman Chrome Todd Frazier'))).toContain('kind')
    expect(missing(parse('Topps complete set'))).toEqual(['year'])
    expect(missing(parse('2014 Bowman Chrome rainbow'))).toContain('player')
  })

  it('tells set and player apart, and says when it’s a guess', () => {
    expect(parse('2024 Topps Chrome Elly De La Cruz rainbow')).toMatchObject({ sets: ['Topps Chrome'], player: 'Elly De La Cruz', guesses: ['sport'] })
    const unknown = parse('2022 Topps Fire Mike Trout rainbow')
    expect(unknown.guesses).toEqual(expect.arrayContaining(['sets', 'player']))
    expect(parse('2022 Panini Chronicles Mike Trout rainbow')).toMatchObject({ sets: ['Panini Chronicles'], player: 'Mike Trout' })
  })

  it('hears an autograph rainbow and other sports', () => {
    expect(parse('2014 Bowman Chrome Todd Frazier autograph rainbow')).toMatchObject({ autos: true, player: 'Todd Frazier' })
    expect(parse('2023-24 Panini Prizm NBA complete set')).toMatchObject({ year: '2023-24', sport: 'Basketball', sets: ['Panini Prizm'] })
  })
})

const spot = (card_number: string, player: string, insert_name = '', source = 'cardpedia') => ({
  year: '2025', set_name: 'Topps', insert_name, card_number, player, team: null, sport: null, is_rookie: false, source,
})
const list: SetList = {
  set_name: 'Topps',
  spots: [
    ...Array.from({ length: 696 }, (_, i) => spot(String(i + 5), `Filler Player${String.fromCharCode(97 + (i % 26))}${i}`)),
    spot('1', 'Aaron Judge'),
    spot('2', 'Gerrit Cole'),
    spot('3', 'David Bednar UER: Photo is someone else'),
    spot('4', 'New York Yankees TC'),
    spot('ALT-1', 'Weston Wilson ERR: Numbered "ALT-1"'),
    spot('90A-AJ', 'Aaron Judge', '1990 Topps Autographs'),
  ],
  parallels: [
    { year: '2025', set_name: 'Topps', insert_name: '', parallel: 'Gold', print_run: 2025, source: 'cardpedia' },
    { year: '2025', set_name: 'Topps', insert_name: '', parallel: 'Platinum', print_run: 1, source: 'cardpedia' },
    { year: '2025', set_name: 'Topps', insert_name: '1990 Topps Autographs', parallel: 'Red', print_run: 5, source: 'cardpedia' },
  ],
}
const roster: Roster = {
  team: 'New York Yankees',
  year: 2025,
  players: [
    { name: 'Aaron Judge', stints: [{ team: 'New York Yankees', from: '2022-12-20', to: null }] },
    { name: 'Gerrit Cole', stints: [{ team: 'New York Yankees', from: '2019-12-18', to: null }] },
    { name: 'David Bednar', stints: [{ team: 'New York Yankees', from: '2025-07-31', to: null }, { team: 'Pittsburgh Pirates', from: '2021-01-19', to: '2025-07-29' }] },
  ],
}
const draft = (more: Partial<Draft>): Draft => ({ ...storedDraft({ year: '2025', sets: ['Topps'], sport: 'Baseball' }, 'complete'), ...more })

describe('expandDraft', () => {
  it('lists a complete set without inserts, with odd numbers apart', () => {
    const rows = expandDraft(draft({}), [list], null, [])
    expect(rows).toHaveLength(701)
    expect(rows.filter((r) => r.check).map((r) => r.card.card_number)).toEqual(['ALT-1'])
    expect(startingTicks('complete', rows)).toHaveLength(700)
    expect(rows.find((r) => r.card.card_number === '3')!.card.player).toBe('David Bednar')
  })

  it('takes one series as half the numbering', () => {
    const series = (n: number) => expandDraft(draft({ sets: [`Topps Series ${n}`] }), [{ ...list, set_name: `Topps Series ${n}` }], null, []).filter((r) => !r.check)
    expect(series(1).map((r) => r.card.card_number).at(-1)).toBe('350')
    expect(series(2).map((r) => r.card.card_number).at(0)).toBe('351')
  })

  it('leaves cards already owned unticked, also under the series’ name', () => {
    const owned = makeCard({ year: '2025', set_name: 'Topps Series 1', card_number: '1', player: 'Aaron Judge' })
    const rows = expandDraft(draft({}), [list], null, [owned])
    expect(rows[0].owned?.id).toBe(owned.id)
    expect(startingTicks('complete', rows)).toHaveLength(699)
  })

  it('lists a team’s cards, and sets unsure ones apart with the reason', () => {
    const rows = expandDraft(draft({ kind: 'team', team: 'New York Yankees' }), [list], roster, [])
    expect(rows.map((r) => [r.card.player, r.check])).toEqual([
      ['Aaron Judge', undefined],
      ['Gerrit Cole', undefined],
      ['David Bednar', 'Pittsburgh Pirates until Jul 2025'],
      ['New York Yankees TC', undefined],
    ])
    expect(rows[0].card.team).toBe('New York Yankees')
  })

  it('lists a rainbow with nothing ticked', () => {
    const rows = expandDraft(draft({ kind: 'rainbow', player: 'aaron judge' }), [list], null, [])
    expect(rows.map((r) => [r.card.parallel, r.card.print_run ?? null])).toEqual([[null, null], ['Gold', 2025], ['Platinum', 1]])
    expect(startingTicks('rainbow', rows)).toEqual([])
  })

  it('follows the autograph when that was said or picked', () => {
    const autos = draft({ kind: 'rainbow', player: 'Aaron Judge', autos: true })
    expect(rainbowSpot(autos, list)?.card_number).toBe('90A-AJ')
    expect(expandDraft(autos, [list], null, []).map((r) => [r.card.parallel, r.card.is_auto])).toEqual([[null, true], ['Red', true]])
    expect(playerSpots(list, 'Aaron Judge')).toHaveLength(2)
  })

  it('takes a card the list lacks', () => {
    const typed = { card_number: '#800', player: 'New Guy', parallel: '', print_run: '' }
    expect(extraRow(draft({}), [list], typed, [])?.card).toMatchObject({ card_number: '800', player: 'New Guy', set_name: 'Topps' })
    expect(extraRow(draft({ kind: 'rainbow', player: 'Aaron Judge' }), [list], { ...typed, parallel: 'Pink', print_run: '50' }, [])?.card).toMatchObject({ parallel: 'Pink', print_run: 50, card_number: '1' })
    expect(extraRow(draft({}), [list], { ...typed, player: '' }, [])).toBeNull()
  })
})

it('titles a description', () => {
  expect(draftTitle(draft({}))).toBe('2025 Topps complete set')
  expect(draftTitle(draft({ kind: 'team', team: 'New York Yankees', sets: ['Topps', 'Topps Update'] }))).toBe('2025 Topps, Topps Update New York Yankees team set')
  expect(draftTitle(draft({ kind: 'rainbow', player: 'Todd Frazier' }))).toBe('2025 Topps Todd Frazier rainbow')
})
