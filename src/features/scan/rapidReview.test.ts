import { describe, expect, it } from 'vitest'
import { makeCard } from '../../test/makeCard'
import { emptyCardForm, type CardFormValues } from '../cards/cardSchema'
import type { CardScan } from '../../types/card'
import type { Extraction } from './extraction'
import { isClean, quickSaveBlocker, sheetItems } from './rapidReview'

const values: CardFormValues = {
  ...emptyCardForm,
  player: 'Gunnar Henderson',
  year: '2023',
  set_name: 'Topps',
  card_number: '18',
  sport: 'Baseball',
}

describe('quickSaveBlocker', () => {
  it('lets a complete new card through', () => {
    expect(quickSaveBlocker(values, [])).toBeNull()
  })

  it('names the required fields the AI left blank', () => {
    expect(quickSaveBlocker({ ...values, card_number: '', set_name: ' ' }, [])).toBe('Fill in Set, Card #')
  })

  it('catches a serial without its print run', () => {
    expect(quickSaveBlocker({ ...values, serial_number: '12' }, [])).toBe('Fill in Print run')
  })

  it('sends a plain extra copy to the form, to confirm that there are two', () => {
    const owned = makeCard({ player: 'Gunnar Henderson', year: '2023', set_name: 'Topps', card_number: '18', front_image_path: 'f' })
    expect(quickSaveBlocker(values, [owned])).toBe('Already in your collection')
  })

  it('ignores a different parallel of the same card', () => {
    const owned = makeCard({ player: 'Gunnar Henderson', year: '2023', set_name: 'Topps', card_number: '18', parallel: 'Gold' })
    expect(quickSaveBlocker(values, [owned])).toBeNull()
  })
})

const read: Extraction = {
  player: 'Gunnar Henderson',
  year: '2023',
  set_name: 'Topps',
  card_number: '18',
  sport: 'Baseball',
  triage: 'ready',
  inferred_fields: [],
  uncertain_fields: [],
}
const scan = (extraction: Partial<Extraction> = {}, id = 's1') =>
  ({ id, status: 'ready', front_image_path: `${id}-front`, extraction: { ...read, ...extraction } }) as unknown as CardScan

describe('isClean', () => {
  it('takes a card without a single flag', () => {
    expect(isClean(scan())).toBe(true)
  })

  it.each<[string, Partial<Extraction>]>([
    ['a guess', { inferred_fields: ['parallel'] }],
    ['a doubt', { uncertain_fields: ['team'] }],
    ['a hidden serial', { retake: 'Glare on the serial number.' }],
    ['a checklist mismatch', { check: { kind: 'conflict', fields: ['parallel'], note: 'Not on the list.' } }],
    ['a field the second look changed', { lookup: { fields: { set_name: 'Topps Chrome' }, changed: ['set_name'] } }],
    ['a possible short print', { variation_hint: 'Unusual photo' }],
    ['a label that doesn’t name the parallel', { label_note: 'The label says M/B.' }],
    ['a serial number but no parallel', { print_run: 25 }],
    ['a blank that would be filled from the last card', { set_name: '' }],
    ['another answer from CardSight', { cardsight: { kind: 'differs', fields: ['year'], note: '2022?' } }],
  ])('leaves out a card with %s', (_, extraction) => {
    expect(isClean(scan(extraction))).toBe(false)
  })

  it('takes a guess the checklist confirmed', () => {
    const check = { kind: 'confirmed' as const, fields: ['set_name'], note: '' }
    expect(isClean(scan({ inferred_fields: ['set_name'], check }))).toBe(true)
  })

  it('leaves out cards still being read', () => {
    expect(isClean({ ...scan(), status: 'looking_up' })).toBe(false)
  })
})

describe('sheetItems', () => {
  const valuesOf = () => values

  it('offers one of two copies in the same batch', () => {
    expect(sheetItems([scan({}, 'a'), scan({}, 'b')], [], valuesOf).map((i) => i.scan.id)).toEqual(['a'])
  })

  it('leaves out a card already in the collection', () => {
    const owned = makeCard({ player: 'Gunnar Henderson', year: '2023', set_name: 'Topps', card_number: '18', front_image_path: 'f' })
    expect(sheetItems([scan()], [owned], valuesOf)).toEqual([])
  })
})

describe('cards described before they were photographed', () => {
  const described = (more = {}) => makeCard({ player: 'Gunnar Henderson', year: '2023', set_name: 'Topps', card_number: '18', ...more })

  it('doesn’t count them as already in the collection', () => {
    expect(quickSaveBlocker(values, [described()])).toBeNull()
  })

  it('fills in each one once: a second copy on the sheet waits for the deck', () => {
    const card = described()
    const items = sheetItems([scan({}, 'a'), scan({}, 'b')], [card], () => values)
    expect(items.map((i) => [i.scan.id, i.fills?.id])).toEqual([['a', card.id]])
  })

  it('fills in as many copies as were described', () => {
    const items = sheetItems([scan({}, 'a'), scan({}, 'b'), scan({}, 'c')], [described(), described()], () => values)
    expect(items.map((i) => i.scan.id)).toEqual(['a', 'b'])
  })
})
