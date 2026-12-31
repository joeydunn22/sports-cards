import { describe, expect, it } from 'vitest'
import { cardpediaCandidates, listSets, parseParallelsCsv, parseSetLines, setKey, setPath } from './setIndex'

const bcd = { year: '2011', set_name: 'Bowman Chrome Draft' }

describe('listSets', () => {
  it('merges what’s known, fetches and Cardpedia imports per set, newest year first', () => {
    const sets = listSets(
      [
        { ...bcd, parallels: 2, cards: 1, has_list: true },
        { year: '2023', set_name: 'Topps Finest', parallels: 1, cards: 0, has_list: false },
      ],
      [{ year: '2024', set_name: 'Topps Chrome', status: 'pending' }],
      [{ year: '2011', set_name: 'bowman chrome draft', status: 'done', parallels: 9 }],
    )
    expect(
      sets.map((s) => [s.year, s.set_name, s.parallels, s.cards, s.hasList, s.fetch?.status ?? null, s.cardpedia?.status ?? null]),
    ).toEqual([
      ['2024', 'Topps Chrome', 0, 0, false, 'pending', null],
      ['2023', 'Topps Finest', 1, 0, false, null, null],
      ['2011', 'Bowman Chrome Draft', 2, 1, true, null, 'done'],
    ])
  })
})

describe('setKey', () => {
  it('matches the database’s set_key: only letters and digits, any case', () => {
    expect(setKey({ year: '2023-24', set_name: 'Topps Allen & Ginter’s' })).toBe('202324|toppsallenginters')
  })
})

describe('cardpediaCandidates', () => {
  it('picks sets never looked up that aren’t known to be another sport', () => {
    const finest = { year: '2023', set_name: 'Topps Finest' }
    const prizm = { year: '2023', set_name: 'Panini Prizm' }
    const fresh = { year: '2024', set_name: 'Topps Chrome' }
    const cards = [
      { ...finest, sport: 'Baseball' },
      { ...prizm, sport: 'Football' },
    ]
    expect(cardpediaCandidates([bcd, finest, prizm, fresh], cards, [{ ...bcd, status: 'done', updated_at: '2026-01-01T00:00:00Z' }])).toEqual([finest, fresh])
    // One that failed a while ago gets another try.
    expect(cardpediaCandidates([bcd], [], [{ ...bcd, status: 'failed', updated_at: '2026-01-01T00:00:00Z' }])).toEqual([bcd])
  })
})

describe('parseSetLines', () => {
  it('reads one set per line and reports lines without a year', () => {
    expect(parseSetLines('2011 Bowman Chrome Draft\n\n 2023-24  Panini Prizm \nTopps Chrome\n2011 bowman chrome draft')).toEqual({
      sets: [bcd, { year: '2023-24', set_name: 'Panini Prizm' }],
      bad: ['Topps Chrome'],
    })
  })
})

describe('parseParallelsCsv', () => {
  it('reads rows, with a blank print run meaning not numbered', () => {
    const csv = 'Year,Set,Insert,Parallel,Print Run\n2011,Bowman Chrome Draft,,Refractor,\n2011,Bowman Chrome Draft,,Red Refractor,/5\n'
    expect(parseParallelsCsv(csv)).toEqual({
      rows: [
        { ...bcd, insert_name: '', parallel: 'Refractor', print_run: null },
        { ...bcd, insert_name: '', parallel: 'Red Refractor', print_run: 5 },
      ],
      errors: [],
    })
  })

  it('reports bad rows and a missing header', () => {
    expect(parseParallelsCsv('year,set,parallel,print_run\n2011,,Red,5\n2011,BCD,Red,five').errors).toEqual([
      'Line 2: year, set and parallel are required.',
      'Line 3: the print run should be a number, like 99.',
    ])
    expect(parseParallelsCsv('a,b\n1,2').errors).toHaveLength(1)
  })
})

describe('setPath', () => {
  it('encodes the set for the URL', () => {
    expect(setPath({ year: '2023-24', set_name: 'Upper Deck Series 1' })).toBe('/sets/2023-24/Upper%20Deck%20Series%201')
  })
})
