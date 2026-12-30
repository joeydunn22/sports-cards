import type { ScanCrop, ScanUpload } from '../../hooks/useScans'
import { TOUCH_UP_PARALLEL } from '../../lib/backgroundTouchUp'
import { cropCard, cropRaw, loadImage, releaseImage } from '../../lib/photos'
import type { CapturedPhoto, CardSpot } from './captureState'

/**
 * Cuts every card out of the full-size photos, once as it is for the AI and once touched up to keep, decoding
 * each photo only once and working on a few cards at a time.
 */
export async function cropAll(
  fronts: CardSpot[],
  backs: CardSpot[],
  order: number[],
  onProgress: (done: number, total: number) => void,
): Promise<ScanUpload[]> {
  const crops = new Map<CardSpot, ScanCrop>()
  const all = [...fronts, ...backs]
  const byPhoto = new Map<CapturedPhoto, CardSpot[]>()
  for (const spot of all) byPhoto.set(spot.photo, [...(byPhoto.get(spot.photo) ?? []), spot])
  let done = 0
  for (const [photo, spots] of byPhoto) {
    const img = await loadImage(photo.file)
    for (let i = 0; i < spots.length; i += TOUCH_UP_PARALLEL) {
      await Promise.all(
        spots.slice(i, i + TOUCH_UP_PARALLEL).map(async (spot) => {
          const raw = await cropRaw(img, spot.outline, spot.turn)
          crops.set(spot, { ...(await cropCard(img, spot.outline, spot.turn)), raw })
          onProgress(++done, all.length)
        }),
      )
    }
    releaseImage(img)
  }
  return fronts.map((front, i) => ({
    front: crops.get(front)!,
    back: backs.length ? crops.get(backs[order[i]])! : null,
  }))
}
