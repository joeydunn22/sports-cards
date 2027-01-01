import type { Pixels } from '../../lib/cardDetect'
import { areaRound, containsPoint, savedArea, type Outline } from '../../lib/cardFinder'
import { downscale, growQuad, type Point, type Quad } from '../../lib/photoEdit'
import { CLEAR_RUN, cutCard, printRun } from '../../lib/printRun'

/**
 * Telling which back belongs to which front when the two photos of one layout were taken with the phone held
 * differently. The cards stay where they lie when they're flipped, so the backs photo is laid over the fronts
 * photo in each of the four quarter turns: the right one puts every card on a card lying the same way, and the
 * table's own grain, seams or pattern on itself. That last part settles even a perfectly regular grid.
 */

/** What's remembered of a photo for comparing it with others, without keeping the photo itself open. */
export type PhotoLook = {
  /** The whole photo, tiny: for the table around the cards. */
  small: Pixels
  /** How much its cards look like print rather than pictures (see `printLevel`); null without cards. */
  print: number | null
  /** Which way the print runs on each card found, by where the card is (see `printLines`). */
  lines?: { at: Point; run: number }[]
}

export type MatchPhoto = {
  width: number
  height: number
  outlines: Outline[]
  look?: PhotoLook
  /** Quarter turns clockwise the phone asked for when showing the photo (its EXIF orientation). */
  shownTurned?: Turn
}

/** Quarter turns clockwise that bring the backs photo round to the fronts photo. */
export type Turn = 0 | 1 | 2 | 3
export type BackMatch = {
  /** `order[i]` is the back lying where front i lay. */
  order: number[]
  turn: Turn
  /** The next best pairing, when another turn fits about as well: only a look at the cards can tell then. */
  other: number[] | null
  /** How far off the backs lie from the fronts, in card lengths. */
  misfit: number
  place: Placement
}

export const LOOK_MAX = 300
const TURNS: Turn[] = [0, 1, 2, 3]
/** Fits this close to the best one leave it open. */
const CLOSE_CALL = 0.1
/** Nobody walks round the table between the two photos: half a turn needs better evidence. */
const HALF_TURN_COST = 0.3
/**
 * A phone held flat over a table often misjudges which way is up, so one photo is turned and the other isn't
 * though it never moved. When the two were turned differently, that turn is the likely one.
 */
const PHONE_TURN_BONUS = 0.2

type Fit = ReturnType<typeof overlay> & { turn: Turn; cost: number }

/** Whole layouts lie on each other this well; past it, some cards must be missing from one or both photos. */
const WHOLE_MISFIT = 0.2

function bestFits(front: MatchPhoto, back: MatchPhoto): Fit[] {
  if (front.outlines.length === back.outlines.length) {
    const whole = fitsOf(front, back, true)
    if (whole[0].misfit <= WHOLE_MISFIT && whole[0].crossed < 0.2) return whole
    // As many cards in both, but not the same ones: each photo misses another card.
    const partly = fitsOf(front, back, false)
    const placed = partly[0].order.filter((b) => b >= 0).length
    return enough(placed, front.outlines.length) && partly[0].misfit <= FILL_MISFIT ? partly : whole
  }
  return fitsOf(front, back, false)
}

/** Enough cards lie on each other to be the same layout: most of them, and never just a pair or two. */
const enough = (placed: number, of: number) => placed >= 3 && placed >= of * 0.6

function fitsOf(front: MatchPhoto, back: MatchPhoto, whole: boolean): Fit[] {
  const phone = ((front.shownTurned ?? 0) - (back.shownTurned ?? 0) + 4) % 4
  return TURNS.map((turn) => {
    const fit = overlay(front, back, turn, whole)
    const table = front.look && back.look ? tableFit(front, back, turn, fit.place) : 0
    const cost =
      Math.min(1, fit.misfit) +
      fit.crossed +
      fit.order.filter((b) => b < 0).length / fit.order.length +
      (turn === 2 ? HALF_TURN_COST : 0) -
      (phone !== 0 && turn === phone ? PHONE_TURN_BONUS : 0) -
      Math.max(0, table)
    return { ...fit, turn, cost }
  }).sort((a, b) => a.cost - b.cost)
}

/** Matches made before: the same two sets of outlines come by on every redraw. */
const matches = new WeakMap<Outline[], WeakMap<Outline[], BackMatch>>()

/** Pairs the cards of two photos showing the same number of them; null when the numbers differ. */
export function matchBacks(front: MatchPhoto, back: MatchPhoto): BackMatch | null {
  if (front.outlines.length !== back.outlines.length || front.outlines.length === 0) return null
  const known = matches.get(front.outlines)?.get(back.outlines)
  if (known) return known
  const [best, ...others] = bestFits(front, back)
  const rival = others.find((o) => o.cost <= best.cost + CLOSE_CALL && o.order.some((b, i) => b !== best.order[i]))
  const match = { order: complete(best.order), turn: best.turn, other: rival ? complete(rival.order) : null, misfit: best.misfit, place: best.place }
  if (!matches.has(front.outlines)) matches.set(front.outlines, new WeakMap())
  matches.get(front.outlines)!.set(back.outlines, match)
  return match
}

/** Fronts with no back in its place get the ones left over, so every card has one. */
function complete(order: number[]): number[] {
  const left = order.map((_, i) => i).filter((b) => !order.includes(b))
  return order.map((b) => (b < 0 ? left.shift()! : b))
}

/** The rest of the cards must lie this well on each other before a missed one is filled in, in card lengths. */
const FILL_MISFIT = 0.2

/**
 * Cards one photo shows and the finder missed in the other: where they should be, by the cards both have. Null
 * when nothing is missing or the two don't look like the same layout.
 */
export function missedCards(front: MatchPhoto, back: MatchPhoto): { front: Quad[]; back: Quad[] } | null {
  const [fewer, more] = [front.outlines.length, back.outlines.length].sort((a, b) => a - b)
  if (fewer < 2) return null
  const [fit] = bestFits(front, back)
  const placed = fit.order.filter((b) => b >= 0).length
  if (placed === fewer && fewer === more) return null
  // Two of three cards are enough when nothing speaks against it; otherwise most of them have to agree.
  if (fit.misfit > FILL_MISFIT || fit.crossed > 0.2 || !(enough(placed, more) || (placed === 2 && more === 3))) return null
  const { toFront, toBack } = between(front, back, fit)
  const inFront = back.outlines.filter((_, i) => !fit.order.includes(i)).map(({ quad }) => quad.map(toFront))
  const inBack = front.outlines.filter((_, i) => fit.order[i] < 0).map(({ quad }) => quad.map(toBack))
  // Off the edge: that photo cut the card off, and a new one is needed.
  if ([...inFront, ...inBack].some((q) => q.some((p) => p.x < -0.02 || p.y < -0.02 || p.x > 1.02 || p.y > 1.02))) return null
  return { front: inFront.map((q) => upright(q, front)), back: inBack.map((q) => upright(q, back)) }
}

/** Where a spot in one photo is in the other. */
function between(front: MatchPhoto, back: MatchPhoto, fit: { turn: Turn; place: Placement }) {
  const { a, b, x, y } = fit.place
  const size = a * a + b * b
  const toFront = (p: Point): Point => {
    const at = place(fit.place, turnPoint({ x: p.x * back.width, y: p.y * back.height }, fit.turn, back.width, back.height))
    return { x: at.x / front.width, y: at.y / front.height }
  }
  const toBack = (p: Point): Point => {
    const u = { x: p.x * front.width - x, y: p.y * front.height - y }
    const turned = { x: (a * u.x + b * u.y) / size, y: (a * u.y - b * u.x) / size }
    const [w, h] = fit.turn % 2 ? [back.height, back.width] : [back.width, back.height]
    const at = turnPoint(turned, ((4 - fit.turn) % 4) as Turn, w, h)
    return { x: at.x / back.width, y: at.y / back.height }
  }
  return { toFront, toBack }
}

/** A holder this narrow (short side to long side, over both photos) is a slab; magnetic cases start at 0.66. */
const SLAB_PAIR = 0.65
/** A slab outlined wider than this has lost its label. */
const SLAB_WHOLE = 0.665

/** A holder outlined this much shorter than on the other side is missing a part. */
const HOLDER_SHORT = 0.92

function holderRatio({ width, height }: MatchPhoto, { holder }: Outline): number {
  const side = (i: number, j: number) => Math.hypot((holder[i].x - holder[j].x) * width, (holder[i].y - holder[j].y) * height)
  const [w, h] = [(side(0, 1) + side(3, 2)) / 2, (side(0, 3) + side(1, 2)) / 2]
  return Math.min(w, h) / Math.max(w, h)
}

const isSlab = (front: MatchPhoto, f: Outline, back: MatchPhoto, b: Outline) =>
  (holderRatio(front, f) + holderRatio(back, b)) / 2 < SLAB_PAIR

/** Slabs outlined whole, label and all, on both sides; one side's outline helps where the other lost the label, or part of any holder. */
export function wholeSlabs(front: MatchPhoto, back: MatchPhoto): { front: Outline[]; back: Outline[] } | null {
  const match = matchBacks(front, back)
  if (!match || match.misfit > FILL_MISFIT) return null
  const { toFront, toBack } = between(front, back, match)
  const out = { front: [...front.outlines], back: [...back.outlines] }
  let changed = false
  const whole = (own: MatchPhoto, outline: Outline, other: Outline, move: (p: Point) => Point): Outline => {
    const holder = holderRatio(own, outline) < SLAB_WHOLE ? outline.holder : upright(other.holder.map(move), own)
    return { ...outline, quad: holder, holder, keep: areaRound([holder, savedArea(outline)], own.width, own.height) }
  }
  const longSide = ({ width, height }: MatchPhoto, quad: Quad) => {
    const side = (i: number, j: number) => Math.hypot((quad[i].x - quad[j].x) * width, (quad[i].y - quad[j].y) * height)
    return Math.max(side(0, 1), side(0, 3))
  }
  /** Keeps what the other side shows as well, where this outline is clearly shorter: part of the holder was missed. */
  const extend = (own: MatchPhoto, outline: Outline, other: Outline, move: (p: Point) => Point): Outline => {
    const seen = upright(other.holder.map(move), own)
    if (longSide(own, outline.holder) > HOLDER_SHORT * longSide(own, seen)) return outline
    changed = true
    return { ...outline, keep: areaRound([outline.quad, savedArea(outline), seen], own.width, own.height) }
  }
  match.order.forEach((b, i) => {
    const [f, k] = [front.outlines[i], back.outlines[b]]
    if (!isSlab(front, f, back, k)) {
      out.front[i] = extend(front, f, k, toFront)
      out.back[b] = extend(back, k, f, toBack)
      return
    }
    out.front[i] = whole(front, f, k, toFront)
    out.back[b] = whole(back, k, f, toBack)
    changed = true
  })
  return changed ? out : null
}

/**
 * Quarter turns clockwise that put each card the right way up in its saved photo. A phone held flat may show the
 * whole photo sideways. And a back is often printed across: flipped over like a page, its top then points right.
 */
export function uprightTurns(front: MatchPhoto, back: MatchPhoto, order: number[]): { front: Turn[]; back: Turn[] } {
  const quarter = (n: number) => (((n % 4) + 4) % 4) as Turn
  const match = matchBacks(front, back)
  if (!match) return { front: front.outlines.map(() => 0), back: back.outlines.map(() => 0) }
  // Cards are laid upright, so the photo that shows most of them lying down is the one shown sideways.
  const across = lying(front, 0).filter((c) => Math.abs(Math.cos(c.angle)) > 0.7).length
  const frontTurn = match.turn % 2 && across > front.outlines.length / 2 ? quarter(-match.turn) : 0
  const backTurn = quarter(match.turn + frontTurn)
  const turns: Turn[] = back.outlines.map(() => backTurn)
  order.forEach((b, i) => {
    const outline = back.outlines[b]
    if (isSlab(front, front.outlines[i], back, outline)) return
    const run = runOf(back, outline) * (backTurn % 2 ? -1 : 1)
    if (run < -CLEAR_RUN) turns[b] = quarter(backTurn + 3)
  })
  return { front: front.outlines.map(() => frontTurn), back: turns }
}

function runOf({ look }: MatchPhoto, { quad }: Outline): number {
  return look?.lines?.find(({ at }) => containsPoint(quad, at))?.run ?? 0
}

/** The corners from the top left on, clockwise, as every outline has them. */
function upright(quad: Point[], { width, height }: MatchPhoto): Quad {
  const at = quad.map((p) => p.x * width + p.y * height)
  const first = at.indexOf(Math.min(...at))
  const clamp = (v: number) => Math.min(1, Math.max(0, v))
  return [0, 1, 2, 3].map((i) => quad[(first + i) % 4]).map((p) => ({ x: clamp(p.x), y: clamp(p.y) })) as Quad
}

type Lying = Point & { long: number; angle: number }
/** Moves a point of the turned backs photo onto the fronts photo: turn, scale and shift. */
export type Placement = { a: number; b: number; x: number; y: number }

const place = ({ a, b, x, y }: Placement, p: Point): Point => ({ x: a * p.x - b * p.y + x, y: b * p.x + a * p.y + y })

function turnPoint({ x, y }: Point, turn: Turn, width: number, height: number): Point {
  if (turn === 1) return { x: height - y, y: x }
  if (turn === 2) return { x: width - x, y: height - y }
  if (turn === 3) return { x: y, y: width - x }
  return { x, y }
}

/** Where each card lies and which way its long side points, in photo pixels. */
function lying({ outlines, width, height }: MatchPhoto, turn: Turn): Lying[] {
  return outlines.map(({ quad }) => {
    const q = quad.map((p) => turnPoint({ x: p.x * width, y: p.y * height }, turn, width, height))
    const sideA = { x: q[1].x - q[0].x + q[2].x - q[3].x, y: q[1].y - q[0].y + q[2].y - q[3].y }
    const sideB = { x: q[3].x - q[0].x + q[2].x - q[1].x, y: q[3].y - q[0].y + q[2].y - q[1].y }
    const long = Math.hypot(sideA.x, sideA.y) > Math.hypot(sideB.x, sideB.y) ? sideA : sideB
    return {
      x: q.reduce((s, p) => s + p.x, 0) / 4,
      y: q.reduce((s, p) => s + p.y, 0) / 4,
      long: Math.hypot(long.x, long.y) / 2,
      angle: Math.atan2(long.y, long.x),
    }
  })
}

const mean = (values: number[]) => values.reduce((s, v) => s + v, 0) / values.length
const median = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1]

/** A back further than this from a front (in card lengths) isn't lying in its place. */
const IN_PLACE = 0.5

/** Lays the backs photo, turned, over the fronts photo. `order` has -1 for a front with no back in its place. */
function overlay(front: MatchPhoto, back: MatchPhoto, turn: Turn, whole: boolean) {
  const fronts = lying(front, 0)
  const backs = lying(back, turn)
  const size = median(fronts.map((f) => f.long))
  const scale = size / median(backs.map((b) => b.long))
  const shift = (to: Point, from: Point): Placement => ({ a: scale, b: 0, x: to.x - scale * from.x, y: to.y - scale * from.y })
  const orderAt = (at: Placement) => {
    const order = assign(fronts, backs.map((b) => place(at, b)), whole ? Infinity : IN_PLACE * size)
    return whole ? order : order.map((b, i) => (b >= 0 && distance(fronts[i], place(at, backs[b])) < IN_PLACE * size ? b : -1))
  }
  // With a card missing, the middles of the two photos' cards don't meet: try laying each card on each instead.
  const starts = whole ? [shift(middleOf(fronts), middleOf(backs))] : fronts.flatMap((f) => backs.map((b) => shift(f, b)))
  let at = starts[0]
  let order: number[] = []
  let fewest = Infinity
  for (const start of starts) {
    const tried = orderAt(start)
    const off = tried.reduce((s, b, i) => s + (b < 0 ? 1 : distance(fronts[i], place(start, backs[b])) / size), 0)
    if (off < fewest) [at, order, fewest] = [start, tried, off]
  }
  const paired = () => fronts.flatMap((f, i) => (order[i] < 0 ? [] : [{ f, b: backs[order[i]] }]))
  for (let round = 0; round < 5 && paired().length > 1; round++) {
    at = bestPlacement(paired().map((p) => p.f), paired().map((p) => p.b))
    const next = orderAt(at)
    if (next.every((b, i) => b === order[i])) break
    order = next
  }
  const pairs = paired()
  if (pairs.length === 0) return { order, place: at, misfit: 1, crossed: 1 }
  const misfit = Math.sqrt(mean(pairs.map(({ f, b }) => distance(f, place(at, b)) ** 2))) / size
  // A card lying across where its back lies along can't be the same card.
  const tilt = Math.atan2(at.b, at.a)
  const crossed = mean(pairs.map(({ f, b }) => Math.sin(f.angle - b.angle - tilt) ** 2))
  return { order, place: at, misfit, crossed }
}

const middleOf = (points: Point[]): Point => ({ x: mean(points.map((p) => p.x)), y: mean(points.map((p) => p.y)) })
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

/**
 * One back for every front, nearest first, then swapped while that brings them closer. Further apart than `far`
 * is all the same: no card is moved off its place to bring two that don't belong together closer.
 */
function assign(fronts: Point[], backs: Point[], far: number): number[] {
  const pairs = fronts.flatMap((f, i) => backs.map((b, j) => ({ i, j, d: distance(f, b) }))).sort((a, b) => a.d - b.d)
  const order: number[] = Array(fronts.length).fill(-1)
  const used = new Set<number>()
  for (const { i, j } of pairs) {
    if (order[i] !== -1 || used.has(j)) continue
    order[i] = j
    used.add(j)
  }
  const cost = (i: number, j: number) => (j < 0 ? 0 : Math.min(far, distance(fronts[i], backs[j])) ** 2)
  for (let swapped = true, rounds = 0; swapped && rounds < 20; rounds++) {
    swapped = false
    for (let i = 0; i < order.length; i++) {
      for (let k = i + 1; k < order.length; k++) {
        if (cost(i, order[k]) + cost(k, order[i]) < cost(i, order[i]) + cost(k, order[k]) - 1e-6) {
          ;[order[i], order[k]] = [order[k], order[i]]
          swapped = true
        }
      }
    }
  }
  return order
}

/** Least-squares turn, scale and shift taking `from` onto `to`. */
export function bestPlacement(to: Point[], from: Point[]): Placement {
  const ct = middleOf(to)
  const cf = middleOf(from)
  let a = 0
  let b = 0
  let n = 0
  to.forEach((t, i) => {
    const u = { x: from[i].x - cf.x, y: from[i].y - cf.y }
    const v = { x: t.x - ct.x, y: t.y - ct.y }
    a += u.x * v.x + u.y * v.y
    b += u.x * v.y - u.y * v.x
    n += u.x * u.x + u.y * u.y
  })
  if (n === 0) return { a: 1, b: 0, x: ct.x - cf.x, y: ct.y - cf.y }
  a /= n
  b /= n
  return { a, b, x: ct.x - (a * cf.x - b * cf.y), y: ct.y - (b * cf.x + a * cf.y) }
}

/** The table between the cards, with the lighting taken out: what's left is grain, seams, pattern and stains. */
type Table = { width: number; height: number; values: Float32Array; bare: Uint8Array }
const tables = new WeakMap<Outline[], Table>()

function tableOf({ look, outlines }: MatchPhoto): Table {
  const known = tables.get(outlines)
  if (known) return known
  const { width, height, data } = look!.small
  const gray = new Float32Array(width * height)
  for (let i = 0; i < gray.length; i++) gray[i] = (data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]) / 3
  // Cards (and the holder's rim and shadow) out: they'd bleed into the blur, so they count for nothing in it.
  const bare = new Uint8Array(width * height).fill(1)
  for (const { holder } of outlines) {
    const quad = growQuad(holder, 0.09)
    const xs = quad.map((p) => p.x * width)
    const ys = quad.map((p) => p.y * height)
    for (let y = Math.max(0, Math.floor(Math.min(...ys))); y < Math.min(height, Math.max(...ys)); y++) {
      for (let x = Math.max(0, Math.floor(Math.min(...xs))); x < Math.min(width, Math.max(...xs)); x++) {
        if (containsPoint(quad, { x: (x + 0.5) / width, y: (y + 0.5) / height })) bare[y * width + x] = 0
      }
    }
  }
  const long = Math.max(width, height)
  const fine = blurBare(gray, bare, width, height, Math.max(1, Math.round(long * 0.007)))
  const broad = blurBare(gray, bare, width, height, Math.round(long * 0.06))
  const table = { width, height, bare, values: fine.map((v, i) => v - broad[i]) }
  tables.set(outlines, table)
  return table
}

/** Box blur over the marked pixels only. */
function blurBare(values: Float32Array, marked: Uint8Array, width: number, height: number, radius: number): Float32Array {
  const sums = new Float64Array((width + 1) * (height + 1))
  const counts = new Float64Array((width + 1) * (height + 1))
  for (let y = 0; y < height; y++) {
    let row = 0
    let n = 0
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      if (marked[i]) {
        row += values[i]
        n++
      }
      const o = (y + 1) * (width + 1) + x + 1
      sums[o] = sums[o - width - 1] + row
      counts[o] = counts[o - width - 1] + n
    }
  }
  const out = new Float32Array(width * height)
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - radius) * (width + 1)
    const y1 = Math.min(height, y + radius + 1) * (width + 1)
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - radius)
      const x1 = Math.min(width, x + radius + 1)
      const n = counts[y1 + x1] - counts[y0 + x1] - counts[y1 + x0] + counts[y0 + x0]
      if (n) out[y * width + x] = (sums[y1 + x1] - sums[y0 + x1] - sums[y1 + x0] + sums[y0 + x0]) / n
    }
  }
  return out
}

/** Bumped cards and a tilted phone put the overlay a little off: tried this many steps each way. */
const NUDGES = [-4, -3, -2, -1, 0, 1, 2, 3, 4]
const MIN_SAMPLES = 300

/** How alike the table looks in both photos once the backs photo is laid over the fronts photo: 1 is the same, 0 unrelated. */
export function tableFit(front: MatchPhoto, back: MatchPhoto, turn: Turn, at: Placement): number {
  const f = tableOf(front)
  const b = tableOf(back)
  const toFront = f.width / front.width
  const fromBack = back.width / b.width
  const spots: { x: number; y: number; value: number }[] = []
  for (let y = 0; y < b.height; y += 2) {
    for (let x = 0; x < b.width; x += 2) {
      if (!b.bare[y * b.width + x]) continue
      const turned = turnPoint({ x: (x + 0.5) * fromBack, y: (y + 0.5) * fromBack }, turn, back.width, back.height)
      const p = place(at, turned)
      spots.push({ x: p.x * toFront, y: p.y * toFront, value: b.values[y * b.width + x] })
    }
  }
  const step = Math.max(f.width, f.height) * 0.005
  let best = 0
  for (const dy of NUDGES) {
    for (const dx of NUDGES) {
      let n = 0, sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0
      for (const s of spots) {
        const x = Math.floor(s.x + dx * step)
        const y = Math.floor(s.y + dy * step)
        if (x < 0 || y < 0 || x >= f.width || y >= f.height || !f.bare[y * f.width + x]) continue
        const v = f.values[y * f.width + x]
        n++
        sa += v
        sb += s.value
        saa += v * v
        sbb += s.value * s.value
        sab += v * s.value
      }
      if (n < MIN_SAMPLES) continue
      const spread = Math.sqrt((saa - (sa * sa) / n) * (sbb - (sb * sb) / n))
      if (spread > 0) best = Math.max(best, (sab - (sa * sb) / n) / spread)
    }
  }
  return best
}

/** Which way the print runs on every card, with the card's middle to find it by. */
export function printLines(pixels: Pixels, outlines: Outline[]): { at: Point; run: number }[] {
  return outlines.map(({ quad }) => ({ at: middleOf(quad), run: printRun(cutCard(pixels, quad)) }))
}

/**
 * How much the cards in a photo look like print: backs are mostly small text and tables on plain stock, fronts
 * mostly a picture. The fine detail of a card against its broad light and dark areas, for the middle card.
 */
export function printLevel(pixels: Pixels, outlines: Outline[]): number | null {
  if (outlines.length === 0) return null
  return median(outlines.map(({ quad }) => cardPrint(cutCard(pixels, quad))))
}

function cardPrint({ width, height, data }: Pixels): number {
  const all = new Uint8Array(width * height).fill(1)
  const gray = new Float32Array(width * height)
  for (let i = 0; i < gray.length; i++) gray[i] = (data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]) / 3
  const near = blurBare(gray, all, width, height, 2)
  const broad = blurBare(gray, all, width, height, 8)
  let fine = 0
  for (let i = 0; i < gray.length; i++) fine += Math.abs(gray[i] - near[i])
  const middle = mean([...broad])
  const areas = Math.sqrt(mean([...broad].map((v) => (v - middle) ** 2)))
  return fine / gray.length / Math.max(areas, 2)
}

/**
 * Which of two photos of the same cards shows the backs: above 0 the second, below 0 the first. At 1 or more
 * (either way) it's clear; one card says less than a tableful.
 */
export function backsAreSecond(first: MatchPhoto, second: MatchPhoto): number {
  const a = first.look?.print
  const b = second.look?.print
  if (!a || !b) return 0
  const cards = Math.min(first.outlines.length, second.outlines.length)
  return (Math.log(b / a) / 0.22) * Math.min(1, cards / 4)
}

/** The tiny copy and print level of a photo just opened. */
export function photoLook(pixels: Pixels, outlines: Outline[]): PhotoLook {
  return { small: downscale(pixels, LOOK_MAX), print: printLevel(pixels, outlines), lines: printLines(pixels, outlines) }
}
