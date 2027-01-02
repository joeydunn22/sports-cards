import type { Flaw } from './sharpness'
import { backgroundMap, CELL, type CellMap } from './background'
import { dilate, readingOrder, type Box, type Pixels } from './cardDetect'
import { CARD_RATIO, edgeMap, meet, polygonArea, shapeRatio, sideCoverage, type Edges, type Line } from './cardEdges'
import { applyHomography, downscale, FULL_FRAME, homography, warpPerspective, type Point, type Quad } from './photoEdit'

/**
 * Finds every card in a photo of several, wherever they lie: any number, uneven rows, each with its own tilt,
 * in a toploader, sleeve, slab or nothing. Two steps. First, what isn't background (background.ts) falls into
 * regions, one per card and its holder. Then the card's own four edges are looked for inside each region.
 */

/** Long edge of the copy to pass in: enough to place a card's edges when nine share the photo. */
export const FIND_MAX = 2000
/** Regions are found on a copy this size. */
const REGION_MAX = 1000
/** Enough to see how one card lies in its own photo. */
const ONE_CARD_MAX = 500
/** Each holder is flattened to this long edge, with this margin round it, to look for the card in it. */
const VIEW_EDGE = 600
const VIEW_MARGIN = 0.04
/** A region is everything at least this unlike the background… */
const DIFFERENT = 2.3
/** …joined to something surely not background. */
const VERY_DIFFERENT = 4.5
/** Smallest card, as a share of the photo's area. */
const MIN_AREA = 0.01
/** Short side over long side of a card with whatever holds it: a slab is about 0.62, a toploader 0.75. */
const HOLDER_RATIO = { min: 0.56, max: 0.86 }
/** A region must fill this share of the rectangle round it, or it isn't one card. */
const MIN_FILL = 0.84
/** Cards may lie this far off straight, in degrees. */
const MAX_TILT = 14
const TILT_STEP = 0.5
/** …and this far off square inside their holder. */
const CARD_TILT = 4
/** Lines tried for each side of the card in its holder. */
const LINES_PER_SIDE = 16
/** An edge piece: at least this long (share of the window's short side), gaps no longer than this, mostly edge. */
const MIN_PIECE = 0.16
const MAX_GAP = 0.03
const MIN_DENSITY = 0.75
/** Pieces kept each way, longest first. */
const MAX_PIECES = 120
/** Pieces this close (px, at both ends of the shorter) are the same edge. */
const SAME_EDGE = 2
/** Opposite sides may differ this much in direction (slope), and neighbours this much from square: the camera angle. */
const MAX_SKEW = 0.06
/** How far a card's shape may be off 0.714, seen at an angle. */
const CARD_TOLERANCE = 0.03
/** A card's edge must be seen along this share of its worst side, and of all four on average. */
const SURE = { worst: 0.6, mean: 0.8 }
/** Enough for a card the user points at. */
const LIKELY = { worst: 0.35, mean: 0.6 }
/** A card stands out from its holder by at least about this (Sobel, so roughly 35 levels); plastic edges are fainter. */
const CLEAR_CONTRAST = 60
/**
 * How a card sits in what holds it: the share of the holder it fills, the least plastic on any side (share of
 * the holder's width or height), and the most. A toploader or magnetic case has plastic all round; a sleeve is
 * tight; a slab leaves its label's space at one end.
 */
const FITS = {
  case: { min: 0.64, max: 0.83, inset: 0.018, gap: 0.2 },
  sleeve: { min: 0.84, max: 1.04, inset: -0.03, gap: 0.09 },
  slab: { min: 0.4, max: 0.64, inset: 0.02, gap: 0.4 },
}
type Fit = keyof typeof FITS
/** A slab has its label at one end: the card leaves at least this much of the length free there. */
const LABEL_SPACE = 0.17
/** Smallest piece that can be a slab's label, and how far from the card's part it can seem to be (both in cells). */
const MIN_LABEL_CELLS = 60
const LABEL_GAP = 5
/** Holders this narrow for their length are slabs or magnetic cases. */
const NARROW = 0.7
/** A line across a card shape with this much background on it runs through the table between two cards. */
const GAP_SHARE = 0.85
/** Holders this narrow are taken for slabs and kept whole: PSA's come out at 0.59 to 0.63 from above, magnetic cases at 0.64 and up. */
const SLAB_RATIO = 0.64
/** Cards and sleeves are within this of 0.72 wide for their height; toploaders are wider. */
const SLEEVE_RATIO = { middle: 0.717, slack: 0.014 }
/** The card must look less like the background than the plastic round it does, by this on average (spreads). */
const MIN_STEP = 0.8

/**
 * One card in a photo. `quad` is the card as well as it can be told: its own edges, or a slab whole with its label,
 * or the holder when the card's edges aren't clear. `holder` is everything it sits in. `keep` is what gets saved
 * and what the AI reads: all of that with room to spare, since a frame printed on a card can pass for its edge.
 * Without it (corners set by hand) `quad` is saved as it is. `flaw`: the photo of it is worth taking again.
 */
export type Outline = { quad: Quad; holder: Quad; keep?: Quad; flaw?: Flaw }

/** Room left round everything found, as a share of its long side: edges come out this far off now and then. */
const KEEP_MARGIN = 0.03

/** Room round a card outlined by a tap: only its own edges are known, not its holder's. */
const TAP_MARGIN = 0.08

/** The part of the photo that is saved for a card. */
export const savedArea = ({ quad, keep }: Outline): Quad => keep ?? quad

/** The rectangle, tilted like the first of `quads`, round all of them with some room to spare. */
export function areaRound(quads: Quad[], width: number, height: number, margin = KEEP_MARGIN): Quad {
  const px = quads.map((q) => q.map((p) => ({ x: p.x * width, y: p.y * height })))
  const [tl, tr, br, bl] = px[0]
  const angle = Math.atan2(tr.y - tl.y + br.y - bl.y, tr.x - tl.x + br.x - bl.x)
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  const { x0, y0, x1, y1 } = boundsOf(px.flat().map(({ x, y }) => ({ x: x * cos + y * sin, y: y * cos - x * sin })))
  const room = margin * Math.max(x1 - x0, y1 - y0)
  const back = (u: number, v: number) => ({ x: clamp((u * cos - v * sin) / width), y: clamp((u * sin + v * cos) / height) })
  return [back(x0 - room, y0 - room), back(x1 + room, y0 - room), back(x1 + room, y1 + room), back(x0 - room, y1 + room)]
}

type Bounds = { x0: number; y0: number; x1: number; y1: number }
type Piece = Line & { from: number; to: number }
type Candidate = { quad: Point[]; area: number; worst: number; mean: number; contrast: number; fit: Fit | null }

/** Every card in the photo, in reading order. */
export function findCardOutlines(pixels: Pixels): Outline[] {
  const small = downscale(pixels, REGION_MAX)
  const { width, height } = small
  const map = backgroundMap(small)
  const found: Outline[] = []
  for (const { rect, cardShaped } of joinLabels(regions(map), map.cols)) {
    if (rect.area < (MIN_AREA * width * height) / CELL ** 2) continue
    const box = boundsOf(rect.quad.map(toPixel))
    const rough = rect.quad.map(toPixel)
    const holders = cardShaped ? [snapHolder(small, rough)] : cardsInRegion(small, box, map)
    for (const h of holders) {
      const outline = cardInHolder(pixels, normalize(h, width, height), map)
      // The card first: it lies the way the photo should, and can lie a little askew in its holder.
      const all = [outline.quad, outline.holder, ...(cardShaped ? [normalize(rough, width, height)] : [])]
      found.push({ ...outline, keep: areaRound(all, width, height) })
    }
  }
  return orderOutlines(found)
}

/**
 * The outline for a card the user tapped: the clearest card shape round the tap, or else a card shape the size
 * of the others there, for them to drag into place.
 */
export function findCardAt(photo: Pixels, tap: Point, others: Quad[]): Outline {
  const pixels = downscale(photo, REGION_MAX)
  const { width, height } = pixels
  const at = { x: tap.x * width, y: tap.y * height }
  const like = others.length > 0 ? others.map((q) => longSide(q.map((p) => ({ x: p.x * width, y: p.y * height })))) : null
  const size = like ? median(like) : 0.4 * Math.max(width, height)
  const reach = like ? 1.1 * size : 0.75 * size
  const window = clampBounds({ x0: at.x - reach, y0: at.y - reach, x1: at.x + reach, y1: at.y + reach }, width, height)
  const taken = others.map((q) => boundsOf(q.map((p) => ({ x: p.x * width, y: p.y * height }))))
  const candidates = cardShapes(pixels, window, LIKELY, CARD_TOLERANCE + 0.03).filter(
    (c) =>
      containsPoint(c.quad, at) &&
      !taken.some((t) => overlap(t, boundsOf(c.quad)) > 0.1) &&
      (!like || Math.abs(longSide(c.quad) / size - 1) <= 0.3),
  )
  const best = clearest(candidates)
  const quad = normalize(best?.quad ?? uprightCard(at, size, width, height), width, height)
  return { quad, holder: quad, keep: areaRound([quad], width, height, TAP_MARGIN) }
}

/** In a photo of one card: the smallest share of it that the card, or a frame printed on it, takes up. */
const MIN_ONE_CARD = 0.3

/** The clearest card shape in a photo of one card: its edges, its holder's or a frame printed on it, which all lie the same way. */
export function oneCardShape(photo: Pixels): Quad | null {
  const pixels = downscale(photo, ONE_CARD_MAX)
  const { width, height } = pixels
  const middle = { x: width / 2, y: height / 2 }
  const shapes = (needed: typeof SURE) =>
    cardShapes(pixels, { x0: 0, y0: 0, x1: width, y1: height }, needed, CARD_TOLERANCE + 0.03).filter(
      (c) => c.area >= MIN_ONE_CARD * width * height && containsPoint(c.quad, middle),
    )
  const best = clearest(shapes(SURE)) ?? clearest(shapes(LIKELY))
  return best && normalize(best.quad, width, height)
}

/** Top-to-bottom rows, left-to-right within a row. */
export function orderOutlines(outlines: Outline[]): Outline[] {
  const boxes = outlines.map((outline) => ({ ...quadBox(outline.holder), outline }))
  return (readingOrder(boxes) as typeof boxes).map((b) => b.outline)
}

/** The upright box round a quad. */
export function quadBox(quad: Point[]): Box {
  const { x0, y0, x1, y1 } = boundsOf(quad)
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

/** Is the point inside the four corners (clockwise)? */
export function containsPoint(quad: Point[], { x, y }: Point): boolean {
  return quad.every((a, i) => {
    const b = quad[(i + 1) % 4]
    return (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) >= 0
  })
}

type Rectangle = { quad: Point[]; area: number }
type Shaped = { cells: number[]; rect: Rectangle; cardShaped: boolean }

function shapeOf(cells: number[], cols: number): Shaped {
  const rect = fitRectangle(cells, cols)
  const ratio = shapeRatio(rect.quad)
  return { cells, rect, cardShaped: cells.length / rect.area >= MIN_FILL && ratio >= HOLDER_RATIO.min && ratio <= HOLDER_RATIO.max }
}

/** A slab's label can come apart from its card: a piece that isn't card-shaped joins the neighbour it makes a slab with. */
function joinLabels(all: number[][], cols: number): Shaped[] {
  const shapes = all.filter((cells) => cells.length >= MIN_LABEL_CELLS).map((cells) => shapeOf(cells, cols))
  for (const label of [...shapes]) {
    if (label.cardShaped || label.cells.length / label.rect.area < MIN_FILL) continue
    const near = grow(boundsOf(label.rect.quad), LABEL_GAP)
    for (const card of shapes) {
      if (card === label || !card.cardShaped || overlap(near, boundsOf(card.rect.quad)) === 0) continue
      // As long as the card is wide, like every slab label.
      if (Math.abs(longSide(label.rect.quad) / shortSide(card.rect.quad) - 1) > 0.25) continue
      const slab = shapeOf([...label.cells, ...card.cells], cols)
      if (!slab.cardShaped || shapeRatio(slab.rect.quad) >= NARROW) continue
      shapes.splice(shapes.indexOf(label), 1)
      shapes.splice(shapes.indexOf(card), 1, slab)
      break
    }
  }
  return shapes
}

const grow = ({ x0, y0, x1, y1 }: Bounds, by: number): Bounds => ({ x0: x0 - by, y0: y0 - by, x1: x1 + by, y1: y1 + by })

/** Connected areas that stand out from the background, holes filled in. Gaps of a cell or two are bridged (a slab and its label). */
function regions({ cols, rows, off: measured }: CellMap): number[][] {
  const different = Uint8Array.from(measured, (v) => (v >= DIFFERENT ? 1 : 0))
  const bridged = erode(dilate(different, cols, rows, 1), cols, rows, 1)
  const off = measured.map((v, i) => (bridged[i] ? Math.max(v, DIFFERENT) : v))
  const seen = new Uint8Array(off.length)
  const out: number[][] = []
  for (let start = 0; start < off.length; start++) {
    if (seen[start] || off[start] < VERY_DIFFERENT) continue
    const cells = flood([start], cols, rows, (i) => !seen[i] && off[i] >= DIFFERENT, seen)
    // Holes: whatever can't be reached from outside the region's box.
    const inside = new Uint8Array(off.length)
    for (const i of cells) inside[i] = 1
    const box = boundsOf(cells.map((i) => ({ x: i % cols, y: Math.floor(i / cols) })))
    const border: number[] = []
    const reached = new Uint8Array(off.length)
    const inBox = (i: number) => i % cols >= box.x0 && i % cols <= box.x1 && Math.floor(i / cols) >= box.y0 && Math.floor(i / cols) <= box.y1
    for (let y = box.y0; y <= box.y1; y++) {
      for (let x = box.x0; x <= box.x1; x++) {
        const i = y * cols + x
        if ((x === box.x0 || x === box.x1 || y === box.y0 || y === box.y1) && !inside[i]) border.push(i)
      }
    }
    for (const i of border) reached[i] = 1
    flood(border, cols, rows, (i) => inBox(i) && !inside[i] && !reached[i], reached)
    const filled: number[] = []
    for (let y = box.y0; y <= box.y1; y++) for (let x = box.x0; x <= box.x1; x++) if (!reached[y * cols + x]) filled.push(y * cols + x)
    out.push(filled)
  }
  return out
}

function erode(mask: Uint8Array, cols: number, rows: number, radius: number): Uint8Array {
  return dilate(mask.map((v) => 1 - v), cols, rows, radius).map((v) => 1 - v)
}

function flood(starts: number[], cols: number, rows: number, accept: (i: number) => boolean, mark: Uint8Array): number[] {
  const stack = [...starts]
  const out = [...starts]
  for (const i of starts) mark[i] = 1
  while (stack.length) {
    const i = stack.pop()!
    const x = i % cols
    const y = (i - x) / cols
    for (const n of [x > 0 ? i - 1 : -1, x < cols - 1 ? i + 1 : -1, y > 0 ? i - cols : -1, y < rows - 1 ? i + cols : -1]) {
      if (n < 0 || mark[n] || !accept(n)) continue
      mark[n] = 1
      stack.push(n)
      out.push(n)
    }
  }
  return out
}

/** The tightest tilted rectangle round a region's cells, leaving out the outermost 1% each way (in cells). */
function fitRectangle(cells: number[], cols: number): Rectangle {
  let best: (Rectangle & { cost: number }) | null = null
  for (let deg = -MAX_TILT; deg <= MAX_TILT; deg += 1) {
    const a = (deg * Math.PI) / 180
    const [cos, sin] = [Math.cos(a), Math.sin(a)]
    const uOf = Float32Array.from(cells, (i) => ((i % cols) + 0.5) * cos + (Math.floor(i / cols) + 0.5) * sin)
    const vOf = Float32Array.from(cells, (i) => -((i % cols) + 0.5) * sin + (Math.floor(i / cols) + 0.5) * cos)
    const us = uOf.slice().sort()
    const vs = vOf.slice().sort()
    const at = (s: Float32Array, q: number) => s[Math.min(s.length - 1, Math.floor(q * s.length))]
    const [u0, u1, v0, v1] = [at(us, 0.01) - 0.5, at(us, 0.99) + 0.5, at(vs, 0.01) - 0.5, at(vs, 0.99) + 0.5]
    const area = (u1 - u0) * (v1 - v0)
    // Corners left outside count against an angle, or a tilted card's could pass for the outermost 1%.
    let outside = 0
    for (let k = 0; k < cells.length; k++) if (uOf[k] < u0 || uOf[k] > u1 || vOf[k] < v0 || vOf[k] > v1) outside++
    const cost = area + 2 * outside
    if (best && cost >= best.cost) continue
    const back = (u: number, v: number) => ({ x: u * cos - v * sin, y: u * sin + v * cos })
    best = { area, cost, quad: [back(u0, v0), back(u1, v0), back(u1, v1), back(u0, v1)] }
  }
  return best!
}

const toPixel = (p: Point): Point => ({ x: p.x * CELL, y: p.y * CELL })

/** A region's rough rectangle moved onto the edges of the holder (or the card, if it's in nothing). */
function snapHolder(pixels: Pixels, rough: Point[]): Point[] {
  const b = boundsOf(rough)
  const pad = 14
  const window = clampBounds({ x0: b.x0 - pad, y0: b.y0 - pad, x1: b.x1 + pad, y1: b.y1 + pad }, pixels.width, pixels.height)
  const local = rough.map((p) => ({ x: p.x - window.x0, y: p.y - window.y0 }))
  return snapQuad(edgeMap(crop(pixels, window)), local, 9).map((p) => ({ x: p.x + window.x0, y: p.y + window.y0 }))
}

/** The card in one holder: its own edges if they're clear, else the holder's. */
function cardInHolder(pixels: Pixels, holder: Quad, map: CellMap): Outline {
  const px = holder.map((p) => ({ x: p.x * pixels.width, y: p.y * pixels.height }))
  const w = (Math.hypot(px[1].x - px[0].x, px[1].y - px[0].y) + Math.hypot(px[2].x - px[3].x, px[2].y - px[3].y)) / 2
  const h = (Math.hypot(px[3].x - px[0].x, px[3].y - px[0].y) + Math.hypot(px[2].x - px[1].x, px[2].y - px[1].y)) / 2
  // The flattened holder with a margin; `inner` is where the holder itself lands in it.
  const m = VIEW_MARGIN
  const inner = FULL_FRAME.map(({ x, y }) => ({ x: (x + m) / (1 + 2 * m), y: (y + m) / (1 + 2 * m) }))
  const toPhoto = homography(inner, holder)
  const around = FULL_FRAME.map((p) => applyHomography(toPhoto, p)) as Quad
  const scale = VIEW_EDGE / Math.max(w, h)
  const view = warpPerspective(pixels, around, Math.round(w * scale * (1 + 2 * m)), Math.round(h * scale * (1 + 2 * m)))
  const frame = inner.map((p) => ({ x: p.x * view.width, y: p.y * view.height }))
  const inPhoto = (p: Point) => applyHomography(toPhoto, { x: p.x / view.width, y: p.y / view.height })
  const ratio = Math.min(w, h) / Math.max(w, h)
  const card = cardOf(uprightCards(view, frame), ratio, (quad) => {
    const q = quad.map(inPhoto)
    return standOut(map, q, -0.04) - standOut(map, q, 0.05)
  })
  if (!card) return { quad: holder, holder }
  const quad = card.quad.map(inPhoto)
  return { quad: quad.map((p) => ({ x: clamp(p.x), y: clamp(p.y) })) as Quad, holder }
}

/**
 * Which of the candidates is the card, or null to keep the whole holder: for a slab, and whenever it isn't
 * certain (a frame printed on a card with nothing round it looks much like a card in a toploader).
 */
function cardOf(candidates: Candidate[], holderRatio: number, step: (quad: Point[]) => number): Candidate | null {
  if (holderRatio < SLAB_RATIO) return null
  const best = (fit: Fit) => clearest(candidates.filter((c) => c.fit === fit))
  const inCase = best('case')
  if (holderRatio < NARROW) return inCase && (!best('slab') || step(inCase.quad) >= MIN_STEP) ? inCase : null
  const snug = Math.abs(holderRatio - SLEEVE_RATIO.middle) <= SLEEVE_RATIO.slack
  if (inCase && step(inCase.quad) >= (snug ? 2 * MIN_STEP : MIN_STEP / 2)) return inCase
  return snug ? best('sleeve') : null
}

/** How unlike the background the photo is along a quad moved outward by `out` (share of its size), at the median of each side, averaged. */
function standOut({ cols, rows, off, width, height }: CellMap, quad: Point[], out: number): number {
  const cx = quad.reduce((s, p) => s + p.x, 0) / 4
  const cy = quad.reduce((s, p) => s + p.y, 0) / 4
  const k = 1 + 2 * out
  let sum = 0
  quad.forEach((a, i) => {
    const b = quad[(i + 1) % 4]
    const values: number[] = []
    for (let t = 0.1; t < 0.95; t += 0.05) {
      const x = cx + (a.x + (b.x - a.x) * t - cx) * k
      const y = cy + (a.y + (b.y - a.y) * t - cy) * k
      const col = Math.min(cols - 1, Math.max(0, Math.floor((x * width) / CELL)))
      const row = Math.min(rows - 1, Math.max(0, Math.floor((y * height) / CELL)))
      values.push(Math.min(10, off[row * cols + col]))
    }
    sum += median(values) / 4
  })
  return sum
}

/** How a quad would sit in the holder, or null when nothing holds a card like that. */
function fitOf(quad: Point[], frame: Point[]): Fit | null {
  const c = boundsOf(quad)
  const f = boundsOf(frame)
  const [w, h] = [f.x1 - f.x0, f.y1 - f.y0]
  const sides = [(c.x0 - f.x0) / w, (f.x1 - c.x1) / w, (c.y0 - f.y0) / h, (f.y1 - c.y1) / h]
  const ends = h >= w ? sides.slice(2) : sides.slice(0, 2)
  const share = polygonArea(quad) / polygonArea(frame)
  const fits = (fit: Fit) => {
    const { min, max, inset, gap } = FITS[fit]
    return share >= min && share <= max && Math.min(...sides) >= inset && Math.max(...sides) <= gap
  }
  if (fits('slab') && Math.max(...ends) >= LABEL_SPACE) return 'slab'
  return fits('case') ? 'case' : fits('sleeve') ? 'sleeve' : null
}

/** Card shapes in a flattened holder, where the card is close to upright: the best few lines for each side, combined. */
function uprightCards(view: Pixels, frame: Point[]): Candidate[] {
  const edges = edgeMap(view)
  const { width, height } = edges
  const slack = 0.012 * VIEW_EDGE
  const middle = { x: (frame[0].x + frame[2].x) / 2, y: (frame[0].y + frame[2].y) / 2 }
  const verticals = edgePieces(edges, true, CARD_TILT)
  const acrosses = edgePieces(edges, false, CARD_TILT)
  // Where a line is, measured at the middle of the holder.
  const best = (pieces: Piece[], from: number, to: number) => pieces.filter((l) => l.a >= from && l.a <= to).slice(0, LINES_PER_SIDE)
  const lefts = best(verticals, frame[0].x - slack, middle.x)
  const rights = best(verticals, middle.x, frame[2].x + slack)
  const tops = best(acrosses, frame[0].y - slack, middle.y)
  const bottoms = best(acrosses, middle.y, frame[2].y + slack)

  const out: Candidate[] = []
  for (const left of lefts) {
    for (const right of rights) {
      if (Math.abs(left.b - right.b) > MAX_SKEW) continue
      for (const top of tops) {
        if (Math.abs(top.b + (left.b + right.b) / 2) > MAX_SKEW) continue
        for (const bottom of bottoms) {
          if (Math.abs(bottom.b - top.b) > MAX_SKEW) continue
          const w = right.a - left.a
          const h = bottom.a - top.a
          if (Math.abs(Math.min(w, h) / Math.max(w, h) - CARD_RATIO) > CARD_TOLERANCE + 0.02) continue
          const quad = [meet(left, top, edges), meet(right, top, edges), meet(right, bottom, edges), meet(left, bottom, edges)]
          if (Math.abs(shapeRatio(quad) - CARD_RATIO) > CARD_TOLERANCE) continue
          const fit = fitOf(quad, frame)
          if (!fit) continue
          const sides: [Point, Point, boolean][] = [
            [quad[0], quad[3], true],
            [quad[1], quad[2], true],
            [quad[0], quad[1], false],
            [quad[3], quad[2], false],
          ]
          const cover = sides.map(([p, q, vertical]) => sideCoverage(edges, p, q, vertical))
          const worst = Math.min(...cover)
          const mean = cover.reduce((sum, c) => sum + c, 0) / 4
          if (worst < SURE.worst || mean < SURE.mean) continue
          const contrast = Math.min(...sides.map(([p, q, vertical]) => sideContrast(edges, p, q, vertical)))
          out.push({ quad, area: polygonArea(quad), worst, mean, contrast, fit })
        }
      }
    }
  }
  return out.filter((c) => c.quad.every((p) => p.x >= 0 && p.y >= 0 && p.x < width && p.y < height))
}

/** Several cards lying against each other make one region of another shape: separate them by their edges. */
function cardsInRegion(pixels: Pixels, box: Bounds, map: CellMap): Point[][] {
  const window = clampBounds({ x0: box.x0 - 10, y0: box.y0 - 10, x1: box.x1 + 10, y1: box.y1 + 10 }, pixels.width, pixels.height)
  const minArea = MIN_AREA * pixels.width * pixels.height
  const candidates = cardShapes(pixels, window, SURE, CARD_TOLERANCE + 0.04).filter((c) => c.area >= minArea && backgroundShare(c.quad, map) < 0.12)
  const kept: Candidate[] = []
  for (const c of candidates.sort((p, q) => q.area * q.mean ** 2 - p.area * p.mean ** 2)) {
    if (!kept.some((k) => overlap(boundsOf(k.quad), boundsOf(c.quad)) > 0.08)) kept.push(c)
  }
  return kept.map((c) => (shapeRatio(c.quad) < NARROW ? endAtGap(c.quad, map) : c.quad))
}

/** A shape that runs on to the next card's holder, cut off where the table shows between the two. Others stay as they are. */
export function endAtGap(quad: Point[], { cols, rows, off }: CellMap): Point[] {
  const [tl, tr, br, bl] = quad
  const on = (a: Point, b: Point, t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
  const [w, h] = sidesOf(quad)
  const tall = h >= w
  const across = (t: number): [Point, Point] => (tall ? [on(tl, bl, t), on(tr, br, t)] : [on(tl, tr, t), on(bl, br, t)])
  const isTable = (t: number) => {
    const [a, b] = across(t)
    const cells = Array.from({ length: 30 }, (_, i) => on(a, b, 0.05 + (0.9 * i) / 29)).map(({ x, y }) => {
      const col = Math.min(cols - 1, Math.max(0, Math.floor(x / CELL)))
      return off[Math.min(rows - 1, Math.max(0, Math.floor(y / CELL))) * cols + col]
    })
    return cells.filter((v) => v < DIFFERENT).length >= GAP_SHARE * cells.length
  }
  let [from, to] = [0, 1]
  for (let t = 0.02; t < 0.2; t += CELL / 2 / Math.max(w, h)) {
    if (isTable(t)) from = t
    if (isTable(1 - t)) to = 1 - t
  }
  const [a, b] = across(from)
  const [c, d] = across(to)
  return tall ? [a, b, d, c] : [a, c, d, b]
}

/** Share of a quad that looks like background. */
function backgroundShare(quad: Point[], { cols, rows, off }: CellMap): number {
  const { x0, y0, x1, y1 } = boundsOf(quad)
  let background = 0
  let n = 0
  for (let cy = Math.floor(y0 / CELL); cy <= Math.min(rows - 1, y1 / CELL); cy++) {
    for (let cx = Math.floor(x0 / CELL); cx <= Math.min(cols - 1, x1 / CELL); cx++) {
      if (cx < 0 || cy < 0 || !containsPoint(quad, { x: (cx + 0.5) * CELL, y: (cy + 0.5) * CELL })) continue
      n++
      if (off[cy * cols + cx] < DIFFERENT) background++
    }
  }
  return n ? background / n : 1
}

/**
 * The best of several card shapes over one card: mostly the one with an edge all along it, with size as the
 * tiebreak, since a frame printed on a card has clear edges too.
 */
function clearest(candidates: Candidate[]): Candidate | null {
  const largest = candidates.reduce((m, c) => Math.max(m, c.area), 0)
  const score = (c: Candidate) => c.mean + 0.5 * c.worst + 0.8 * (c.area / largest) + 1.5 * Math.min(1, c.contrast / CLEAR_CONTRAST)
  return candidates.reduce<Candidate | null>((a, b) => (a && score(a) >= score(b) ? a : b), null)
}

/** Each side moved (both ends, up to `reach` px) onto the clearest edge nearby; a side with none stays. */
export function snapQuad(edges: Edges, quad: Point[], reach: number): Point[] {
  const { width, height } = edges
  const side = (p: Point, q: Point, vertical: boolean): Line => {
    let best = { p, q, score: 0.45 }
    for (let i = -reach; i <= reach; i++) {
      for (let j = Math.max(-reach, i - 4); j <= Math.min(reach, i + 4); j++) {
        const [a, b] = vertical ? [{ x: p.x + i, y: p.y }, { x: q.x + j, y: q.y }] : [{ x: p.x, y: p.y + i }, { x: q.x, y: q.y + j }]
        const score = sideCoverage(edges, a, b, vertical) - (0.1 * Math.abs(i + j)) / (2 * reach)
        if (score > best.score) best = { p: a, q: b, score }
      }
    }
    const { p: a, q: b } = best
    const slope = vertical ? (b.x - a.x) / (b.y - a.y) : (b.y - a.y) / (b.x - a.x)
    return { vertical, a: vertical ? a.x + slope * (height / 2 - a.y) : a.y + slope * (width / 2 - a.x), b: slope, score: best.score }
  }
  const [tl, tr, br, bl] = quad
  const [top, right, bottom, left] = [side(tl, tr, false), side(tr, br, true), side(bl, br, false), side(tl, bl, true)]
  return [meet(left, top, edges), meet(right, top, edges), meet(right, bottom, edges), meet(left, bottom, edges)]
}

/** Straight pieces of edge running one way, longest first, one per edge. */
function edgePieces({ up, across, width, height }: Edges, vertical: boolean, maxTilt: number): Piece[] {
  const map = vertical ? up : across
  const along = vertical ? height : width
  const span = vertical ? width : height
  const stepAlong = vertical ? width : 1
  const stepAcross = vertical ? 1 : width
  const center = along / 2
  const short = Math.min(width, height)
  const minLength = MIN_PIECE * short
  const maxGap = Math.round(MAX_GAP * short)
  const step = Math.min(TILT_STEP, maxTilt / 16)
  const pieces: Piece[] = []
  const reach = Math.ceil(Math.tan((maxTilt * Math.PI) / 180) * center)
  for (let deg = -maxTilt; deg <= maxTilt; deg += step) {
    const b = Math.tan((deg * Math.PI) / 180)
    const shift = Int32Array.from({ length: along }, (_, v) => Math.round(b * (v - center)))
    for (let a = -reach; a < span + reach; a++) {
      let from = -1
      let last = -1
      let hits = 0
      const close = () => {
        const length = last - from + 1
        if (from >= 0 && length >= minLength && hits >= MIN_DENSITY * length) pieces.push({ vertical, a, b, score: hits, from, to: last })
        from = -1
        hits = 0
      }
      for (let v = 0; v < along; v++) {
        const u = a + shift[v]
        if (u >= 0 && u < span && map[v * stepAlong + u * stepAcross] === 1) {
          if (from >= 0 && v - last > maxGap) close()
          if (from < 0) from = v
          last = v
          hits++
        }
      }
      close()
    }
  }
  pieces.sort((p, q) => q.score - p.score)
  const kept: Piece[] = []
  const at = (l: Line, v: number) => l.a + l.b * (v - center)
  for (const piece of pieces) {
    if (kept.length === MAX_PIECES) break
    const same = kept.some(
      (k) =>
        Math.abs(at(k, piece.from) - at(piece, piece.from)) < SAME_EDGE &&
        Math.abs(at(k, piece.to) - at(piece, piece.to)) < SAME_EDGE &&
        Math.min(k.to, piece.to) - Math.max(k.from, piece.from) > 0.6 * (piece.to - piece.from),
    )
    if (!same) kept.push(piece)
  }
  return kept
}

/** Every card-shaped rectangle in part of the photo with an edge along most of its sides (in the photo's pixels). */
function cardShapes(pixels: Pixels, window: Bounds, needed: { worst: number; mean: number }, tolerance: number, maxTilt = MAX_TILT): Candidate[] {
  const edges = edgeMap(crop(pixels, window))
  const { width, height } = edges
  const minRatio = CARD_RATIO - tolerance
  const maxRatio = CARD_RATIO + tolerance
  const minSide = 0.05 * Math.max(pixels.width, pixels.height)
  const verticals = edgePieces(edges, true, maxTilt)
  const acrosses = edgePieces(edges, false, maxTilt)
  const shared = (from: number, to: number, a: number, b: number) => Math.min(to, b) - Math.max(from, a)
  const out: Candidate[] = []
  // A side is checked once however many rectangles share it (to the nearest 2 px along the line).
  const checked = new Map<string, number>()
  const coverage = (line: Line, id: string, p: Point, q: Point) => {
    const [from, to] = line.vertical ? [p.y, q.y] : [p.x, q.x]
    const key = `${id}:${Math.round(from / 2)}:${Math.round(to / 2)}`
    let share = checked.get(key)
    if (share === undefined) checked.set(key, (share = sideCoverage(edges, p, q, line.vertical)))
    return share
  }

  verticals.forEach((left, li) => {
    verticals.forEach((right, ri) => {
      if (Math.abs(left.b - right.b) > MAX_SKEW) return
      const y = (Math.max(left.from, right.from) + Math.min(left.to, right.to)) / 2
      const x0 = left.a + left.b * (y - height / 2)
      const x1 = right.a + right.b * (y - height / 2)
      const w = x1 - x0
      if (w < minSide) return
      const slope = -(left.b + right.b) / 2
      const lines = acrosses
        .map((line, index) => ({ line, index, y: line.a + line.b * ((x0 + x1) / 2 - width / 2) }))
        .filter(({ line }) => Math.abs(line.b - slope) <= MAX_SKEW && shared(line.from, line.to, x0, x1) >= 0.2 * w)
        .sort((p, q) => p.y - q.y)
      for (let t = 0; t < lines.length; t++) {
        for (let k = t + 1; k < lines.length; k++) {
          const h = lines[k].y - lines[t].y
          if (h > w / (minRatio - 0.02)) break
          const ratio = Math.min(w, h) / Math.max(w, h)
          if (h < minSide || ratio < minRatio - 0.02 || ratio > maxRatio + 0.02) continue
          if (shared(left.from, left.to, lines[t].y, lines[k].y) < 0.2 * h) continue
          if (shared(right.from, right.to, lines[t].y, lines[k].y) < 0.2 * h) continue
          const [top, bottom] = [lines[t].line, lines[k].line]
          const quad = [meet(left, top, edges), meet(right, top, edges), meet(right, bottom, edges), meet(left, bottom, edges)]
          if (!quad.every((p) => p.x >= -2 && p.y >= -2 && p.x <= width + 1 && p.y <= height + 1)) continue
          const exact = shapeRatio(quad)
          if (exact < minRatio || exact > maxRatio) continue
          const sides = [
            coverage(left, `v${li}`, quad[0], quad[3]),
            coverage(right, `v${ri}`, quad[1], quad[2]),
            coverage(top, `h${lines[t].index}`, quad[0], quad[1]),
            coverage(bottom, `h${lines[k].index}`, quad[3], quad[2]),
          ]
          const worst = Math.min(...sides)
          const mean = sides.reduce((s, c) => s + c, 0) / 4
          if (worst < needed.worst || mean < needed.mean) continue
          const contrast = Math.min(
            sideContrast(edges, quad[0], quad[3], true),
            sideContrast(edges, quad[1], quad[2], true),
            sideContrast(edges, quad[0], quad[1], false),
            sideContrast(edges, quad[3], quad[2], false),
          )
          out.push({ quad: quad.map((p) => ({ x: p.x + window.x0, y: p.y + window.y0 })), area: polygonArea(quad), worst, mean, contrast, fit: null })
        }
      }
    })
  })
  return out
}

/** The contrast most of a side has at least (its lower third), within a pixel either way. */
function sideContrast({ gx, gy, width, height }: Edges, p: Point, q: Point, vertical: boolean): number {
  const values: number[] = []
  for (let k = 0; k < 40; k++) {
    const t = 0.05 + (0.9 * k) / 39
    const x = Math.min(width - 2, Math.max(1, Math.round(p.x + t * (q.x - p.x))))
    const y = Math.min(height - 2, Math.max(1, Math.round(p.y + t * (q.y - p.y))))
    const i = y * width + x
    values.push(vertical ? Math.max(gx[i - 1], gx[i], gx[i + 1]) : Math.max(gy[i - width], gy[i], gy[i + width]))
  }
  return values.sort((a, b) => a - b)[13]
}

function crop({ width, data }: Pixels, { x0, y0, x1, y1 }: Bounds): Pixels {
  const w = x1 - x0
  const h = y1 - y0
  const out = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    const from = ((y + y0) * width + x0) * 4
    out.set(data.subarray(from, from + w * 4), y * w * 4)
  }
  return { width: w, height: h, data: out }
}

/** An upright toploader-shaped quad of this height round a point, moved to stay inside the photo. */
function uprightCard(at: Point, size: number, width: number, height: number): Point[] {
  const h = Math.min(size, 0.9 * height, (0.9 * width) / 0.75)
  const w = 0.75 * h
  const x = Math.min(Math.max(at.x - w / 2, 0), width - w)
  const y = Math.min(Math.max(at.y - h / 2, 0), height - h)
  return [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ]
}

function clampBounds({ x0, y0, x1, y1 }: Bounds, width: number, height: number): Bounds {
  return {
    x0: Math.max(0, Math.floor(x0)),
    y0: Math.max(0, Math.floor(y0)),
    x1: Math.min(width, Math.ceil(x1)),
    y1: Math.min(height, Math.ceil(y1)),
  }
}

function boundsOf(points: Point[]): Bounds {
  const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }
  for (const { x, y } of points) {
    if (x < box.x0) box.x0 = x
    if (x > box.x1) box.x1 = x
    if (y < box.y0) box.y0 = y
    if (y > box.y1) box.y1 = y
  }
  return box
}

/** Shared area of two boxes as a share of the smaller. */
function overlap(a: Bounds, b: Bounds): number {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)
  if (w <= 0 || h <= 0) return 0
  return (w * h) / Math.min((a.x1 - a.x0) * (a.y1 - a.y0), (b.x1 - b.x0) * (b.y1 - b.y0))
}

/** Width and height of a quad: the average of its opposite sides. */
function sidesOf([tl, tr, br, bl]: Point[]): [number, number] {
  const d = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y)
  return [(d(tl, tr) + d(bl, br)) / 2, (d(tl, bl) + d(tr, br)) / 2]
}
const longSide = (quad: Point[]) => Math.max(...sidesOf(quad))
const shortSide = (quad: Point[]) => Math.min(...sidesOf(quad))

function median(values: number[]): number {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]
}

const clamp = (v: number) => Math.min(1, Math.max(0, v))

const normalize = (quad: Point[], width: number, height: number) =>
  quad.map((p) => ({ x: clamp(p.x / width), y: clamp(p.y / height) })) as Quad
