import { describe, expect, it } from 'vitest'
import type { Pixels } from './cardDetect'
import { glareShare, hasGlare } from './glare'

type Colour = [number, number, number]
const RED: Colour = [180, 30, 30]
const WHITE: Colour = [255, 255, 255]

function photo(colour: (x: number, y: number) => Colour): Pixels {
  const data = new Uint8ClampedArray(300 * 400 * 4)
  for (let y = 0; y < 400; y++) for (let x = 0; x < 300; x++) data.set([...colour(x, y), 255], (y * 300 + x) * 4)
  return { width: 300, height: 400, data }
}

/** A lamp's reflection: white within `core` px, fading out over `fade` more. */
const glared = (under: (x: number, y: number) => Colour, core: number, fade: number) =>
  photo((x, y) => {
    const d = Math.hypot(x - 150, y - 200)
    const t = Math.min(1, Math.max(0, (core + fade - d) / fade))
    return under(x, y).map((v) => v + (255 - v) * t) as Colour
  })

describe('glareShare', () => {
  it('measures the part of a card that glare has turned white', () => {
    const share = glareShare(glared(() => RED, 25, 30))
    expect(share).toBeGreaterThan(0.012)
    expect(share).toBeLessThan(0.025)
    expect(hasGlare(glared(() => RED, 25, 30))).toBe(true)
  })

  it('does not count a sheen that the card still shows through', () => {
    const sheen = photo((x, y) => RED.map((v) => v + (255 - v) * Math.max(0, 0.7 - Math.hypot(x - 150, y - 200) / 200)) as Colour)
    expect(hasGlare(sheen)).toBe(false)
  })

  it('leaves out white print, borders and logos, which end in a sharp edge', () => {
    expect(hasGlare(photo((x, y) => (x < 20 || y < 20 || x >= 280 || y >= 380 ? WHITE : RED)))).toBe(false)
    expect(hasGlare(photo((x, y) => (Math.hypot(x - 150, y - 200) < 40 ? WHITE : RED)))).toBe(false)
  })
})
