import { toGray, type Box, type Pixels } from './cardDetect'
import { glareShare } from './glare'
import { cutOut } from './photoLight'

/**
 * Is a card's photo too poor to read: out of focus, shaken, or washed out by glare? Measured on the card as it's
 * cut for the AI, to ask for a retake while the cards are still on the table. Pure, on raw RGBA pixels.
 */

/** What's wrong with a card's photo. */
export type Flaw = 'blurry' | 'glare'

/** Long side of the copy it's measured on: small print is still readable at this size when the photo is sharp. */
export const FLAW_MAX_EDGE = 1000
/** The part of the card's box looked at: clear of the table, also when the card lies a little crooked. */
const MIDDLE: Box = { x: 0.08, y: 0.08, w: 0.84, h: 0.84 }

/** An edge is looked for within this many pixels, and has to be this strong: camera noise isn't. */
const WINDOW = 15
const MIN_CONTRAST = 30
/** Edges needed to go by: a plain card says nothing either way. */
const MIN_EDGES = 60
/** Judged by its steepest edges, since a player in front of a soft crowd is a sharp photo. */
const STEEPEST = 0.1
/** An edge that takes more than this share of its height in one pixel is sharp enough to read by. Clear cases only. */
const BLURRY_BELOW = 0.23
/** Glare over this share of the card is worth another shot; less only marks the saved photo. */
const GLARED = 0.01

/**
 * How steep the sharpest edges in a photo are: the share of an edge's height climbed in one pixel, or null when
 * there are too few edges to tell. Measured across and down, since a shaken photo is blurred one way only; the worse
 * of the two counts.
 */
export function edgeSteepness(pixels: Pixels): number | null {
  const { width, height } = pixels
  const gray = toGray(pixels)
  const both = [steepest(gray, 1, width, width, height), steepest(gray, width, 1, height, width)].filter((s) => s !== null)
  return both.length ? Math.min(...both) : null
}

/** Along lines of `n` pixels `step` apart; `m` lines, `across` apart. */
function steepest(gray: Uint8Array, step: number, across: number, n: number, m: number): number | null {
  const found: number[] = []
  const line = new Float32Array(n)
  for (let l = 1; l + 1 < m; l += 3) {
    // Three lines averaged: an edge stays as it is, noise shrinks.
    for (let i = 0; i < n; i++) {
      const at = l * across + i * step
      line[i] = (gray[at - across] + gray[at] + gray[at + across]) / 3
    }
    for (let from = 1; from + WINDOW < n; from += 5) {
      let [lo, hi, climb] = [255, 0, 0]
      for (let i = from; i < from + WINDOW; i++) {
        lo = Math.min(lo, line[i])
        hi = Math.max(hi, line[i])
        climb = Math.max(climb, Math.abs(line[i + 1] - line[i - 1]) / 2)
      }
      if (hi - lo >= MIN_CONTRAST) found.push(climb / (hi - lo))
    }
  }
  if (found.length < MIN_EDGES) return null
  return found.sort((a, b) => b - a)[Math.floor(found.length * STEEPEST)]
}

/** What's wrong with the photo of a card, cut to the box round it; null when it's fine. Blur first: it hides more. */
export function findFlaw(pixels: Pixels): Flaw | null {
  const middle = cutOut(pixels, MIDDLE)
  const steepness = edgeSteepness(middle)
  if (steepness !== null && steepness < BLURRY_BELOW) return 'blurry'
  return glareShare(middle) >= GLARED ? 'glare' : null
}
