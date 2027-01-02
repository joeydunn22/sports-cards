import type { Pixels } from './cardDetect'
import { oneCardShape } from './cardFinder'
import { applyHomography, homography, outputSize, warpPerspective, type Point, type Quad } from './photoEdit'

/**
 * A saved photo of one card turned so the card stands straight, with as much of what was round it as the turned
 * photo still has. Pure, tested.
 */

/** No side more than this far off, in degrees: it already looks straight. */
const STRAIGHT = 1
/** A card cut out along its outline is only squared up when it visibly leans: each time costs a little of the edge. */
export const LEANS = 2.5

const toPixels = (quad: Quad, width: number, height: number) => quad.map((p) => ({ x: p.x * width, y: p.y * height }))

/** How far the crookedest side of a card is off straight, in degrees. */
export function crookedness(card: Quad, width: number, height: number): number {
  const [tl, tr, br, bl] = toPixels(card, width, height)
  const off = (along: number, across: number) => Math.abs(Math.atan2(across, along) * 180) / Math.PI
  return Math.max(
    off(tr.x - tl.x, tr.y - tl.y),
    off(br.x - bl.x, br.y - bl.y),
    off(bl.y - tl.y, bl.x - tl.x),
    off(br.y - tr.y, br.x - tr.x),
  )
}

/** The part of the photo to flatten so `card` comes out upright: as large as fits in the photo. */
export function squareArea(card: Quad, width: number, height: number): Quad {
  const px = toPixels(card, width, height)
  const [tl, tr, br, bl] = px
  const middle = { x: (tl.x + tr.x + br.x + bl.x) / 4, y: (tl.y + tr.y + br.y + bl.y) / 4 }
  const length = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
  const w = (length(tl, tr) + length(bl, br)) / 4
  const h = (length(tl, bl) + length(tr, br)) / 4
  // Left, top, right and bottom of the straight card, then of the whole straight photo.
  const inner = [middle.x - w, middle.y - h, middle.x + w, middle.y + h]
  const outer = [0, 0, width, height]
  const corners = ([l, t, r, b]: number[]): Point[] => [{ x: l, y: t }, { x: r, y: t }, { x: r, y: b }, { x: l, y: b }]
  const toPhoto = homography(corners(inner), px)
  const inPhoto = (box: number[]) => corners(box).map((p) => applyHomography(toPhoto, p))
  const fits = (box: number[]) => inPhoto(box).every(({ x, y }) => x >= 0 && y >= 0 && x <= width && y <= height)
  /** Sides moved from where they are towards the photo's edge, as far as fits. */
  const grow = (box: number[], sides: number[]): number[] => {
    const at = (t: number) => box.map((v, i) => (sides.includes(i) ? v + (outer[i] - v) * t : v))
    if (fits(at(1))) return at(1)
    let [lo, hi] = [0, 1]
    for (let i = 0; i < 12; i++) {
      const t = (lo + hi) / 2
      if (fits(at(t))) lo = t
      else hi = t
    }
    return at(lo)
  }
  let box = grow(inner, [0, 1, 2, 3])
  for (const side of [0, 1, 2, 3]) box = grow(box, [side])
  return inPhoto(box).map((p) => ({ x: p.x / width, y: p.y / height })) as Quad
}

/** The photo with its card standing straight, or null when it does already or its sides aren't clear. */
export function squareUp(photo: Pixels, maxEdge: number, from = STRAIGHT): Pixels | null {
  const card = oneCardShape(photo)
  if (!card || crookedness(card, photo.width, photo.height) < from) return null
  const area = squareArea(card, photo.width, photo.height)
  const size = outputSize(area, photo.width, photo.height, maxEdge)
  return warpPerspective(photo, area, size.width, size.height)
}
