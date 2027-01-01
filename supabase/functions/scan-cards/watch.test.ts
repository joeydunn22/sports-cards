import { describe, expect, it } from 'vitest'
import { asStep, claimMark, nextWatch, unclaimed, WATCH_MAX_STEPS } from './watch.ts'

describe('nextWatch', () => {
  it('goes on while cards are out, or when a check failed', () => {
    expect(nextWatch(0, 3)).toBe(1)
    expect(nextWatch(4, null)).toBe(5)
  })

  it('stops when everything is read, and at the limit', () => {
    expect(nextWatch(0, 0)).toBeNull()
    expect(nextWatch(WATCH_MAX_STEPS - 1, 3)).toBeNull()
    expect(nextWatch(WATCH_MAX_STEPS + 50, null)).toBeNull()
  })

  it('takes only whole numbers from a request', () => {
    expect([asStep(7), asStep(-5), asStep(1.5), asStep('3'), asStep(undefined)]).toEqual([7, 0, 0, 0, 0])
  })
})

it('leaves a fresh claim alone and takes over one that died', () => {
  const now = Date.parse('2027-01-01T12:00:00Z')
  const cutoff = /"(.*)"/.exec(unclaimed(now))![1]
  expect(claimMark(now - 60_000) < cutoff).toBe(false)
  expect(claimMark(now - 4 * 60_000) < cutoff).toBe(true)
})
