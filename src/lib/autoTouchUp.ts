import type { Box, Pixels } from './cardDetect'
import { EDGE_MAX, findCardEdges } from './cardEdges'
import { findCardOutlines, quadBox, savedArea } from './cardFinder'
import { hasGlare } from './glare'
import { applyHomography, downscale, FULL_FRAME, growQuad, homography, outputSize, warpPerspective, type Quad } from './photoEdit'
import { autoLight, cutOut } from './photoLight'

/**
 * The automatic touch-up: cut to the card and its holder, then fix the lighting. It never paints anything in: glare that has
 * wiped out part of the card is only reported (glare.ts). New photos get it at capture, cut to the outline that
 * was checked there; older photos go through the before/after review on the touch-up page.
 */

/** A trim leaves this much (share of the card's size, each side) around the found edges, so it never clips them. */
const SAFETY_MARGIN = 0.01
/** The same for an outline that was checked on the screen: cut nearly as it was shown. */
const CHECKED_MARGIN = 0.008
/** Corners closer than this to the photo's corners mean it is already straight and tight. */
const STRAIGHT_ENOUGH = 0.02
/** A saved photo of one card: its outline covers at least this share. */
const MIN_CARD_SHARE = 0.4

export type TouchUpChange = 'straightened' | 'lighting' | 'turned'

export const CHANGE_LABELS: Record<TouchUpChange, string> = {
  straightened: 'Trimmed & straightened',
  lighting: 'Lighting fixed',
  turned: 'Turned the right way up',
}

export type TouchUpOptions = {
  /** The corners to cut to, already checked; otherwise they're looked for. */
  outline?: Quad
  /** Where the card itself is, when there's a holder or table round it. */
  card?: Quad
  /** The photo was cut to the card or its holder before, so it isn't cut again. */
  flat?: boolean
  maxEdge: number
}
/** `changes` is empty when nothing applied. `glare`: part of the card is lost under glare. */
export type TouchUpResult = { pixels: Pixels; changes: TouchUpChange[]; glare: boolean }

export function autoTouchUp(pixels: Pixels, { outline, card, flat = false, maxEdge }: TouchUpOptions): TouchUpResult {
  const changes: TouchUpChange[] = []
  let out = pixels
  const quad = outline ? growQuad(outline, CHECKED_MARGIN) : flat ? null : savedOutline(pixels)
  if (quad && (outline || needsStraighten(quad))) {
    out = flatten(out, quad, maxEdge)
    changes.push('straightened')
  }
  // Glare and light are measured on the card itself: its holder shines, and the table has its own colour.
  const at = card && boxIn(card, outline && quad ? quad : FULL_FRAME)
  const glare = hasGlare(at ? cutOut(out, at) : out) // before the lighting, which brightens
  const lit = autoLight(out, at)
  if (lit) {
    out = lit
    changes.push('lighting')
  }
  return { pixels: out, changes, glare }
}

/** The upright box round a quad once the photo is cut to `outline`, inside the photo. */
function boxIn(quad: Quad, outline: Quad): Box {
  const toCut = homography(outline, FULL_FRAME)
  const { x, y, w, h } = quadBox(quad.map((p) => applyHomography(toCut, p)))
  const [x0, y0] = [Math.max(0, x), Math.max(0, y)]
  return { x: x0, y: y0, w: Math.min(1, x + w) - x0, h: Math.min(1, y + h) - y0 }
}

function flatten(pixels: Pixels, quad: Quad, maxEdge: number): Pixels {
  const size = outputSize(quad, pixels.width, pixels.height, maxEdge)
  return warpPerspective(pixels, quad, size.width, size.height)
}

/** Does straightening to this quad change anything worth keeping? */
export function needsStraighten(quad: Quad): boolean {
  return quad.some((p, i) => Math.hypot(p.x - FULL_FRAME[i].x, p.y - FULL_FRAME[i].y) >= STRAIGHT_ENOUGH)
}

/** The card, with its holder, in a saved photo that still has background round it; null when it isn't sure. */
export function savedOutline(pixels: Pixels): Quad | null {
  const edges = findCardEdges(downscale(pixels, EDGE_MAX))
  if (edges) return growQuad(edges.quad, SAFETY_MARGIN)
  const found = findCardOutlines(pixels)
  if (found.length !== 1 || areaOf(found[0].holder) < MIN_CARD_SHARE) return null
  return savedArea(found[0])
}

const areaOf = (quad: Quad) =>
  Math.abs(quad.reduce((sum, a, i) => sum + a.x * quad[(i + 1) % 4].y - quad[(i + 1) % 4].x * a.y, 0)) / 2
