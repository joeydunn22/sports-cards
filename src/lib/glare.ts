import { dilate, type Pixels } from './cardDetect'
import { downscale } from './photoEdit'

/**
 * How much of a finished card photo is lost under glare: spots so bright that nothing of the card is left in
 * them. Only measured, never painted over. White borders, print and jerseys are told apart by their edge: glare
 * fades out softly, a printed white stops at once. Pure, on raw RGBA pixels.
 */

/** Measured on a copy this size: enough to see a spot worth retaking a photo for. */
const MEASURE_MAX = 700
/** Blown out: every channel near white, and no tint to speak of. */
const CLIPPED_LEVEL = 243
const CLIPPED_TINT = 14
/** Smallest spot that counts, as a share of the photo. */
const MIN_SPOT = 0.0006
/** The ring just outside a spot: glare is still bright there, on most of the way round. */
const RING = 3
const SOFT_LEVEL = 175
const MIN_SOFT = 0.75
/** A photo with at least this share under glare is worth taking again. */
const NEEDS_RETAKE = 0.003

export function hasGlare(pixels: Pixels): boolean {
  return glareShare(pixels) >= NEEDS_RETAKE
}

/** Share of the photo (0..1) that glare has turned pure white. */
export function glareShare(photo: Pixels): number {
  const pixels = downscale(photo, MEASURE_MAX)
  const { width, height, data } = pixels
  const total = width * height
  const clipped = new Uint8Array(total)
  for (let i = 0, p = 0; i < total; i++, p += 4) {
    const lo = Math.min(data[p], data[p + 1], data[p + 2])
    const hi = Math.max(data[p], data[p + 1], data[p + 2])
    if (lo >= CLIPPED_LEVEL && hi - lo <= CLIPPED_TINT) clipped[i] = 1
  }
  let lost = 0
  for (const spot of spots(clipped, width, height)) {
    if (spot.length >= MIN_SPOT * total && softEdge(pixels, spot) >= MIN_SOFT) lost += spot.length
  }
  return lost / total
}

/** Joined-up areas of a mask, as lists of pixels. */
function spots(mask: Uint8Array, width: number, height: number): number[][] {
  const seen = new Uint8Array(mask.length)
  const out: number[][] = []
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue
    const spot = [start]
    seen[start] = 1
    for (let k = 0; k < spot.length; k++) {
      const i = spot[k]
      const x = i % width
      const y = (i - x) / width
      for (const n of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, y > 0 ? i - width : -1, y < height - 1 ? i + width : -1]) {
        if (n < 0 || !mask[n] || seen[n]) continue
        seen[n] = 1
        spot.push(n)
      }
    }
    out.push(spot)
  }
  return out
}

/** Share of the ring just outside a spot that is still bright. */
function softEdge({ width, height, data }: Pixels, spot: number[]): number {
  let [x0, y0, x1, y1] = [width, height, 0, 0]
  for (const i of spot) {
    x0 = Math.min(x0, i % width)
    x1 = Math.max(x1, i % width)
    y0 = Math.min(y0, Math.floor(i / width))
    y1 = Math.max(y1, Math.floor(i / width))
  }
  const [left, top] = [Math.max(0, x0 - RING), Math.max(0, y0 - RING)]
  const w = Math.min(width - 1, x1 + RING) - left + 1
  const h = Math.min(height - 1, y1 + RING) - top + 1
  const local = new Uint8Array(w * h)
  for (const i of spot) local[(Math.floor(i / width) - top) * w + ((i % width) - left)] = 1
  const near = dilate(local, w, h, RING - 1)
  const far = dilate(local, w, h, RING)
  let soft = 0
  let n = 0
  for (let j = 0; j < local.length; j++) {
    if (!far[j] || near[j]) continue
    const p = ((top + Math.floor(j / w)) * width + left + (j % w)) * 4
    n++
    if (Math.min(data[p], data[p + 1], data[p + 2]) >= SOFT_LEVEL) soft++
  }
  return n ? soft / n : 0
}
