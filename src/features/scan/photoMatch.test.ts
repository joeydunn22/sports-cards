import { describe, expect, it } from 'vitest'
import type { Pixels } from '../../lib/cardDetect'
import { orderOutlines, type Outline } from '../../lib/cardFinder'
import type { Quad } from '../../lib/photoEdit'
import { backsAreSecond, matchBacks, missedCards, printLevel, printLines, uprightTurns, wholeSlabs, type MatchPhoto } from './photoMatch'

type Spot = { x: number; y: number }
/** A photo 400 wide and 300 high with upright cards 50 × 70 at these middles. */
const layout = (spots: Spot[]): MatchPhoto => ({ width: 400, height: 300, outlines: spots.map((s) => card(s, 50, 70, 400, 300)) })

function card({ x, y }: Spot, w: number, h: number, width: number, height: number): Outline {
  const at = (dx: number, dy: number) => ({ x: (x + (dx * w) / 2) / width, y: (y + (dy * h) / 2) / height })
  const quad: Quad = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)]
  return { quad, holder: quad }
}

/** The same table shown a quarter turn counterclockwise, its cards numbered in reading order again. */
function turnedLeft(photo: MatchPhoto): { photo: MatchPhoto; from: number[] } {
  const turned = photo.outlines.map(({ quad }) => {
    const [tl, tr, br, bl] = quad.map((p) => ({ x: p.y, y: 1 - p.x }))
    const q: Quad = [tr, br, bl, tl]
    return { quad: q, holder: q }
  })
  const outlines = orderOutlines(turned)
  return { photo: { ...photo, width: photo.height, height: photo.width, outlines }, from: outlines.map((o) => turned.indexOf(o)) }
}

const GRID = [60, 200, 340].flatMap((y) => [70, 200, 330].map((x) => ({ x, y: y * 0.7 + 10 })))
/** Speckles that are the same for the same spot of the table. */
const table = (x: number, y: number) => 90 + 60 * Math.sin(x / 9 + 3 * Math.sin(y / 23)) * Math.cos(y / 14 + x / 31)

function withTable(photo: MatchPhoto, at: (x: number, y: number) => number): MatchPhoto {
  const data = new Uint8ClampedArray(photo.width * photo.height * 4)
  for (let i = 0; i < photo.width * photo.height; i++) data.fill(at(i % photo.width, Math.floor(i / photo.width)), i * 4, i * 4 + 3)
  return { ...photo, look: { small: { width: photo.width, height: photo.height, data }, print: null } }
}

describe('matchBacks', () => {
  it('keeps the order when the phone was held the same way, bumped cards included', () => {
    const backs = layout(GRID.map((s, i) => ({ x: s.x + (i % 3) * 3, y: s.y - (i % 2) * 4 })))
    expect(matchBacks(layout(GRID), backs)).toMatchObject({ order: [0, 1, 2, 3, 4, 5, 6, 7, 8], turn: 0, other: null })
  })

  it('pairs an uneven layout by position after a quarter turn', () => {
    const spots = GRID.filter((_, i) => i !== 0 && i !== 5)
    const { photo, from } = turnedLeft(layout(spots))
    const match = matchBacks(layout(spots), photo)!
    expect(match.turn).toBe(1)
    expect(match.other).toBeNull()
    expect(match.order.map((b) => from[b])).toEqual([0, 1, 2, 3, 4, 5, 6])
  })

  it('goes by the table for an even grid, and offers both ways without one', () => {
    const { photo, from } = turnedLeft(layout(GRID))
    const same = [0, 1, 2, 3, 4, 5, 6, 7, 8]
    // The turned photo shows spot (x, y) of the table at (y, 400 - x).
    const seen = matchBacks(withTable(layout(GRID), table), withTable(photo, (x, y) => table(400 - y, x)))!
    expect(seen.order.map((b) => from[b])).toEqual(same)
    expect(seen.other).toBeNull()

    const plain = matchBacks(layout(GRID), { ...photo, outlines: [...photo.outlines] })!
    expect(plain.other).not.toBeNull()
    expect([plain.order, plain.other!].map((o) => o.map((b) => from[b]))).toContainEqual(same)
  })

  it('goes by how the phone turned the photos when the table says nothing', () => {
    const { photo, from } = turnedLeft(layout(GRID))
    const match = matchBacks({ ...layout(GRID), shownTurned: 1 }, photo)!
    expect(match).toMatchObject({ turn: 1, other: null })
    expect(match.order.map((b) => from[b])).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8])
  })

  it('needs as many backs as fronts', () => {
    expect(matchBacks(layout(GRID), layout(GRID.slice(1)))).toBeNull()
  })
})

describe('missedCards', () => {
  it('says where the card the other photo shows should be', () => {
    const { photo } = turnedLeft(layout(GRID))
    const missed = missedCards({ ...layout(GRID.filter((_, i) => i !== 4)), shownTurned: 1 }, photo)!
    expect(missed.back).toEqual([])
    expect(missed.front).toHaveLength(1)
    const expected = layout(GRID).outlines[4].quad
    missed.front[0].forEach((p, i) => {
      expect(p.x).toBeCloseTo(expected[i].x, 2)
      expect(p.y).toBeCloseTo(expected[i].y, 2)
    })
  })

  it('finds both when each photo misses another card, also a quarter turn apart', () => {
    const { photo, from } = turnedLeft(layout(GRID))
    const gone = from.indexOf(0)
    const backs = { ...photo, outlines: photo.outlines.filter((_, i) => i !== gone) }
    const missed = missedCards({ ...layout(GRID.filter((_, i) => i !== 5)), shownTurned: 1 }, backs)!
    const near = (quad: Quad, expected: Quad) =>
      quad.forEach((p, i) => expect(Math.hypot(p.x - expected[i].x, p.y - expected[i].y)).toBeLessThan(0.01))
    expect([missed.front.length, missed.back.length]).toEqual([1, 1])
    near(missed.front[0], layout(GRID).outlines[5].quad)
    // The same corners, counted from the top left of the turned photo.
    const corners = photo.outlines[gone].quad
    near(missed.back[0], corners)
  })

  it('stays out of it when the layouts differ', () => {
    expect(missedCards(layout(GRID), layout(GRID))).toBeNull()
    expect(missedCards(layout([{ x: 50, y: 50 }, { x: 350, y: 60 }, { x: 60, y: 250 }]), layout(GRID.slice(2, 6)))).toBeNull()
  })
})

describe('telling fronts from backs', () => {
  const paint = (at: (x: number, y: number) => number): Pixels => {
    const data = new Uint8ClampedArray(120 * 160 * 4)
    for (let i = 0; i < 120 * 160; i++) data.fill(at(i % 120, Math.floor(i / 120)), i * 4, i * 4 + 3)
    return { width: 120, height: 160, data }
  }
  const whole = [card({ x: 60, y: 80 }, 120, 160, 120, 160)]
  const picture = printLevel(paint((x, y) => 128 + 90 * Math.sin(x / 20) * Math.cos(y / 25)), whole)
  const print = printLevel(paint((x, y) => (y % 6 < 2 && x % 5 < 3 ? 40 : 235)), whole)
  const photo = (level: number | null, cards: number): MatchPhoto => ({
    ...layout(GRID.slice(0, cards)),
    look: { small: { width: 1, height: 1, data: new Uint8ClampedArray(4) }, print: level },
  })

  it('goes by print against picture', () => {
    expect(backsAreSecond(photo(picture, 9), photo(print, 9))).toBeGreaterThan(1)
    expect(backsAreSecond(photo(print, 9), photo(picture, 9))).toBeLessThan(-1)
    expect(backsAreSecond(photo(null, 9), photo(print, 9))).toBe(0)
  })
})

describe('uprightTurns', () => {
  const run = (photo: MatchPhoto, runs: number[]): MatchPhoto => ({
    ...photo,
    look: {
      small: { width: 1, height: 1, data: new Uint8ClampedArray(4) },
      print: null,
      lines: photo.outlines.map(({ quad }, i) => ({ at: { x: (quad[0].x + quad[2].x) / 2, y: (quad[0].y + quad[2].y) / 2 }, run: runs[i] })),
    },
  })
  const spots = [{ x: 80, y: 80 }, { x: 200, y: 90 }, { x: 90, y: 220 }]

  it('turns a back printed across so its top, on the right, comes up', () => {
    const backs = run(layout(spots), [-0.8, 0.6, 0])
    expect(uprightTurns({ ...layout(spots), look: backs.look }, backs, [0, 1, 2])).toEqual({ front: [0, 0, 0], back: [3, 0, 0] })
  })

  it('leaves readable backs alone in a photo that shows them lying down, and turns the rest', () => {
    const { photo, from } = turnedLeft(layout(spots))
    const backs = run(photo, from.map((i) => [0.8, -0.6, 0][i]))
    const { order } = matchBacks(layout(spots), backs)!
    const { front, back } = uprightTurns(layout(spots), backs, order)
    expect(front).toEqual([0, 0, 0])
    expect(back.map((t, b) => [from[b], t]).sort()).toEqual([[0, 0], [1, 1], [2, 1]])
  })

  it('turns the fronts when theirs is the sideways photo', () => {
    const { photo } = turnedLeft(layout(spots))
    const backs = run(layout(spots), [0.5, 0.5, 0.5])
    const { front, back } = uprightTurns(photo, backs, matchBacks(photo, backs)!.order)
    expect(front).toEqual([1, 1, 1])
    expect(back).toEqual([0, 0, 0])
  })

  it('reads which way print runs', () => {
    const lines = (across: boolean): Pixels => {
      const data = new Uint8ClampedArray(120 * 160 * 4)
      for (let i = 0; i < 120 * 160; i++) {
        const [x, y] = [i % 120, Math.floor(i / 120)]
        const [along, over] = across ? [x, y] : [y, x]
        data.fill(over % 6 < 2 && (Math.sin(along * 12.9 + Math.floor(over / 6) * 78.2) + 1) % 1 < 0.6 ? 40 : 235, i * 4, i * 4 + 3)
      }
      return { width: 120, height: 160, data }
    }
    const whole = [card({ x: 60, y: 80 }, 120, 160, 120, 160)]
    expect(printLines(lines(true), whole)[0].run).toBeGreaterThan(0.2)
    expect(printLines(lines(false), whole)[0].run).toBeLessThan(-0.2)
  })
})

describe('wholeSlabs', () => {
  const slab = (s: Spot, cutTo = 0): Outline => {
    const holder = card(s, 60, 100, 400, 300).quad
    const inner = holder.map((p, i) => (i < 2 ? { x: p.x, y: p.y + cutTo / 300 } : p)) as Quad
    return { quad: card({ x: s.x, y: s.y + 12 }, 48, 66, 400, 300).quad, holder: inner }
  }
  const spots = [{ x: 80, y: 80 }, { x: 200, y: 80 }, { x: 320, y: 80 }]
  const photo = (outlines: Outline[]): MatchPhoto => ({ width: 400, height: 300, outlines })

  it('keeps the label on both sides, also where one outline lost it', () => {
    const fixed = wholeSlabs(photo(spots.map((s) => slab(s))), photo([slab(spots[0]), slab(spots[1], 14), slab(spots[2])]))!
    expect(fixed.front[1].quad).toEqual(slab(spots[1]).holder)
    const top = fixed.back[1].quad[0].y * 300
    expect(top).toBeGreaterThan(25)
    expect(top).toBeLessThan(35)
  })

  it('keeps the part of a wider holder that only the other side shows', () => {
    const wide = (s: Spot, cut = 0): Outline => {
      const holder = card(s, 72, 100, 400, 300).quad.map((p, i) => (i < 2 ? { x: p.x, y: p.y + cut / 300 } : p)) as Quad
      return { quad: card(s, 50, 70, 400, 300).quad, holder, keep: holder }
    }
    const fixed = wholeSlabs(photo(spots.map((s) => wide(s))), photo([wide(spots[0]), wide(spots[1], 14), wide(spots[2])]))!
    expect(fixed.back[1].keep![0].y * 300).toBeLessThan(31)
    expect(fixed.back[0]).toEqual(wide(spots[0]))
  })

  it('leaves toploaders alone', () => {
    expect(wholeSlabs(layout(GRID), layout(GRID))).toBeNull()
  })
})
