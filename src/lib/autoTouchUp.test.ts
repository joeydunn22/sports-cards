import { describe, expect, it } from 'vitest'
import { autoTouchUp, savedOutline } from './autoTouchUp'
import type { Pixels } from './cardDetect'
import type { Point, Quad } from './photoEdit'

type Colour = [number, number, number]

function photo(width: number, height: number, colour: (x: number, y: number) => Colour): Pixels {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set([...colour(x, y), 255], (y * width + x) * 4)
  return { width, height, data }
}
const gray = (width: number, height: number, shade: (x: number, y: number) => number) =>
  photo(width, height, (x, y) => [shade(x, y), shade(x, y), shade(x, y)])

const inside = (quad: Point[], x: number, y: number) =>
  quad.every((a, i) => {
    const b = quad[(i + 1) % 4]
    return (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) >= 0
  })

const TILTED: Point[] = [
  { x: 20, y: 10 },
  { x: 185, y: 25 },
  { x: 175, y: 250 },
  { x: 10, y: 235 },
]
const tilted = gray(200, 260, (x, y) => (inside(TILTED, x + 0.5, y + 0.5) ? 220 : 20))

/** No background left: everything but a sliver round the edge is card. */
function expectAllCard({ width, height, data }: Pixels) {
  for (let y = 6; y < height - 6; y += 7) for (let x = 6; x < width - 6; x += 7) expect(data[(y * width + x) * 4]).toBeGreaterThan(200)
}

describe('autoTouchUp', () => {
  it('cuts to an outline that was checked, with no background left', () => {
    const outline = TILTED.map((p) => ({ x: p.x / 200, y: p.y / 260 })) as Quad
    const { pixels, changes } = autoTouchUp(tilted, { outline, maxEdge: 1600 })
    expect(changes).toContain('straightened')
    expectAllCard(pixels)
  })

  it('finds the card itself in a saved photo with background round it', () => {
    const { pixels, changes } = autoTouchUp(tilted, { maxEdge: 1600 })
    expect(changes).toContain('straightened')
    expectAllCard(pixels)
  })

  it('straightens a steeply tilted card', () => {
    const a = (9 * Math.PI) / 180
    const turn = (x: number, y: number): Point => ({ x: 380 + x * Math.cos(a) - y * Math.sin(a), y: 480 + x * Math.sin(a) + y * Math.cos(a) })
    const corners = [turn(-250, -350), turn(250, -350), turn(250, 350), turn(-250, 350)]
    const { pixels } = autoTouchUp(gray(760, 960, (x, y) => (inside(corners, x + 0.5, y + 0.5) ? 220 : 20)), { maxEdge: 1600 })
    expect(pixels.width / pixels.height).toBeCloseTo(500 / 700, 1)
  })

  it('leaves a photo with no clear card, or already straight and tight, as it is', () => {
    expect(savedOutline(gray(200, 280, () => 128))).toBeNull()
    const tight = gray(200, 280, (x, y) => (x >= 2 && x < 198 && y >= 2 && y < 278 ? 220 : 20))
    expect(autoTouchUp(tight, { maxEdge: 1600 }).changes).not.toContain('straightened')
    expect(autoTouchUp(photo(300, 420, () => [180, 30, 30]), { maxEdge: 1600 }).changes).toEqual([])
  })

  it('keeps the holder round a card, and measures the light on the card alone', () => {
    // A well-lit card in a holder over a dim, warm table.
    const [card, table] = [[235, 235, 235], [90, 60, 30]] as Colour[]
    const framed = photo(600, 800, (x, y) => {
      const [dx, dy] = [Math.abs(x - 300), Math.abs(y - 400)]
      if (dx >= 210 || dy >= 300) return table
      return dx < 150 && dy < 220 ? [14, 14, 14] : card
    })
    const at: Quad = [{ x: 0.15, y: 0.125 }, { x: 0.85, y: 0.125 }, { x: 0.85, y: 0.875 }, { x: 0.15, y: 0.875 }]
    const { pixels, changes } = autoTouchUp(framed, { flat: true, card: at, maxEdge: 1600 })
    expect(changes).toEqual([])
    expect([pixels.width, pixels.height]).toEqual([600, 800])
  })

  it('never takes a frame printed on a card for its edge once the photo is cut to the card', () => {
    const card = photo(500, 700, (x, y) => (Math.abs(x - 250) < 215 && Math.abs(y - 350) < 301 ? [40, 90, 170] : [225, 222, 215]))
    expect(autoTouchUp(card, { flat: true, maxEdge: 1600 }).changes).not.toContain('straightened')
  })

  it('reports glare and leaves it alone', () => {
    const glared = photo(300, 420, (x, y) => {
      const t = Math.min(1, Math.max(0, (55 - Math.hypot(x - 150, y - 200)) / 30))
      return [180 + 75 * t, 30 + 225 * t, 30 + 225 * t]
    })
    const { pixels, glare } = autoTouchUp(glared, { flat: true, maxEdge: 1600 })
    expect(glare).toBe(true)
    expect(pixels.data[(200 * 300 + 150) * 4 + 1]).toBeGreaterThan(240)
  })
})
