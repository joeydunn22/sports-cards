import { expect, it } from 'vitest'
import { sportChoices, stackToSave, stackValues } from './stack'

it('offers the usual sports, my other ones, then Mixed', () => {
  expect(sportChoices(['baseball', 'Golf', '']).map((c) => c.label)).toEqual([
    'MLB', 'NBA', 'NFL', 'NHL', 'Soccer', 'Golf', 'Mixed',
  ])
})

it('saves only what was said', () => {
  expect(stackToSave({ sport: 'Baseball', year: ' 2023 ', set_name: '' })).toEqual({ sport: 'Baseball', year: '2023' })
  expect(stackToSave({ sport: '', year: '', set_name: '' })).toBeNull()
})

it('starts the review from it', () => {
  expect(stackValues({ sport: 'Hockey', year: '', set_name: 'O-Pee-Chee' })).toEqual({ sport: 'Hockey', set_name: 'O-Pee-Chee' })
  expect(stackValues(null)).toEqual({})
})
