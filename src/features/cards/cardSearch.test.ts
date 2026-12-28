import { describe, expect, it } from 'vitest'
import { makeCard } from '../../test/makeCard'
import { searchCards } from './cardSearch'

const acuna = makeCard({ player: 'Ronald Acuña Jr.', year: '2018', set_name: 'Topps Update', card_number: 'US250' })
const ohtani = makeCard({ player: 'Shohei Ohtani', team: 'Los Angeles Angels', card_number: '12', serial_number: 23, print_run: 99 })
const judge = makeCard({ player: 'Aaron Judge', year: '2017', set_name: 'Topps Finest', card_number: '120' })
const oneill = makeCard({ player: 'Tyler O’Neill', year: '2019' })
const elly = makeCard({ player: 'Elly De La Cruz', year: '2024' })
const pca = makeCard({ player: 'Pete Crow-Armstrong', year: '2022' })
const all = [acuna, ohtani, judge, oneill, elly, pca]

const names = (search: string, cards = all) => {
  const found = searchCards(cards, search)!
  return cards
    .filter((c) => found.scores.has(c.id))
    .sort((a, b) => found.scores.get(a.id)! - found.scores.get(b.id)!)
    .map((c) => c.player)
}

describe('searchCards', () => {
  it('returns null when there is nothing to search for', () => {
    expect(searchCards(all, '  ')).toBeNull()
    expect(searchCards(all, ' - ')).toBeNull()
  })

  it.each([
    ['acuna', 'Ronald Acuña Jr.'],
    ['ACUÑA', 'Ronald Acuña Jr.'],
    ['oneill', 'Tyler O’Neill'],
    ["o'neill", 'Tyler O’Neill'],
    ['delacruz', 'Elly De La Cruz'],
    ['crow armstrong', 'Pete Crow-Armstrong'],
    ['23/99', 'Shohei Ohtani'],
  ])('ignores accents and punctuation: %s', (search, player) => {
    expect(names(search)).toEqual([player])
    expect(searchCards(all, search)!.close).toBe(false)
  })

  it.each([
    ['ohtanni', 'Shohei Ohtani'],
    ['jugde', 'Aaron Judge'],
    ['acunna', 'Ronald Acuña Jr.'],
    ['armstrng', 'Pete Crow-Armstrong'],
    ['shohie othani', 'Shohei Ohtani'],
    ['2017 finst', 'Aaron Judge'],
    ['armstrn', 'Pete Crow-Armstrong'],
  ])('forgives typos: %s', (search, player) => {
    expect(names(search)).toEqual([player])
    expect(searchCards(all, search)!.close).toBe(true)
  })

  it('shows no near misses for a word that some card contains', () => {
    const grout = makeCard({ player: 'Jim Grout' })
    const trout = makeCard({ player: 'Mike Trout' })
    expect(names('trout', [grout, trout])).toEqual(['Mike Trout'])
    expect(names('truot', [grout, trout])).toEqual(['Mike Trout'])
  })

  it('never guesses at numbers or very short words', () => {
    expect(names('2016')).toEqual([])
    expect(names('us251')).toEqual([])
    expect(names('jxd')).toEqual([])
  })

  it('needs every word to match', () => {
    expect(names('ohtanni finest')).toEqual([])
  })

  it('ranks a whole word before the start of one, and that before the inside of one', () => {
    expect(names('12')).toEqual(['Shohei Ohtani', 'Aaron Judge'])
    const cards = ['Mark Swill', 'Ted Williams', 'Will Smith'].map((player) => makeCard({ player }))
    expect(names('will', cards)).toEqual(['Will Smith', 'Ted Williams', 'Mark Swill'])
  })

  it('stays fast on a few thousand cards', () => {
    const many = Array.from({ length: 3000 }, (_, i) => makeCard({ player: `Player Number${i}`, team: 'Seattle Mariners' }))
    const start = performance.now()
    searchCards(many, 'marinerz seatle')
    expect(performance.now() - start).toBeLessThan(1500)
  })
})
