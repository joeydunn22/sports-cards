import type { Outline } from './cardFinder'
import { cropCard, cropRaw, imagePixels, loadImage, releaseImage, type CardCrop, type Side } from './photos'
import { savedBackTurn } from './printRun'

/** One side of a card cut out of a photo to keep, turned so a back can be read, and how far it was turned. */
export async function cropSide(img: HTMLImageElement, outline: Outline, side: Side): Promise<{ photo: CardCrop; turn: number }> {
  const photo = await cropCard(img, outline)
  if (side === 'front') return { photo, turn: 0 }
  const saved = await loadImage(photo.photo.blob)
  const turn = savedBackTurn(imagePixels(saved))
  releaseImage(saved)
  return turn === 0 ? { photo, turn } : { photo: await cropCard(img, outline, turn), turn }
}

/** The same with the unedited copy the AI reads, for a card still in the inbox. */
export async function cropScanSide(img: HTMLImageElement, outline: Outline, side: Side) {
  const { photo, turn } = await cropSide(img, outline, side)
  return { ...photo, raw: await cropRaw(img, outline, turn) }
}
