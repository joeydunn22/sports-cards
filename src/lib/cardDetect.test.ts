import { describe, expect, it } from 'vitest'
import { padBox, readingOrder, type Box } from './cardDetect'

describe('readingOrder', () => {
  it('groups slightly uneven rows', () => {
    const b = (x: number, y: number): Box => ({ x, y, w: 0.2, h: 0.3 })
    const ordered = readingOrder([b(0.6, 0.55), b(0.1, 0.05), b(0.6, 0.08), b(0.1, 0.5)])
    expect(ordered.map((o) => [o.x, o.y])).toEqual([
      [0.1, 0.05],
      [0.6, 0.08],
      [0.1, 0.5],
      [0.6, 0.55],
    ])
  })
})

describe('padBox', () => {
  it('grows the box but stays inside the image', () => {
    const box = padBox({ x: 0.01, y: 0.5, w: 0.2, h: 0.4 }, 0.1)
    expect(box.x).toBe(0)
    expect(box.y).toBeCloseTo(0.46)
    expect(box.w).toBeCloseTo(0.23)
    expect(box.h).toBeCloseTo(0.48)
  })
})
