import { describe, expect, it } from 'vitest'
import { makeCard } from '../../test/makeCard'
import { ebayDescription, ebayTitle, soldCopy } from './listing'

describe('ebayTitle', () => {
  it('is the card’s title when that fits', () => {
    const card = makeCard({ year: '2023', set_name: 'Topps Finest', parallel: 'Red Refractor', player: 'Shohei Ohtani', card_number: '12', serial_number: 3, print_run: 5 })
    expect(ebayTitle(card)).toBe('2023 Topps Finest Red Refractor Shohei Ohtani #12 3/5')
  })

  it('drops the least useful words first, and keeps the autograph and grade', () => {
    const card = makeCard({
      year: '2018', set_name: 'Bowman Chrome Draft', insert_name: 'Prospect Autographs', parallel: 'Gold Wave Refractor',
      player: 'Ronald Acuna Jr.', card_number: 'CPA-RA', serial_number: 12, print_run: 50, is_rookie: true,
      is_first_bowman: true, is_auto: true, is_graded: true, grade_company: 'PSA', grade: '10',
    })
    const title = ebayTitle(card)
    expect(title).toBe('2018 Bowman Chrome Draft Gold Wave Refractor Ronald Acuna Jr. Auto PSA 10')
    expect(title.length).toBeLessThanOrEqual(80)
  })

  it('never goes over 80, cutting at a word', () => {
    const title = ebayTitle(makeCard({ player: 'Aaaa Bbbb Cccc Dddd '.repeat(8).trim() }))
    expect(title.length).toBeLessThanOrEqual(80)
    expect(title).toMatch(/(Aaaa|Bbbb|Cccc|Dddd)$/)
  })
})

it('lists only what the card says', () => {
  const text = ebayDescription(makeCard({ player: 'Mike Trout', is_auto: true, print_run: 99, grade: '9', is_graded: false }))
  expect(text).toContain('Player: Mike Trout')
  expect(text).toContain('Numbered: /99')
  expect(text).toContain('Features: Autograph')
  expect(text).not.toMatch(/Grade|Cert|null/)
})

it('splits a sold copy off without the photos or the original’s id', () => {
  const sold = soldCopy(makeCard({ quantity: 3, front_image_path: 'u/a.webp', back_image_path: 'u/b.webp' }), { sold_price: 25, sold_date: '2027-01-01' })
  expect(sold).toMatchObject({ quantity: 1, sold_price: 25, sold_date: '2027-01-01', front_image_path: null, back_image_path: null })
  expect(sold).not.toHaveProperty('id')
  expect(sold).not.toHaveProperty('user_id')
})
