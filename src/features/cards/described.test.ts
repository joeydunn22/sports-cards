import type { CardDescription } from '../../types/card'
import { describe, expect, it } from 'vitest'
import { makeCard } from '../../test/makeCard'
import type { CardInput } from '../../types/card'
import { fillIn, findDescribed, otherParallels, sameProduct, describedSets, withoutWaiting } from './described'

const scan = (more: Partial<CardInput> = {}): CardInput => ({
  player: 'Ronald Acuña Jr.', year: '2021', set_name: 'Topps Series 1', card_number: '100', sport: 'Baseball', ...more,
})
const waiting = (more = {}) => makeCard({ player: 'Ronald Acuna, Jr.', year: '2021', set_name: 'Topps', card_number: '100', ...more })

describe('findDescribed', () => {
  it('finds the card across the series’ name and the spelling', () => {
    const card = waiting()
    expect(findDescribed(scan(), [card])).toBe(card)
  })

  it.each([
    ['one with a photo', { front_image_path: 'f' }],
    ['a sold one', { sold_price: 5 }],
    ['another series', { set_name: 'Topps Series 2' }],
    ['another product', { set_name: 'Topps Chrome' }],
    ['another parallel', { parallel: 'Gold' }],
    ['another insert', { insert_name: 'Stars of MLB' }],
    ['another player', { player: 'Mike Trout' }],
    ['a graded one, for a raw scan', { is_graded: true }],
  ])('leaves %s alone', (_, more) => {
    expect(findDescribed(scan(), [waiting(more)])).toBeNull()
  })

  it('fits any serial of the same print run, and never another serial', () => {
    const gold = scan({ parallel: 'Gold', serial_number: 23, print_run: 50 })
    const open = waiting({ parallel: 'Gold', print_run: 50 })
    const mine = waiting({ parallel: 'Gold', print_run: 50, serial_number: 23 })
    expect(findDescribed(gold, [open, mine])).toBe(mine)
    expect(findDescribed(gold, [waiting({ parallel: 'Gold', print_run: 50, serial_number: 7 })])).toBeNull()
    expect(findDescribed(gold, [waiting({ parallel: 'Gold', print_run: 99 })])).toBeNull()
  })

  it('doesn’t give one card to two scans', () => {
    const card = waiting()
    expect(findDescribed(scan(), [card], [card.id])).toBeNull()
  })

  it('matches a card with several players by any of them', () => {
    const card = waiting({ player: 'Aaron Judge / Juan Soto "Bronx Bombers"' })
    expect(findDescribed(scan({ player: 'Juan Soto / Aaron Judge' }), [card])).toBe(card)
    expect(findDescribed(scan({ player: 'New York Yankees' }), [waiting({ player: 'New York Yankees TC' })])).not.toBeNull()
  })
})

it('offers the described parallels when the scan read another one', () => {
  const cards = [waiting({ parallel: 'Gold' }), waiting({ parallel: 'gold' }), waiting({ parallel: 'Red', print_run: 5 })]
  expect(otherParallels(scan({ parallel: 'Orange', print_run: 99 }), cards).map((c) => c.parallel)).toEqual(['Gold'])
  expect(otherParallels(scan({ parallel: 'Gold' }), cards).map((c) => c.parallel)).toEqual(['Red'])
})

it('keeps what was entered before the photo', () => {
  const card = waiting({ purchase_price: 12, team: 'Atlanta Braves', print_run: 50 })
  expect(fillIn(card, scan({ purchase_price: null, team: null, serial_number: 3, print_run: null }))).toMatchObject({
    purchase_price: 12, team: 'Atlanta Braves', serial_number: 3, print_run: 50, set_name: 'Topps Series 1',
  })
})

it('knows one product by its series', () => {
  expect(sameProduct('Topps', 'Topps Series One')).toBe(true)
  expect(sameProduct('Topps Series 1', 'Topps Series 2')).toBe(false)
})

describe('described sets in the collection', () => {
  const describe_ = (id: string, kind: string) =>
    ({ id, kind, title: id, details: {}, user_id: 'u', created_at: '2027-01-01T00:00:00Z' }) as CardDescription
  const cards = [
    makeCard({ description_id: 'set', card_number: '1' }),
    makeCard({ description_id: 'set', card_number: '2', front_image_path: 'f' }),
    makeCard({ description_id: 'set', card_number: '3', sold_date: '2027-01-01' }),
    makeCard({ description_id: 'rainbow', parallel: 'Gold' }),
    makeCard({ card_number: '9' }),
  ]
  const sets = describedSets(cards, [describe_('set', 'complete'), describe_('rainbow', 'rainbow'), describe_('empty', 'team')])

  it('is one entry per set, with its progress; rainbows and emptied sets aren’t', () => {
    expect(sets.map((s) => [s.description.id, s.photographed, s.total])).toEqual([['set', 1, 2]])
  })

  it('keeps a set’s unphotographed cards out of the plain list, and nothing else', () => {
    expect(withoutWaiting(cards, sets)).toEqual(cards.slice(1))
  })
})
