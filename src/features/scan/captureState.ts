import type { Outline } from '../../lib/cardFinder'

export type CapturedPhoto = {
  id: string
  file: File
  url: string
  /** Pixel size, for drawing crops at the right proportions. */
  width: number
  height: number
  /** The cards in it, in reading order: found automatically, then fixed by hand where needed. */
  outlines: Outline[]
}

/** One card's spot within a photo. */
export type CardSpot = {
  photo: CapturedPhoto
  outline: Outline
  /** Quarter turns clockwise that put the card the right way up. */
  turn?: number
}

/** Every card across a step's photos, in the order they were shot (reading order within each photo). */
export function cardSpots(photos: CapturedPhoto[], turns: number[] = []): CardSpot[] {
  return photos
    .flatMap((photo) => photo.outlines.map((outline) => ({ photo, outline })))
    .map((spot, i) => ({ ...spot, turn: (turns[i] ?? 0) % 4 }))
}

/**
 * Backs pair with fronts by position: flip each card over where it lies and shoot the backs in the
 * same order, and card N's back is back N. `order[i]` is the index of the back paired with front i.
 */
export function initialOrder(count: number): number[] {
  return Array.from({ length: count }, (_, i) => i)
}

export function swap(order: number[], a: number, b: number): number[] {
  const next = [...order]
  ;[next[a], next[b]] = [next[b], next[a]]
  return next
}
