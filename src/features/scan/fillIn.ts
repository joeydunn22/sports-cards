import { findAtInBackground } from '../../lib/backgroundTouchUp'
import { areaRound, orderOutlines, quadBox, type Outline } from '../../lib/cardFinder'
import type { Point, Quad } from '../../lib/photoEdit'
import { imagePixels, loadImage, releaseImage } from '../../lib/photos'
import type { BulkPhoto } from './bulkPhotos'
import { missedCards, printLines, wholeSlabs } from './photoMatch'

/** Enough detail to find the card's edges round a known spot. */
const FILL_MAX_EDGE = 1200
/** Room round a card outlined from the other photo: its holder is a guess. */
const UNSEEN_MARGIN = 0.08

/**
 * Checks the outlines of paired photos against each other: cards the finder missed in one are outlined from where
 * they lie in the other, and slabs are outlined whole.
 */
export async function checkOutlines(
  photos: BulkPhoto[],
  pairs: { front: BulkPhoto; back: BulkPhoto | null }[],
): Promise<BulkPhoto[]> {
  const filled = new Map<string, BulkPhoto>()
  for (const { front, back } of pairs) {
    const missed = back && missedCards(front, back)
    let [f, b] = [front, back]
    if (missed?.front.length) f = await outline(front, missed.front)
    if (back && missed?.back.length) b = await outline(back, missed.back)
    const slabs = b && wholeSlabs(f, b)
    if (slabs) [f, b] = [{ ...f, outlines: slabs.front }, { ...b!, outlines: slabs.back }]
    filled.set(f.id, f)
    if (b) filled.set(b.id, b)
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
    const at = fits(found, quad) ? found.quad : quad
    outlines.push({ quad: at, holder: at, keep: areaRound([at], pixels.width, pixels.height, UNSEEN_MARGIN) })
  }
  const lines = [...(photo.look.lines ?? []), ...printLines(pixels, outlines.slice(-quads.length))]
  return { ...photo, outlines: orderOutlines(outlines), look: { ...photo.look, lines }, filledIn: quads.length }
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
