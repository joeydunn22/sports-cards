import { findAtInBackground } from '../../lib/backgroundTouchUp'
import { orderOutlines, quadBox, type Outline } from '../../lib/cardFinder'
import type { Point, Quad } from '../../lib/photoEdit'
import { imagePixels, loadImage, releaseImage } from '../../lib/photos'
import type { BulkPhoto } from './bulkPhotos'
import { missedCards } from './photoMatch'

/** Enough detail to find the card's edges round a known spot. */
const FILL_MAX_EDGE = 1000

/** Outlines cards the finder missed in one photo of a pair, from where they lie in the other. */
export async function fillInMissed(
  photos: BulkPhoto[],
  pairs: { front: BulkPhoto; back: BulkPhoto | null }[],
): Promise<BulkPhoto[]> {
  const filled = new Map<string, BulkPhoto>()
  for (const { front, back } of pairs) {
    const missed = back && missedCards(front, back)
    if (!missed) continue
    if (missed.front.length) filled.set(front.id, await outline(front, missed.front))
    if (missed.back.length) filled.set(back.id, await outline(back, missed.back))
  }
  return photos.map((p) => filled.get(p.id) ?? p)
}

async function outline(photo: BulkPhoto, quads: Quad[]): Promise<BulkPhoto> {
  const outlines = [...photo.outlines]
  const img = await loadImage(await (await fetch(photo.url)).blob())
  const pixels = imagePixels(img, FILL_MAX_EDGE)
  releaseImage(img)
  for (const quad of quads) {
    const found = await findAtInBackground(pixels, middle(quad), outlines.map((o) => o.quad))
    outlines.push(fits(found, quad) ? found : { quad, holder: quad })
  }
  return { ...photo, outlines: orderOutlines(outlines), filledIn: quads.length }
}

const middle = (quad: Quad): Point => ({
  x: quad.reduce((s, p) => s + p.x, 0) / 4,
  y: quad.reduce((s, p) => s + p.y, 0) / 4,
})

/** The edges found belong to the card expected there: about its place and size. */
function fits({ quad }: Outline, expected: Quad): boolean {
  const [a, b] = [quadBox(quad), quadBox(expected)]
  const [p, q] = [middle(quad), middle(expected)]
  const near = Math.abs(p.x - q.x) < 0.1 * b.w && Math.abs(p.y - q.y) < 0.1 * b.h
  return near && Math.abs(a.w / b.w - 1) < 0.15 && Math.abs(a.h / b.h - 1) < 0.15
}
