/**
 * When a photo was taken, from the EXIF data cameras write into a JPEG. A photo picked from the library arrives
 * with a new file date, so this is the only reliable way to put a batch back in the order it was shot.
 */

/** EXIF sits at the start of the file; this much always covers it. */
const HEAD_BYTES = 256 * 1024

const EXIF_IFD = 0x8769
const DATE_TIME_ORIGINAL = 0x9003
const SUB_SEC_ORIGINAL = 0x9291

/** `2026:12:30 10:14:57.123` (sorts as text; no fraction when the camera wrote none), or null when the photo doesn't say. */
export async function photoTakenAt(file: Blob): Promise<string | null> {
  try {
    return exifTakenAt(await file.slice(0, HEAD_BYTES).arrayBuffer())
  } catch {
    return null
  }
}

export function exifTakenAt(buffer: ArrayBuffer): string | null {
  const view = new DataView(buffer)
  if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return null
  // JPEG segments: marker, then a length that counts itself. The pictures start after 0xFFDA.
  for (let at = 2; at + 10 < view.byteLength; ) {
    const marker = view.getUint16(at)
    if (marker >> 8 !== 0xff || marker === 0xffda) return null
    if (marker === 0xffe1 && text(view, at + 4, 4) === 'Exif') return readTiff(view, at + 10)
    at += 2 + view.getUint16(at + 2)
  }
  return null
}

function readTiff(view: DataView, start: number): string | null {
  try {
    const little = view.getUint16(start) === 0x4949
    const exif = findTag(view, start + view.getUint32(start + 4, little), EXIF_IFD, little)
    if (exif === null) return null
    const ifd = start + view.getUint32(exif + 8, little)
    const taken = tagText(view, start, ifd, DATE_TIME_ORIGINAL, little)
    if (!taken || !/^\d{4}:\d\d:\d\d \d\d:\d\d:\d\d$/.test(taken) || taken.startsWith('0000')) return null
    const fraction = tagText(view, start, ifd, SUB_SEC_ORIGINAL, little)
    return fraction && /^\d+$/.test(fraction) ? `${taken}.${fraction}` : taken
  } catch (err) {
    if (err instanceof RangeError) return null // cut short or malformed
    throw err
  }
}

/** Where a tag's 12-byte entry starts within a directory. */
function findTag(view: DataView, ifd: number, tag: number, little: boolean): number | null {
  const count = view.getUint16(ifd, little)
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12
    if (view.getUint16(entry, little) === tag) return entry
  }
  return null
}

function tagText(view: DataView, start: number, ifd: number, tag: number, little: boolean): string | null {
  const entry = findTag(view, ifd, tag, little)
  if (entry === null) return null
  const length = view.getUint32(entry + 4, little)
  // Up to four bytes are stored in the entry itself.
  const at = length <= 4 ? entry + 8 : start + view.getUint32(entry + 8, little)
  return text(view, at, length).replace(/\0.*$/s, '').trim()
}

const text = (view: DataView, at: number, length: number) =>
  Array.from({ length }, (_, i) => String.fromCharCode(view.getUint8(at + i))).join('')
