import { describe, expect, it } from 'vitest'
import { asStack, cardSightSegment, stackHint } from './stack'

describe('asStack', () => {
  it('keeps what was said and drops the rest', () => {
    expect(asStack({ sport: 'Baseball', year: ' ', set_name: 'Topps\n Chrome', other: 1 })).toEqual({
      sport: 'Baseball',
      set_name: 'Topps Chrome',
    })
  })

  it('is null for a mixed stack', () => {
    for (const nothing of [null, undefined, {}, { sport: '' }, 'Baseball']) expect(asStack(nothing)).toBeNull()
  })
})

it('tells the AI only what was said', () => {
  expect(stackHint({ sport: 'Baseball' })).toMatch(/every card in it is sport: Baseball\./)
  expect(stackHint({ sport: 'Baseball', year: '2023', set_name: 'Topps Chrome' })).toMatch(
    /sport: Baseball; year: 2023; set: Topps Chrome\./,
  )
  expect(stackHint(null)).toBe('')
})

it('narrows CardSight only to sports it covers by name', () => {
  expect(cardSightSegment({ sport: 'Baseball' })).toBe('baseball')
  expect(cardSightSegment({ sport: 'Golf' })).toBeNull()
  expect(cardSightSegment({ year: '2023' })).toBeNull()
  expect(cardSightSegment(null)).toBeNull()
})
