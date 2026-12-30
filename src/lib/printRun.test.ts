import { describe, expect, it } from 'vitest'
import type { Pixels } from './cardDetect'
import { rotateQuarter } from './photoEdit'
import { savedBackTurn } from './printRun'

/** Lines of made-up print across a card. */
function print(width: number, height: number): Pixels {
  const data = new Uint8ClampedArray(width * height * 4).fill(255)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const ink = y % 12 < 5 && (Math.sin(Math.floor(x / 2) * 12.9 + Math.floor(y / 12) * 78.2) + 1) % 1 < 0.6
      if (ink) data.fill(40, (y * width + x) * 4, (y * width + x) * 4 + 3)
    }
  }
  return { width, height, data }
}

const turned = (p: Pixels, n: number): Pixels => (n ? turned(rotateQuarter(p), n - 1) : p)

describe('savedBackTurn', () => {
  it('leaves readable backs alone, whichever way the card is printed', () => {
    expect(savedBackTurn(print(250, 350))).toBe(0)
    expect(savedBackTurn(print(350, 250))).toBe(0)
  })

  it('turns a back printed across whose top is on the right', () => {
    expect(savedBackTurn(turned(print(350, 250), 1))).toBe(3)
  })

  it('turns a back from a photo shown sideways', () => {
    expect(savedBackTurn(turned(print(250, 350), 3))).toBe(1)
  })

  it('goes by the label on a slab', () => {
    expect(savedBackTurn(turned(print(350, 210), 1))).toBe(0)
    expect(savedBackTurn(print(350, 210))).toBe(1)
  })
})
