import { describe, expect, it } from 'vitest'
import { makeCard } from '../../test/makeCard'
import { soldSearchUrl } from './soldSearch'
import { summarizeValue } from './valueTotals'

const words = (url: string) => new URL(url).searchParams.get('_nkw')
const trout = {
  player: 'Mike Trout',
  year: '2011',
  set_name: 'Topps Update',
  card_number: '#US175',
  insert_name: null,
  parallel: null,
  variation: null,
  print_run: null,
  is_auto: false,
  is_graded: false,
  grade_company: null,
  grade: null,
}

describe('soldSearchUrl', () => {
  it('searches sold listings only', () => {
    const { searchParams } = new URL(soldSearchUrl(makeCard(trout)))
    expect([searchParams.get('LH_Sold'), searchParams.get('LH_Complete')]).toEqual(['1', '1'])
  })

  it('keeps slabs out of a raw card’s results', () => {
    expect(words(soldSearchUrl(makeCard(trout)))).toBe('2011 Topps Update Mike Trout US175 -PSA -BGS -SGC -CGC')
  })

  it('asks for the same grade on a graded card', () => {
    const card = makeCard({ ...trout, is_graded: true, grade_company: 'PSA', grade: '10' })
    expect(words(soldSearchUrl(card))).toBe('2011 Topps Update Mike Trout US175 PSA 10')
  })

  it('uses the print run, never the serial, and can search more widely', () => {
    const card = makeCard({ ...trout, insert_name: 'Stars', parallel: 'Gold', serial_number: 12, print_run: 50, is_auto: true })
    expect(words(soldSearchUrl(card))).toBe('2011 Topps Update Stars Gold Mike Trout US175 /50 auto -PSA -BGS -SGC -CGC')
    expect(words(soldSearchUrl(card, { wide: true }))).toBe('2011 Topps Update Gold Mike Trout US175 auto -PSA -BGS -SGC -CGC')
    expect(words(soldSearchUrl(makeCard({ ...trout, print_run: 1 })))).toContain(' 1/1 ')
  })
})

describe('summarizeValue', () => {
  const card = (id: string, change: Parameters<typeof makeCard>[0]) => makeCard({ sport: 'Baseball', estimated_value: null, ...change, id })

  it('counts every copy and leaves out sold cards', () => {
    const value = summarizeValue([
      card('a', { estimated_value: 10, quantity: 3 }),
      card('b', { estimated_value: 5, sport: 'Football' }),
      card('c', { estimated_value: 500, sold_price: 400 }),
    ])
    expect(value.total).toBe(35)
    expect(value.bySport).toEqual([
      { sport: 'Baseball', total: 30, cards: 1 },
      { sport: 'Football', total: 5, cards: 1 },
    ])
    expect(value.top.map((c) => c.id)).toEqual(['a', 'b'])
  })

  it('lists cards to value with the most promising first', () => {
    const value = summarizeValue([
      card('base', {}),
      card('of99', { print_run: 99 }),
      card('rookie', { is_rookie: true }),
      card('of5', { print_run: 5 }),
      card('auto', { is_auto: true }),
      card('slab', { is_graded: true }),
      card('worthless', { estimated_value: 0 }),
    ])
    expect(value.unvalued.map((c) => c.id)).toEqual(['slab', 'auto', 'of5', 'of99', 'rookie', 'base'])
    expect(value.valued).toBe(1)
  })
})
