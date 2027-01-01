import { describe, expect, it } from 'vitest'
import { makeCard } from '../../test/makeCard'
import { copiesOf, groupCopies } from './copies'

const willits = { player: 'Eli Willits', year: '2025', set_name: 'Bowman Draft', card_number: 'BD-1' }

describe('groupCopies', () => {
  it('shows two copies as one entry with a count, in place of the first', () => {
    const newer = makeCard({ ...willits, created_at: '2027-01-01T00:00:00Z', front_image_path: 'b' })
    const other = makeCard({ card_number: '7' })
    const older = makeCard({ ...willits, card_number: 'BD1', front_image_path: 'a' })
    expect(groupCopies([newer, other, older])).toEqual([{ ...newer, quantity: 2 }, other])
  })

  it('leads with a copy that has a photo, and keeps the latest date', () => {
    const typed = makeCard({ ...willits, quantity: 2, created_at: '2027-01-01T00:00:00Z' })
    const scanned = makeCard({ ...willits, front_image_path: 'a' })
    expect(groupCopies([typed, scanned])).toEqual([{ ...scanned, quantity: 3, created_at: typed.created_at }])
  })

  it.each([
    ['graded', { is_graded: true }],
    ['serial-numbered', { serial_number: 3, print_run: 99 }],
    ['sold', { sold_date: '2027-01-01' }],
    ['autographed', { is_auto: true }],
    ['another parallel', { parallel: 'Refractor' }],
  ])('keeps a %s card apart', (_, change) => {
    const cards = [makeCard(willits), makeCard({ ...willits, ...change }), makeCard({ ...willits, ...change })]
    expect(groupCopies(cards)[0]).toEqual(cards[0])
  })

  it('never joins two slabs, serial numbers or sales', () => {
    for (const change of [{ is_graded: true }, { serial_number: 3 }, { sold_price: 5 }]) {
      const cards = [makeCard({ ...willits, ...change }), makeCard({ ...willits, ...change })]
      expect(groupCopies(cards)).toEqual(cards)
    }
  })
})

describe('copiesOf', () => {
  it('lists the copies still owned, oldest first', () => {
    const second = makeCard({ ...willits, created_at: '2027-01-01T00:00:00Z' })
    const first = makeCard(willits)
    const sold = makeCard({ ...willits, sold_price: 5 })
    const cards = [second, sold, first, makeCard()]
    expect(copiesOf(second, cards)).toEqual([first, second])
    expect(copiesOf(sold, cards)).toEqual([sold])
  })
})
