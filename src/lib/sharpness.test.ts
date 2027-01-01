import { describe, expect, it } from 'vitest'
import type { Pixels } from './cardDetect'
import { edgeSteepness, findFlaw } from './sharpness'

const W = 420
const H = 600

/** Bars like print, blurred by averaging over `across` and `down` pixels three times, with camera noise on top. */
function card({ across = 1, down = 1, print = true, lamp = false } = {}): Pixels {
  let gray = new Float32Array(W * H)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) gray[y * W + x] = print && x % 24 < 9 && y % 30 < 12 ? 40 : 170
  }
  for (let pass = 0; pass < 3; pass++) gray = box(box(gray, 1, across), W, down)
  let seed = 5
  const data = new Uint8ClampedArray(W * H * 4)
  for (let i = 0; i < gray.length; i++) {
    seed = (seed * 16807) % 2147483647
    const glow = lamp ? Math.min(1, Math.max(0, (90 - Math.hypot((i % W) - W / 2, i / W - H / 2)) / 40)) : 0
    const v = gray[i] + (255 - gray[i]) * glow + (glow === 1 ? 0 : (seed / 2147483647 - 0.5) * 12)
    data.set([v, v, v, 255], i * 4)
  }
  return { width: W, height: H, data }
}

function box(from: Float32Array, step: number, size: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(from.length)
  const half = Math.floor(size / 2)
  for (let i = 0; i < from.length; i++) {
    let [sum, n] = [0, 0]
    for (let k = -half; k <= half; k++) {
      const v = from[i + k * step]
      if (v !== undefined) [sum, n] = [sum + v, n + 1]
    }
    out[i] = sum / n
  }
  return out
}

describe('findFlaw', () => {
  it('passes a sharp photo and a slightly soft one', () => {
    expect(findFlaw(card())).toBeNull()
    expect(findFlaw(card({ across: 3, down: 3 }))).toBeNull()
  })

  it('flags a photo out of focus, or shaken one way', () => {
    expect(findFlaw(card({ across: 7, down: 7 }))).toBe('blurry')
    expect(findFlaw(card({ across: 7 }))).toBe('blurry')
  })

  it('flags strong glare', () => expect(findFlaw(card({ lamp: true }))).toBe('glare'))

  it('says nothing about a card without edges to go by', () => {
    expect(edgeSteepness(card({ print: false }))).toBeNull()
    expect(findFlaw(card({ print: false }))).toBeNull()
  })
})
