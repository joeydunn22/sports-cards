import { describe, expect, it } from 'vitest'
import type { Entry } from './cache'
import type { Rainbow } from './rainbow'
import { candidates, checkReading, isConfirmed, oneSlip, openConflict, samePlayer, secondLookHint, verify } from './verify'

const spot = (player: string, card_number: string, more: Partial<Entry> = {}): Entry => ({
  year: '2023',
  set_name: 'Topps Chrome',
  insert_name: '',
  card_number,
  player,
  team: null,
  sport: null,
  is_rookie: false,
  source: 'cardpedia',
  source_url: null,
  ...more,
})
const reading = {
  player: 'Mike Trout',
  year: '2023',
  set_name: 'Topps Chrome',
  insert_name: '',
  parallel: '',
  card_number: '27',
  uncertain_fields: [] as string[],
}
const checklist = [spot('Shohei Ohtani', '1'), spot('Mike Trout', '27'), spot('Mike Trout', 'FS-3', { insert_name: 'Future Stars' })]

describe('samePlayer', () => {
  it('allows for spelling, suffixes, short names and shared cards', () => {
    expect(samePlayer('Ronald Acuna Jr.', 'Ronald Acuña, Jr.')).toBe(true)
    expect(samePlayer('Michael Trout', 'Mike Trout')).toBe(true)
    expect(samePlayer('Fransisco Lindor', 'Francisco Lindor')).toBe(true)
    expect(samePlayer('Ichiro', 'Ichiro Suzuki')).toBe(true)
    expect(samePlayer('C.J. Cron', 'CJ Cron')).toBe(true)
    expect(samePlayer('Mike Trout', 'Mike Trout / Shohei Ohtani')).toBe(true)
  })

  it('tells different players apart', () => {
    expect(samePlayer('José Ramírez', 'José Rodríguez')).toBe(false)
    expect(samePlayer('Shohei Ohtani', 'Mike Trout')).toBe(false)
    expect(samePlayer('', 'Mike Trout')).toBe(false)
  })
})

describe('checkReading', () => {
  it('passes a card the checklist has', () => {
    expect(checkReading(reading, checklist, [])).toBeNull()
    expect(isConfirmed(reading, checklist)).toBe(true)
  })

  it('catches a number that belongs to another player, and says where the player is', () => {
    const check = checkReading({ ...reading, card_number: '1' }, checklist, [])
    expect(check?.note).toBe('In 2023 Topps Chrome, #1 is Shohei Ohtani, not Mike Trout. Mike Trout is #27, #FS-3.')
    expect(check?.fields).toEqual(['player', 'card_number', 'set_name'])
  })

  it('catches a number or a player the set doesn’t have', () => {
    expect(checkReading({ ...reading, card_number: '999' }, checklist, [])?.fields).toEqual(['card_number'])
    expect(checkReading({ ...reading, player: 'Aaron Judge', card_number: '999' }, checklist, [])?.fields).toEqual([
      'year',
      'set_name',
    ])
  })

  it('catches the wrong insert', () => {
    const check = checkReading({ ...reading, card_number: 'FS-3' }, checklist, [])
    expect(check?.note).toBe('In 2023 Topps Chrome, Mike Trout #FS-3 is in Future Stars, not the base set.')
  })

  it('draws no conclusions from a partial or missing checklist', () => {
    const own = [spot('Shohei Ohtani', '1', { source: 'collection', insert_name: 'Future Stars' })]
    expect(checkReading({ ...reading, card_number: '1' }, own, [])).toBeNull()
    expect(checkReading({ ...reading, card_number: '999' }, own, [])).toBeNull()
    expect(checkReading(reading, [], [])).toBeNull()
  })

  it('catches a parallel that isn’t on a full list, allowing for how names vary', () => {
    const rows = ['Refractor', 'Gold Refractor', 'Red Refractor'].map(
      (parallel): Rainbow => ({
        year: '2023',
        set_name: 'Topps Chrome',
        insert_name: '',
        parallel,
        print_run: null,
        source: 'cardpedia',
        source_url: null,
      }),
    )
    expect(checkReading({ ...reading, parallel: 'Purple Lava' }, checklist, rows)?.fields).toEqual(['parallel'])
    expect(checkReading({ ...reading, parallel: 'Gold' }, checklist, rows)).toBeNull()
    expect(checkReading({ ...reading, parallel: 'Refractors' }, checklist, rows)).toBeNull()
    expect(checkReading({ ...reading, parallel: 'Purple Lava' }, checklist, rows.slice(0, 2))).toBeNull()
  })
})

describe('verify', () => {
  it('marks what conflicts as unsure, and keeps earlier doubts', () => {
    const result = verify({ ...reading, card_number: '999', uncertain_fields: ['team'] }, checklist, [])
    expect(result.reading.uncertain_fields).toEqual(['team', 'card_number'])
    expect(result.check?.kind).toBe('conflict')
  })

  it('records a match', () => {
    expect(verify(reading, checklist, []).check?.kind).toBe('confirmed')
    expect(verify(reading, [], []).check).toBeNull()
  })
})

describe('openConflict', () => {
  it('trusts a source over the checklist only for the fields it confirmed', () => {
    const check = checkReading({ ...reading, card_number: '999' }, checklist, [])
    expect(openConflict(check, ['card_number'])).toBeNull()
    expect(openConflict(check, ['player'])).toBe(check)
  })
})

describe('candidates', () => {
  it('puts the likeliest card first and leaves out unrelated ones', () => {
    const lastYear = spot('Mike Trout', '1', { year: '2022' })
    const list = candidates({ ...reading, year: '2022', card_number: '1' }, [...checklist, lastYear, spot('Aaron Judge', '99')])
    expect(list[0]).toBe(lastYear)
    expect(list.map((e) => e.player)).not.toContain('Aaron Judge')
  })

  it('writes the shortlist and the problem for the second look', () => {
    const wrong = { ...reading, card_number: '1' }
    const hint = secondLookHint(wrong, checklist, checkReading(wrong, checklist, []))
    expect(hint).toContain('Problem found: In 2023 Topps Chrome, #1 is Shohei Ohtani')
    expect(hint).toContain('- 2023 Topps Chrome #27 Mike Trout')
    expect(secondLookHint({ ...reading, player: '', card_number: '' }, checklist, null)).toBe('')
  })

  it('knows a misread character', () => {
    expect(oneSlip('bdc150', 'bdc160')).toBe(true)
    expect(oneSlip('15', '150')).toBe(true)
    expect(oneSlip('150', '510')).toBe(false)
  })
})
