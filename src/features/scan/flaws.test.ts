import { expect, it } from 'vitest'
import { flawText } from './flaws'

it('names the cards worth photographing again', () => {
  expect(flawText([{ number: 1 }, { number: 2 }])).toBe('')
  expect(flawText([{ number: 4, flaw: 'blurry' }, { number: 5 }], 'back')).toBe('Card 4 looks blurry on the back.')
  expect(
    flawText([{ number: 7, flaw: 'glare' }, { number: 2, flaw: 'glare' }, { number: 3, flaw: 'glare' }, { number: 1, flaw: 'blurry' }]),
  ).toBe('Card 1 looks blurry. Cards 2, 3 and 7 have strong glare.')
})
