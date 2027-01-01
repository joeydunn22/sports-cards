import { describe, expect, it } from 'vitest'
import { recordStep, stepsBack, type Trail } from './trail'

describe('trail', () => {
  const walk = (...paths: string[]) => paths.reduce<Trail>((t, p, i) => recordStep(t, i, p, true), [])

  it('finds the nearest earlier visit to a page', () => {
    const trail = walk('/', '/', '/cards/a', '/cards/a/edit')
    expect(stepsBack(trail, 3, '/')).toBe(-2)
    expect(stepsBack(trail, 3, '/cards/a')).toBe(-1)
    expect(stepsBack(trail, 3, '/value')).toBeNull()
  })

  it('never looks at the page itself or at pages ahead', () => {
    const trail = walk('/more', '/', '/cards/a', '/')
    expect(stepsBack(trail, 1, '/')).toBeNull()
    expect(stepsBack(trail, 0, '/')).toBeNull()
  })

  it('drops the pages ahead when a new one is opened, and keeps them when going back', () => {
    const back = recordStep(walk('/', '/cards/a', '/cards/a/edit'), 1, '/cards/a', false)
    expect(back).toHaveLength(3)
    expect(recordStep(back, 1, '/cards/b', true)).toEqual(['/', '/cards/b'])
  })

  it('copes with a history it did not see from the start', () => {
    expect(stepsBack(recordStep([], 3, '/cards/a', false), 3, '/')).toBeNull()
  })
})
