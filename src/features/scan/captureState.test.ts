import { describe, expect, it } from 'vitest'
import type { Outline } from '../../lib/cardFinder'
import { cardSpots, initialOrder, swap, type CapturedPhoto } from './captureState'

const outline = (x: number): Outline => {
  const quad: Outline['quad'] = [{ x, y: 0.1 }, { x: x + 0.2, y: 0.1 }, { x: x + 0.2, y: 0.4 }, { x, y: 0.4 }]
  return { quad, holder: quad }
}
const photo = (id: string, outlines: Outline[]): CapturedPhoto => ({ id, file: new File([], `${id}.jpg`), url: '', width: 4000, height: 3000, outlines })

describe('cardSpots', () => {
  it('lists cards photo by photo, keeping each photo’s order', () => {
    const spots = cardSpots([photo('a', [outline(0.1), outline(0.5)]), photo('b', [outline(0.3)])])
    expect(spots.map((s) => [s.photo.id, s.outline.quad[0].x])).toEqual([
      ['a', 0.1],
      ['a', 0.5],
      ['b', 0.3],
    ])
  })
})

describe('pairing order', () => {
  it('pairs by position and swaps two backs', () => {
    expect(initialOrder(3)).toEqual([0, 1, 2])
    expect(swap([0, 1, 2], 0, 2)).toEqual([2, 1, 0])
  })
})
