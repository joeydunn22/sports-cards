import { describe, expect, it } from 'vitest'
import { checkLabel, labelNames } from './slabLabel'

const card = (slab_label: string, parallel: string, is_graded = true) => ({ is_graded, slab_label, parallel, uncertain_fields: [] })

describe('labelNames', () => {
  const mega = '2023 BOWMAN CHROME M/B / SPENCER JONES / #BCP139 / GEM MT 10'
  it.each([
    [mega, 'Mega Box Refractor', true],
    [mega, 'Mojo Refractor', false],
    [mega, 'Gold Mega Box Refractor', false],
    ['2023 BOWMAN CHROME M/B GOLD', 'Gold Mega Box Refractor', true],
    ['2020 TOPPS CHROME / GOLD REF.', 'Gold Refractor', true],
    ['2020 TOPPS CHROME / GOLD', 'Gold Refractor', true],
    ['2020 TOPPS CHROME / X-FRACTOR', 'X-Fractor', true],
    ['2020 TOPPS CHROME / REFRACTOR', 'Gold Refractor', false],
    ['2020 TOPPS CHROME', 'Refractor', false],
    ['2020 PANINI PRIZM SILVER', 'Silver Prizm', true],
    ['2020 TOPPS CHROME', '', null],
    ['', 'Refractor', null],
  ])('%s: %s', (label, parallel, expected) => {
    expect(labelNames(card(label, parallel))).toBe(expected)
  })

  it('says nothing about an ungraded card', () => {
    expect(labelNames(card('BOWMAN', 'Gold', false))).toBeNull()
  })
})

describe('checkLabel', () => {
  it('marks a parallel the label does not name', () => {
    expect(checkLabel(card('BOWMAN CHROME M/B', 'Mojo Refractor'))).toMatchObject({
      uncertain_fields: ['parallel'],
      label_note: expect.stringContaining('BOWMAN CHROME M/B'),
    })
  })
  it('leaves one it names alone', () => {
    const reading = card('BOWMAN CHROME M/B', 'Mega Box Refractor')
    expect(checkLabel(reading)).toBe(reading)
  })
})
