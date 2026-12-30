import { findInBackground, touchUpInBackground } from './backgroundTouchUp'
import { padBox, type Box, type Pixels } from './cardDetect'
import { FIND_MAX, quadBox, type Outline } from './cardFinder'
import type { Quad } from './photoEdit'

/**
 * Photo handling in the browser: decoding camera photos, finding cards in them, and cutting each card
 * out at full resolution. Storage layout: `{user_id}/{photo_id}-{front|back}.{webp|jpg}` in the
 * private `card-photos` bucket, with a `-thumb` copy next to each photo. A `-flat` before the extension
 * marks a photo already straightened to the card, so the automatic touch-up doesn't straighten it again;
 * `-auto` after it marks a photo that had the whole automatic touch-up when it was taken, so a card saved
 * with such photos skips the touch-up page. `-glare` after those marks a photo with part of the card lost under
 * glare, for the "Needs better photo" filter.
 */

export const PHOTO_BUCKET = 'card-photos'

/** Long edge of the stored photo: sharp enough for the AI to read fine print on one card. */
export const PHOTO_MAX_EDGE = 1600
/**
 * Long edge of the unedited copy the AI reads: about the most it takes in for a card's shape before scaling
 * the image down itself.
 */
const RAW_MAX_EDGE = 2240
/** Margin around the AI's copy: a card found slightly off still has its edges, with little of its neighbors. */
const RAW_MARGIN = 0.05
const THUMB_MAX_EDGE = 320
/** The cut a card is straightened from: a little round its corners, with pixels to spare for a tilted card. */
const STRAIGHTEN_MARGIN = 0.02
const STRAIGHTEN_MAX_EDGE = 2000

export type Side = 'front' | 'back'

export type PhotoMarks = { flat?: boolean; auto?: boolean; glare?: boolean }

export function photoPath(userId: string, photoId: string, side: Side, ext: 'webp' | 'jpg', marks: PhotoMarks = {}): string {
  const { flat, auto, glare } = marks
  return `${userId}/${photoId}-${side}${flat ? '-flat' : ''}${auto ? '-auto' : ''}${glare ? '-glare' : ''}.${ext}`
}

/** The unedited copy the AI reads, kept while the card is in the inbox. */
export function rawPhotoPath(userId: string, photoId: string, side: Side, ext: 'webp' | 'jpg'): string {
  return `${userId}/${photoId}-${side}-raw.${ext}`
}

/** Was this photo saved already straightened to the card? */
export function isFlatPhoto(path: string): boolean {
  return /-flat(-auto)?(-glare)?\.\w+$/.test(path)
}

/** Did this photo have the automatic touch-up (trim, lighting) when it was taken? */
export function isAutoPhoto(path: string): boolean {
  return /-auto(-glare)?\.\w+$/.test(path)
}

/** Is part of the card lost under glare in this photo? */
export function isGlarePhoto(path: string): boolean {
  return /-glare\.\w+$/.test(path)
}

/**
 * When backs started being saved the right way up. Photos from before come round on the touch-up page to be turned.
 * Not much later than the release, or cards checked since would come up again.
 */
export const UPRIGHT_SINCE = Date.parse('2026-12-30T19:27:00Z')

/** A card's photos have all been touched up already: it can skip the touch-up page. */
export function photosDone(front: string | null, back: string | null): boolean {
  return Boolean(front || back) && [front, back].every((p) => !p || isAutoPhoto(p))
}

/** `abc/123-front.webp` → `abc/123-front-thumb.webp` */
export function thumbPath(path: string): string {
  const dot = path.lastIndexOf('.')
  return dot === -1 ? `${path}-thumb` : `${path.slice(0, dot)}-thumb${path.slice(dot)}`
}

/** Decodes a photo with its camera rotation applied (browsers honor EXIF orientation for <img>). */
export async function loadImage(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return img
  } finally {
    // The decoded bitmap stays usable after the URL is released.
    URL.revokeObjectURL(url)
  }
}

/**
 * Lets go of a decoded photo (about 50 MB for a phone's) right away. iOS ends an app that holds too many, and
 * frees them late by itself.
 */
export function releaseImage(img: HTMLImageElement) {
  img.removeAttribute('src')
}

/** The same for a canvas that's done with. */
function releaseCanvas(c: HTMLCanvasElement) {
  c.width = 0
  c.height = 0
}

function canvas(width: number, height: number) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(width))
  c.height = Math.max(1, Math.round(height))
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('Canvas is not available in this browser.')
  return { canvas: c, ctx }
}

/** Finds the cards in a photo, in reading order. */
export function findCards(img: HTMLImageElement): Promise<Outline[]> {
  return findInBackground(imagePixels(img, FIND_MAX))
}

export type EncodedImage = { blob: Blob; ext: 'webp' | 'jpg' }

async function encode(c: HTMLCanvasElement, quality: number): Promise<EncodedImage> {
  const toBlob = (type: string) =>
    new Promise<Blob | null>((resolve) => c.toBlob(resolve, type, quality))
  // Older iOS Safari can't encode WebP and silently returns PNG; fall back to JPEG then.
  const webp = await toBlob('image/webp')
  if (webp?.type === 'image/webp') return { blob: webp, ext: 'webp' }
  const jpeg = await toBlob('image/jpeg')
  if (!jpeg) throw new Error('Could not encode the photo.')
  return { blob: jpeg, ext: 'jpg' }
}

/** A photo ready to store, with the marks its file name gets. */
export type CardCrop = PhotoMarks & { photo: EncodedImage; thumb: EncodedImage }

/**
 * Cuts one card out of the full-resolution photo along its outline, flattened upright so no background is left,
 * and fixes the lighting. Makes the stored photo plus a thumbnail. `turn`: quarter turns clockwise to put it upright.
 */
export async function cropCard(img: HTMLImageElement, { quad }: Pick<Outline, 'quad'>, turn = 0): Promise<CardCrop> {
  const box = padBox(quadBox(quad), STRAIGHTEN_MARGIN)
  // Starting from another corner turns the flattened card.
  const corners = quad.map((_, i) => quad[(i - turn + 4) % 4])
  const outline = corners.map((p) => ({ x: (p.x - box.x) / box.w, y: (p.y - box.y) / box.h })) as Quad
  const card = cut(img, box, STRAIGHTEN_MAX_EDGE)
  const cardPixels = canvasPixels(card)
  releaseCanvas(card)
  const { pixels, glare } = await touchUpInBackground(cardPixels, {
    outline,
    maxEdge: PHOTO_MAX_EDGE,
  })
  const flat = drawPixels(pixels)
  const crop = await finishPhoto(flat, { flat: true, auto: true, glare })
  releaseCanvas(flat)
  return crop
}

/** One card straight from the photo for the AI, with all of its holder (a slab's label): no straightening or color changes, only turned upright. */
export async function cropRaw(img: HTMLImageElement, { quad, holder }: Outline, turn = 0): Promise<EncodedImage> {
  const card = turned(cut(img, padBox(quadBox([...quad, ...holder]), RAW_MARGIN), RAW_MAX_EDGE), turn)
  const raw = await encode(card, 0.9)
  releaseCanvas(card)
  return raw
}

/** The canvas a number of quarter turns clockwise. */
function turned(c: HTMLCanvasElement, turn: number): HTMLCanvasElement {
  if (turn % 4 === 0) return c
  const out = turn % 2 ? canvas(c.height, c.width) : canvas(c.width, c.height)
  out.ctx.translate(out.canvas.width / 2, out.canvas.height / 2)
  out.ctx.rotate((turn * Math.PI) / 2)
  out.ctx.drawImage(c, -c.width / 2, -c.height / 2)
  releaseCanvas(c)
  return out.canvas
}

/** A smaller copy of a whole photo, so a screen with dozens of them doesn't hold them all at full size. */
export async function shrinkPhoto(img: HTMLImageElement, maxEdge: number): Promise<Blob> {
  const small = cut(img, { x: 0, y: 0, w: 1, h: 1 }, maxEdge)
  const { blob } = await encode(small, 0.8)
  releaseCanvas(small)
  return blob
}

/** The part of the photo inside a box, at most `maxEdge` on the long side. */
function cut(img: HTMLImageElement, b: Box, maxEdge = PHOTO_MAX_EDGE): HTMLCanvasElement {
  const sx = b.x * img.naturalWidth
  const sy = b.y * img.naturalHeight
  const sw = b.w * img.naturalWidth
  const sh = b.h * img.naturalHeight
  const scale = Math.min(1, maxEdge / Math.max(sw, sh))
  const full = canvas(sw * scale, sh * scale)
  full.ctx.drawImage(img, sx, sy, sw, sh, 0, 0, full.canvas.width, full.canvas.height)
  return full.canvas
}

/** Encodes a card photo (already at most PHOTO_MAX_EDGE) plus its thumbnail. */
export async function finishPhoto(full: HTMLCanvasElement, marks: PhotoMarks): Promise<CardCrop> {
  const photo = await encode(full, 0.88)
  const thumbScale = Math.min(1, THUMB_MAX_EDGE / Math.max(full.width, full.height))
  const small = canvas(full.width * thumbScale, full.height * thumbScale)
  small.ctx.drawImage(full, 0, 0, small.canvas.width, small.canvas.height)
  const thumb = await encode(small.canvas, 0.8)
  releaseCanvas(small.canvas)
  return { photo, thumb, ...marks }
}

function canvasPixels(c: HTMLCanvasElement): Pixels {
  const { data, width, height } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height)
  return { data, width, height }
}

/** Raw pixels of an image, scaled down to at most `maxEdge` on the long side. */
export function imagePixels(img: HTMLImageElement | HTMLCanvasElement, maxEdge = PHOTO_MAX_EDGE): Pixels {
  const w = img instanceof HTMLImageElement ? img.naturalWidth : img.width
  const h = img instanceof HTMLImageElement ? img.naturalHeight : img.height
  const scale = Math.min(1, maxEdge / Math.max(w, h))
  const { ctx, canvas: c } = canvas(w * scale, h * scale)
  ctx.drawImage(img, 0, 0, c.width, c.height)
  const { data, width, height } = ctx.getImageData(0, 0, c.width, c.height)
  releaseCanvas(c)
  return { data, width, height }
}

/** Draws raw pixels onto a canvas (a new one unless `target` is given). */
export function drawPixels(pixels: Pixels, target?: HTMLCanvasElement): HTMLCanvasElement {
  const c = target ?? document.createElement('canvas')
  c.width = pixels.width
  c.height = pixels.height
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('Canvas is not available in this browser.')
  const image = ctx.createImageData(pixels.width, pixels.height)
  image.data.set(pixels.data)
  ctx.putImageData(image, 0, 0)
  return c
}
