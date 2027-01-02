import { describe, expect, it } from 'vitest'
import type { Pixels } from './cardDetect'
import { CELL } from './background'
import { areaRound, containsPoint, endAtGap, findCardAt, findCardOutlines, type Outline } from './cardFinder'
import type { Point, Quad } from './photoEdit'

type Colour = [number, number, number]
type Spot = { cx: number; cy: number; deg?: number; sideways?: boolean; bare?: boolean; art?: Colour }

const W = 800
const H = 600

const noise = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return s - Math.floor(s)
}
/** Repeatable carpet: blotches a few pixels across with plenty of contrast. */
function carpet(x: number, y: number): Colour {
  const v = noise(x >> 1, y >> 1) * 0.5 + noise(Math.floor(x / 5), Math.floor(y / 5)) * 0.5
  const level = 70 + v * 90
  return [level, level * 0.85, level * 0.7]
}

function rect({ cx, cy, deg = 0, sideways }: Spot, w: number, h: number): Point[] {
  if (sideways) [w, h] = [h, w]
  const a = (deg * Math.PI) / 180
  return [
    [-w / 2, -h / 2],
    [w / 2, -h / 2],
    [w / 2, h / 2],
    [-w / 2, h / 2],
  ].map(([x, y]) => ({ x: cx + x * Math.cos(a) - y * Math.sin(a), y: cy + x * Math.sin(a) + y * Math.cos(a) }))
}

const inside = (quad: Point[], x: number, y: number) =>
  quad.every((a, i) => {
    const b = quad[(i + 1) % 4]
    return (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) >= 0
  })

/** Cards on carpet, each a coloured card with a printed frame in a grey toploader (or bare), `tall` px high. */
function scene(spots: Spot[], tall: number, background = carpet) {
  const cards = spots.map((s) => ({
    ...s,
    outer: rect(s, s.bare ? tall * 0.714 : tall * 0.75, tall),
    card: rect(s, tall * (s.bare ? 0.714 : 0.625), tall * (s.bare ? 1 : 0.875)),
    frame: rect(s, tall * 0.5, tall * 0.7),
  }))
  const data = new Uint8ClampedArray(W * H * 4)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const c = cards.find((k) => inside(k.outer, x, y))
      const colour: Colour = !c
        ? background(x, y)
        : inside(c.frame, x, y)
          ? (c.art ?? [40, 90, 170])
          : inside(c.card, x, y)
            ? [225, 222, 215]
            : [165, 166, 170]
      data.set([...colour, 255], (y * W + x) * 4)
    }
  }
  return { photo: { width: W, height: H, data } as Pixels, cards }
}

type Placed = ReturnType<typeof scene>['cards']
const off = (quad: Quad, corners: Point[]) => Math.max(...quad.map((p, i) => Math.hypot(p.x * W - corners[i].x, p.y * H - corners[i].y)))

/** Every expected card outlined, in order, and nothing else: along the card or its holder, never inside the card. */
function expectCards(outlines: Outline[], cards: Placed, px = 7) {
  expect(outlines).toHaveLength(cards.length)
  outlines.forEach(({ quad, holder }, n) => {
    expect(off(holder, cards[n].outer), `holder ${n + 1}`).toBeLessThan(px)
    expect(Math.min(off(quad, cards[n].card), off(quad, cards[n].outer)), `card ${n + 1}`).toBeLessThan(px)
  })
}

const grid = (rows: number, cols: number): Spot[] =>
  Array.from({ length: rows * cols }, (_, i) => ({
    cx: ((i % cols) + 0.5) * (W / cols),
    cy: (Math.floor(i / cols) + 0.5) * (H / rows),
  }))

describe('findCardOutlines', () => {
  it('finds a single card', () => {
    const { photo, cards } = scene([{ cx: 390, cy: 310, deg: 3 }], 480)
    expectCards(findCardOutlines(photo), cards)
  })

  it('finds five cards in uneven rows, each with its own tilt', () => {
    const { photo, cards } = scene(
      [
        { cx: 130, cy: 150, deg: -4 },
        { cx: 390, cy: 165, deg: 2 },
        { cx: 660, cy: 150, deg: 9 },
        { cx: 270, cy: 440, deg: 0 },
        { cx: 540, cy: 450, deg: -7 },
      ],
      240,
    )
    expectCards(findCardOutlines(photo), cards)
  })

  it('finds seven cards, some sideways', () => {
    const spots: Spot[] = [
      { cx: 110, cy: 110 },
      { cx: 300, cy: 110, sideways: true },
      { cx: 520, cy: 110, deg: 4 },
      { cx: 110, cy: 320 },
      { cx: 320, cy: 320, deg: -3 },
      { cx: 560, cy: 320, sideways: true },
      { cx: 300, cy: 500, sideways: true },
    ]
    const { photo, cards } = scene(spots, 180)
    expectCards(findCardOutlines(photo), cards)
  })

  it('finds nine separate cards, not the block they form', () => {
    const { photo, cards } = scene(grid(3, 3), 175)
    expectCards(findCardOutlines(photo), cards)
  })

  it('finds four cards in a block that is card-shaped itself', () => {
    const spots = [
      [300, 160],
      [500, 160],
      [300, 430],
      [500, 430],
    ].map(([cx, cy]) => ({ cx, cy }))
    const { photo, cards } = scene(spots, 240)
    expectCards(findCardOutlines(photo), cards)
  })

  it('finds cards without a toploader on a dark cloth', () => {
    const spots = grid(2, 3).map((s) => ({ ...s, bare: true }))
    const { photo, cards } = scene(spots, 230, () => [22, 22, 26])
    expectCards(findCardOutlines(photo), cards)
  })

  it('finds nothing in bare carpet', () => {
    expect(findCardOutlines(scene([], 200).photo)).toEqual([])
  })
})

describe('areaRound', () => {
  it('takes in everything found, so a wrong edge never cuts into the card', () => {
    const holder: Quad = [{ x: 0.2, y: 0.2 }, { x: 0.6, y: 0.2 }, { x: 0.6, y: 0.8 }, { x: 0.2, y: 0.8 }]
    const wide: Quad = [{ x: 0.15, y: 0.25 }, { x: 0.55, y: 0.25 }, { x: 0.55, y: 0.75 }, { x: 0.15, y: 0.75 }]
    const [tl, , br] = areaRound([holder, wide], 1000, 1000, 0)
    expect([tl.x, tl.y, br.x, br.y].map((v) => +v.toFixed(3))).toEqual([0.15, 0.2, 0.6, 0.8])
  })

  it('is saved with every card found, with its holder inside', () => {
    const { photo } = scene([{ cx: W / 2, cy: H / 2 }], 480)
    const [{ holder, keep }] = findCardOutlines(photo)
    for (const p of holder) expect(containsPoint(keep!, p)).toBe(true)
  })
})

describe('findCardAt', () => {
  const spots = grid(1, 3)

  it('outlines the card under the tap', () => {
    const { photo, cards } = scene(spots, 300)
    const others = [0, 2].map((i) => cards[i].outer.map((p) => ({ x: p.x / W, y: p.y / H })) as Quad)
    const { quad } = findCardAt(photo, { x: 0.5, y: 0.5 }, others)
    expect(Math.min(off(quad, cards[1].card), off(quad, cards[1].outer))).toBeLessThan(9)
  })

  it('places an outline the size of the others when there is no card shape there', () => {
    const { photo, cards } = scene([spots[0]], 300)
    const other = cards[0].outer.map((p) => ({ x: p.x / W, y: p.y / H })) as Quad
    const { quad } = findCardAt(photo, { x: 0.7, y: 0.5 }, [other])
    expect(containsPoint(quad, { x: 0.7, y: 0.5 })).toBe(true)
    expect((quad[3].y - quad[0].y) / (other[3].y - other[0].y)).toBeCloseTo(1, 0)
  })

  it('keeps an outline placed near the edge inside the photo', () => {
    const { quad } = findCardAt(scene([], 200).photo, { x: 0.99, y: 0.01 }, [])
    expect(quad.every((p) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1)).toBe(true)
  })
})

describe('endAtGap', () => {
  const [cols, rows] = [60, 80]
  const map = (table: (row: number) => boolean) => ({
    cols,
    rows,
    width: cols * CELL,
    height: rows * CELL,
    off: Float32Array.from({ length: cols * rows }, (_, i) => (table(Math.floor(i / cols)) ? 1 : 6)),
  })
  const quad: Point[] = [{ x: 60, y: 60 }, { x: 260, y: 60 }, { x: 260, y: 360 }, { x: 60, y: 360 }]

  it('cuts a shape off where the table shows before the next card', () => {
    const cut = endAtGap(quad, map((row) => row >= 54 && row <= 56))
    expect(cut[3].y).toBeGreaterThanOrEqual(54 * CELL)
    expect(cut[3].y).toBeLessThan(55 * CELL)
    expect(cut.slice(0, 2)).toEqual(quad.slice(0, 2))
  })

  it('leaves a shape alone without such a gap near an end', () => {
    expect(endAtGap(quad, map(() => false))).toEqual(quad)
    expect(endAtGap(quad, map((row) => row === 35))).toEqual(quad)
  })
})
