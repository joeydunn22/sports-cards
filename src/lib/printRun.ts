import type { Pixels } from './cardDetect'
import { FULL_FRAME, growQuad, outputSize, warpPerspective, type Quad } from './photoEdit'

/** Which way the print on a card runs, to save it the right way up. Pure, so it's tested without a photo. */

const CARD_EDGE = 160
/** Averaged over this share of the card, letters blend into a line of print. */
const LINE_LENGTH = 0.12

/**
 * Which way the print on a card runs as the photo shows it: above 0 across, below 0 up and down. Averaged along
 * the lines, print leaves sharp stripes; averaged across them it blurs.
 */
export function printRun({ width, height, data }: Pixels): number {
  const gray = new Float32Array(width * height)
  for (let i = 0; i < gray.length; i++) gray[i] = (data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]) / 3
  const length = Math.round(Math.max(width, height) * LINE_LENGTH)
  const stripes = (along: number, across: number, n: number, m: number) => {
    let sum = 0
    let count = 0
    for (let line = 1; line + 1 < m; line++) {
      for (let from = 0; from + length < n; from += 4) {
        let step = 0
        for (let i = from; i < from + length; i++) {
          const at = i * along + line * across
          step += 2 * gray[at] - gray[at - across] - gray[at + across]
        }
        sum += Math.abs(step)
        count++
      }
    }
    return sum / Math.max(1, count) + 1e-6
  }
  return Math.log(stripes(1, width, width, height) / stripes(width, 1, height, width))
}

/** Print must run clearly one way to go by it: a back with little print is taken to stand like its front. */
export const CLEAR_RUN = 0.2
/** A saved photo narrower than this (short side to long side) is a slab, which goes by its label, not the card. */
const SLAB_PHOTO = 0.65

/**
 * Quarter turns clockwise that put a back the right way up once it's saved on its own, without its front or the
 * photo it was cut from. Backs printed across have their top on the right when the card was flipped like a page;
 * a back lying on its side with print up and down comes from a photo that was itself shown sideways.
 */
export function savedBackTurn(pixels: Pixels): number {
  const { width, height } = pixels
  const lying = width > height
  if (Math.min(width, height) / Math.max(width, height) < SLAB_PHOTO) return lying ? 1 : 0
  const run = printRun(cutCard(pixels, FULL_FRAME))
  if (lying) return run > CLEAR_RUN ? 0 : 1
  return run < -CLEAR_RUN ? 3 : 0
}

/** The middle of a card, small and upright to its own edges. */
export function cutCard(pixels: Pixels, quad: Quad): Pixels {
  const inner = growQuad(quad, -0.04)
  // Averaged down from twice the size, so fine print turns gray instead of speckled.
  const { width, height } = outputSize(inner, pixels.width, pixels.height, 1e6)
  const scale = CARD_EDGE / Math.max(width, height)
  const w = Math.max(8, Math.round(width * scale))
  const h = Math.max(8, Math.round(height * scale))
  const big = warpPerspective(pixels, inner, w * 2, h * 2)
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (let c = 0; c < 4; c++) {
        const at = (dx: number, dy: number) => big.data[((y * 2 + dy) * w * 2 + x * 2 + dx) * 4 + c]
        data[(y * w + x) * 4 + c] = (at(0, 0) + at(1, 0) + at(0, 1) + at(1, 1)) / 4
      }
    }
  }
  return { width: w, height: h, data }
}
