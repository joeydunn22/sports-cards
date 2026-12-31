import { thumbPath } from '../../lib/photos'
import type { Card } from '../../types/card'
import { cardTitle } from '../cards/cardText'

/** A file in the photo storage. */
export type StoredFile = { path: string; size: number; created_at: string }

// ---- Backup ----

/** Photos per part, small enough for an iPhone to put together. */
export const PART_BYTES = 50_000_000
/** When a photo's size isn't known. */
const TYPICAL_BYTES = 400_000

export type BackupPhoto = { path: string; name: string }

/** "photos/2023 Topps Finest Shohei Ohtani #12 3-5 [card id] front.jpg": readable, and tied to its row in cards.csv. */
function photoName(card: Card, side: 'front' | 'back', path: string): string {
  const title = cardTitle(card)
    .replace(/[\\/:*?"<>|\p{Cc}]/gu, '-')
    .slice(0, 100)
    .trim()
  return `photos/${title} [${card.id}] ${side}${/\.\w+$/.exec(path)?.[0] ?? '.jpg'}`
}

/** Every saved card's photos, split into parts that fit in memory. At least one part, for the spreadsheet. */
export function planBackup(cards: Card[], sizes: Map<string, number>, limit = PART_BYTES): BackupPhoto[][] {
  const parts: BackupPhoto[][] = [[]]
  let bytes = 0
  for (const card of cards) {
    for (const side of ['front', 'back'] as const) {
      const path = card[`${side}_image_path`]
      if (!path) continue
      const size = sizes.get(path) ?? TYPICAL_BYTES
      if (bytes + size > limit && parts.at(-1)!.length > 0) {
        parts.push([])
        bytes = 0
      }
      parts.at(-1)!.push({ path, name: photoName(card, side, path) })
      bytes += size
    }
  }
  return parts
}

// ---- Clean-up ----

/** A photo uploaded moments ago may belong to a card that's still being saved. */
const SETTLED_MS = 24 * 60 * 60 * 1000

/**
 * Stored files no card or inbox card uses: old versions of photos made again, mostly. A thumbnail belongs to its photo.
 * `used` has to be every path in the database, read just now.
 */
export function findLeftovers(files: StoredFile[], used: Iterable<string>, now = Date.now()): StoredFile[] {
  const keep = new Set<string>()
  for (const path of used) keep.add(path).add(thumbPath(path))
  return files.filter((f) => !keep.has(f.path) && now - Date.parse(f.created_at) > SETTLED_MS)
}

export const totalBytes = (files: StoredFile[]) => files.reduce((n, f) => n + f.size, 0)

export function megabytes(bytes: number): string {
  const mb = bytes / 1_000_000
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb).toLocaleString()} MB`
}
