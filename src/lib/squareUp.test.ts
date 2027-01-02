import { describe, expect, it } from 'vitest'
import type { Pixels } from './cardDetect'
import { oneCardShape } from './cardFinder'
import type { Quad } from './photoEdit'
import { crookedness, squareArea, squareUp } from './squareUp'

const W = 420
const H = 560

/** A dark card with a pale frame on a mid-grey table, leaning `deg` degrees. */
function photo(deg: number): Pixels {
  const data = new Uint8ClampedArray(W * H * 4)
  const a = (deg * Math.PI) / 180
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = Math.abs((x - W / 2) * Math.cos(a) + (y - H / 2) * Math.sin(a))
      const v = Math.abs((y - H / 2) * Math.cos(a) - (x - W / 2) * Math.sin(a))
      const level = u < 130 && v < 190 ? 40 : u < 150 && v < 210 ? 235 : 120
      data.set([level, level, level, 255], (y * W + x) * 4)
    }
  }
  return { data, width: W, height: H }
}

describe('squareUp', () => {
  it.each([-6, 5])('straightens a card leaning %i degrees and keeps all of it', (deg) => {
    const crooked = photo(deg)
    expect(crookedness(oneCardShape(crooked)!, W, H)).toBeGreaterThan(4)
    const out = squareUp(crooked, 560)!
    const card = oneCardShape(out)!
    expect(crookedness(card, out.width, out.height)).toBeLessThan(1)
    expect(Math.min(...card.flatMap((p) => [p.x, p.y]))).toBeGreaterThan(0)
    expect(Math.max(...card.flatMap((p) => [p.x, p.y]))).toBeLessThan(1)
  })

  it('leaves a card that leans less than asked for', () => {
    expect(squareUp(photo(2), 560)).not.toBeNull()
    expect(squareUp(photo(2), 560, 4)).toBeNull()
  })

  it('leaves a straight card, and a photo without a clear card, alone', () => {
    expect(squareUp(photo(0), 560)).toBeNull()
    expect(squareUp({ data: new Uint8ClampedArray(W * H * 4).fill(128), width: W, height: H }, 560)).toBeNull()
  })
})

describe('squareArea', () => {
  it('holds the whole card and stays inside the photo', () => {
    const card: Quad = [{ x: 0.1, y: 0.12 }, { x: 0.85, y: 0.06 }, { x: 0.92, y: 0.88 }, { x: 0.17, y: 0.94 }]
    const area = squareArea(card, W, H)
    for (const { x, y } of area) {
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(-1e-6)
      expect(Math.max(x, y)).toBeLessThanOrEqual(1 + 1e-6)
    }
    expect(area[0].x).toBeLessThan(card[0].x)
    expect(area[2].y).toBeGreaterThan(card[2].y)
  })
})
