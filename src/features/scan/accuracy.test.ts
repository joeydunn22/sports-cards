import { describe, expect, it } from 'vitest'
import { emptyCardForm, toCardInput } from '../cards/cardSchema'
import { cleanAccuracy, accuracyByModel, readingRow } from './accuracy'

const saved = toCardInput({
  ...emptyCardForm,
  player: 'Ronald Acuña Jr.',
  year: '2023',
  set_name: 'Topps Chrome',
  card_number: 'USC-1',
  sport: 'Baseball',
  team: 'Atlanta Braves',
  parallel: 'Gold',
})
const reading = {
  model: 'claude-sonnet-5-6',
  player: 'Ronald Acuna Jr',
  year: '2023',
  set_name: 'Topps Chrome',
  insert_name: '',
  parallel: 'Gold',
  card_number: 'usc1',
  sport: 'Baseball',
  team: 'Braves',
  is_rookie: false,
  is_auto: false,
  is_relic: false,
  serial_number: null,
  print_run: null,
}

describe('readingRow', () => {
  it('doesn’t count spelling as a mistake', () => {
    expect(readingRow(reading, saved)).toMatchObject({ first_wrong: [], final_wrong: [] })
  })

  it('judges 1st Bowman only when the AI was asked for it', () => {
    const first = { ...saved, is_first_bowman: true }
    expect(readingRow(reading, first)?.first_wrong).toEqual([])
    expect(readingRow({ ...reading, is_first_bowman: false }, first)?.first_wrong).toEqual(['is_first_bowman'])
  })

  it('separates the first reading from what the second look fixed', () => {
    const wrong = { ...reading, set_name: 'Topps', parallel: '' }
    const row = readingRow({ ...wrong, lookup: { fields: { ...wrong, set_name: 'Topps Chrome' } } }, saved)
    expect(row?.first_wrong).toEqual(['set_name', 'parallel'])
    expect(row?.final_wrong).toEqual(['parallel'])
  })

  it('judges the slab’s label only on readings that covered it', () => {
    const slab = { ...saved, is_graded: true, grade_company: 'PSA', grade: '10', cert_number: '48804668' }
    expect(readingRow(reading, slab)?.first_wrong).toEqual([])
    const read = { ...reading, is_graded: true, grade_company: 'PSA', grade: '10', cert_number: '48804666' }
    expect(readingRow(read, slab)?.first_wrong).toEqual(['cert_number'])
  })

  it('keeps none of CardSight’s data', () => {
    const cardsight = { kind: 'differs' as const, fields: ['year'], note: 'CardSight says 2022.' }
    const check = { kind: 'conflict' as const, by: 'cardsight' as const, fields: ['year'], note: cardsight.note }
    const row = readingRow({ ...reading, cardsight, check, lookup: { fields: reading, check } }, saved)
    expect(JSON.stringify(row)).not.toMatch(/cardsight/i)
  })

  it('keeps nothing for a card the AI didn’t read', () => {
    expect(readingRow(null, saved)).toBeNull()
    expect(readingRow({ model: 'claude-sonnet-5-6' }, saved)).toBeNull()
  })
})

describe('accuracyByModel', () => {
  it('counts cards that needed no correction, and the usual mistakes', () => {
    const row = (first_wrong: string[], final_wrong: string[], model = 'a') => ({ model, first_wrong, final_wrong })
    const [a, b] = accuracyByModel([row([], []), row(['year'], []), row(['parallel'], ['parallel']), row([], [], 'b')])
    expect(a).toEqual({ model: 'a', cards: 3, right: 2, rightFirst: 1, worst: [{ field: 'parallel', count: 1 }] })
    expect(b.cards).toBe(1)
  })
})

describe('cleanAccuracy', () => {
  it('counts only cards without a flag', () => {
    const read = { player: 'A', year: '2023', set_name: 'Topps', card_number: '1', sport: 'Baseball' }
    const rows = [
      { extraction: read, final_wrong: [] },
      { extraction: read, final_wrong: ['parallel'] },
      { extraction: { ...read, uncertain_fields: ['parallel'] }, final_wrong: ['parallel'] },
    ]
    expect(cleanAccuracy(rows)).toEqual({ cards: 2, right: 1 })
  })
})
