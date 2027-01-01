import { findCards, imagePixels, loadImage, markFlaws, releaseImage, shrinkPhoto } from '../../lib/photos'
import type { PhotoFacts } from '../../lib/photoTime'
import type { BulkPhoto } from './bulkPhotos'
import { photoLook } from './photoMatch'

/** Enough detail to check outlines and find a tapped card. */
const PREVIEW_MAX_EDGE = 1200
const THUMB_MAX_EDGE = 480
/** Enough detail to tell the small print of a back from a picture. */
const LOOK_FROM = 1600

export type Picked = PhotoFacts & { file: File; name: string }

/** Opens a photo once: finds its cards and keeps small copies to show. The file itself is read again for cutting. */
export async function openPhoto({ file, name, takenAt, turned }: Picked, makeUrl: (blob: Blob) => string): Promise<BulkPhoto> {
  const img = await loadImage(file)
  try {
    const outlines = await markFlaws(img, await findCards(img))
    const look = photoLook(imagePixels(img, LOOK_FROM), outlines)
    const preview = await shrinkPhoto(img, PREVIEW_MAX_EDGE)
    const thumb = await shrinkPhoto(img, THUMB_MAX_EDGE)
    return {
      id: crypto.randomUUID(),
      file,
      name,
      takenAt,
      url: makeUrl(preview),
      thumbUrl: makeUrl(thumb),
      width: img.naturalWidth,
      height: img.naturalHeight,
      outlines,
      look,
      shownTurned: turned,
    }
  } finally {
    releaseImage(img)
  }
}
