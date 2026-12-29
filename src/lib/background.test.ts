import { describe, expect, it } from 'vitest'
import { backgroundMap, CELL } from './background'
import type { Pixels } from './cardDetect'

const W = 480
const H = 360

/** Speckled carpet under a lamp: bright on the left, falling off to the right. */
function carpet(x: number, y: number): [number, number, number] {
  const s = Math.sin((x >> 1) * 127.1 + (y >> 1) * 311.7) * 43758.5453
  const level = (60 + 60 * (s - Math.floor(s))) * (1.5 - x / W)
  return [level, level * 0.85, level * 0.7]
}

function photo(card: ((x: number, y: number) => [number, number, number] | null) | null): Pixels {
  const data = new Uint8ClampedArray(W * H * 4)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data.set([...(card?.(x, y) ?? carpet(x, y)), 255], (y * W + x) * 4)
  return { width: W, height: H, data }
}

const at = (map: ReturnType<typeof backgroundMap>, x: number, y: number) => map.off[Math.floor(y / CELL) * map.cols + Math.floor(x / CELL)]

describe('backgroundMap', () => {
  it('takes a whole unevenly lit carpet for background', () => {
    const { off } = backgroundMap(photo(null))
    expect([...off].filter((v) => v > 4.5).length / off.length).toBeLessThan(0.02)
  })

  it('tells a card from the carpet round it, whatever the light there', () => {
    const map = backgroundMap(photo((x, y) => (y > 100 && y < 260 && (Math.abs(x - 120) < 55 || Math.abs(x - 360) < 55) ? [70, 90, 160] : null)))
    for (const x of [120, 360]) expect(at(map, x, 180)).toBeGreaterThan(4.5)
    expect(at(map, 240, 180)).toBeLessThan(2.3)
  })
})
