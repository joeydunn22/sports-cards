import type { CapturedPhoto } from './captureState'

/** Many photos picked at once: putting them in the order they were shot and pairing fronts with backs. */

export type BulkPhoto = CapturedPhoto & {
  name: string
  /** From the photo itself; null when it doesn't say. */
  takenAt: string | null
  /** Small copy for the list; `url` is a mid-size one for the outline editor. */
  thumbUrl: string
}

type Shot = { name: string; takenAt: string | null }

/** How the photos were shot. */
export type ShotOrder = 'alternate' | 'halves' | 'fronts'

/** One layout of cards: its front photo and its back photo. */
export type Sheet<P> = { key: string; front: P; back: P | null; issue: string | null }

const byName = (a: Shot, b: Shot) => a.name.localeCompare(b.name, 'en', { numeric: true })

/**
 * The photos in the order they were shot: by the time in each photo, else by the camera's file numbers, else as
 * they were picked.
 */
export function sortShots<P extends Shot>(photos: P[]): { photos: P[]; by: 'time' | 'name' | 'picked' } {
  if (photos.every((p) => p.takenAt)) {
    return { photos: [...photos].sort((a, b) => (a.takenAt! < b.takenAt! ? -1 : a.takenAt! > b.takenAt! ? 1 : byName(a, b))), by: 'time' }
  }
  const numbered = photos.every((p) => /\d{3,}\.\w+$/.test(p.name))
  if (numbered && new Set(photos.map((p) => p.name)).size === photos.length) {
    return { photos: [...photos].sort(byName), by: 'name' }
  }
  return { photos, by: 'picked' }
}

/** Recognizes a photo picked a second time. */
export function shotKey({ name, takenAt }: Shot, size: number): string {
  if (!takenAt) return `${name}|${size}`
  return takenAt.includes('.') ? takenAt : `${takenAt}|${name}`
}

/**
 * Pairs each front with its back. `alone` holds fronts that have no back photo; `swapped` the pairs (by key)
 * whose back was shot first.
 */
export function pairShots<P extends Pick<CapturedPhoto, 'id' | 'outlines'>>(
  photos: P[],
  shotOrder: ShotOrder,
  alone: ReadonlySet<string> = new Set(),
  swapped: ReadonlySet<string> = new Set(),
): Sheet<P>[] {
  const sheet = (first: P, second: P | null, backExpected: boolean): Sheet<P> => {
    const key = second ? `${first.id}:${second.id}` : first.id
    const [front, back] = second && swapped.has(key) ? [second, first] : [first, second]
    return { key, front, back, issue: sheetIssue(front, back, backExpected) }
  }
  if (shotOrder === 'fronts') return photos.map((p) => sheet(p, null, false))

  if (shotOrder === 'halves') {
    // Every front without a back makes the first half one longer.
    const single = photos.filter((p) => alone.has(p.id)).length
    const fronts = photos.slice(0, Math.ceil((photos.length + single) / 2))
    const backs = photos.slice(fronts.length)
    return fronts.map((p) => (alone.has(p.id) ? sheet(p, null, false) : sheet(p, backs.shift() ?? null, true)))
  }

  const sheets: Sheet<P>[] = []
  for (let i = 0; i < photos.length; i++) {
    if (alone.has(photos[i].id)) sheets.push(sheet(photos[i], null, false))
    else sheets.push(sheet(photos[i], photos[++i] ?? null, true))
  }
  return sheets
}

function sheetIssue(
  front: Pick<CapturedPhoto, 'outlines'>,
  back: Pick<CapturedPhoto, 'outlines'> | null,
  backExpected: boolean,
): string | null {
  const fronts = front.outlines.length
  if (fronts === 0) return 'No cards found in the front photo. Tap each card to outline it.'
  if (!back) return backExpected ? 'The back photo is missing.' : null
  const backs = back.outlines.length
  if (backs === fronts) return null
  return `${count(fronts, 'front')} but ${count(backs, 'back')}. Fix the outlines, or remove a photo that doesn’t belong.`
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/**
 * Were the photos shot front, back, front, back, or all the fronts and then all the backs? Whichever makes more
 * pairs with the same number of cards; the first when it can't be told.
 */
export function guessShotOrder(photos: Pick<CapturedPhoto, 'id' | 'outlines'>[]): ShotOrder {
  const fits = (order: ShotOrder) => pairShots(photos, order).filter((s) => !s.issue).length
  return fits('halves') > fits('alternate') ? 'halves' : 'alternate'
}

/** The phone took one photo as upright and the other as sideways: the cards may then be counted in another order. */
export function turnedBetween({ front, back }: { front: CapturedPhoto; back: CapturedPhoto | null }): boolean {
  return back !== null && front.width > front.height !== back.width > back.height
}

const UPLOADED_KEY = 'sports-cards:bulk-uploaded'
const UPLOADED_MAX = 1000

/** Photos already uploaded from this device, so picking them again after an interruption doesn't add their cards twice. */
export function uploadedShots(): Set<string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(UPLOADED_KEY) ?? '[]')
    return new Set(Array.isArray(saved) ? saved.filter((k) => typeof k === 'string') : [])
  } catch {
    return new Set()
  }
}

export function rememberUploaded(keys: string[]) {
  try {
    const all = [...new Set([...uploadedShots(), ...keys])]
    localStorage.setItem(UPLOADED_KEY, JSON.stringify(all.slice(-UPLOADED_MAX)))
  } catch {
    // Not critical.
  }
}
