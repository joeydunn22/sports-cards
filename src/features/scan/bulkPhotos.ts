import { initialOrder, type CapturedPhoto } from './captureState'
import { backsAreSecond, matchBacks, uprightTurns, type MatchPhoto, type PhotoLook, type Turn } from './photoMatch'

/** Many photos picked at once: putting them in the order they were shot and pairing fronts with backs. */

export type BulkPhoto = CapturedPhoto & {
  name: string
  /** From the photo itself; null when it doesn't say. */
  takenAt: string | null
  /** Small copy for the list; `url` is a mid-size one for the outline editor. */
  thumbUrl: string
  look: PhotoLook
  shownTurned: Turn
  /** Cards the finder missed, outlined from where they lie in the photo of the other side. */
  filledIn?: number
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

type Pairable = MatchPhoto & Pick<CapturedPhoto, 'id'>

/** Leaving a photo without a partner, against pairing two that don't go together (see `mismatch`). */
const UNPAIRED = 0.55

const inStep = (fronts: MatchPhoto[], backs: MatchPhoto[]) =>
  fronts.length === backs.length && fronts.every((f, i) => f.outlines.length === backs[i].outlines.length)

/** The back for every front across photos shot in the same order, by where the cards lie in each pair of photos. */
export function orderAcross(fronts: MatchPhoto[], backs: MatchPhoto[]): number[] {
  if (!inStep(fronts, backs)) return initialOrder(fronts.reduce((n, p) => n + p.outlines.length, 0))
  const order: number[] = []
  fronts.forEach((front, i) => {
    const first = order.length
    order.push(...(matchBacks(front, backs[i])?.order ?? []).map((b) => first + b))
  })
  return order
}

/** Quarter turns that put every card upright, across the same photos. */
export function turnsAcross(fronts: MatchPhoto[], backs: MatchPhoto[]): { front: number[]; back: number[] } {
  if (!inStep(fronts, backs)) return { front: [], back: [] }
  const all = fronts.map((front, i) => uprightTurns(front, backs[i], matchBacks(front, backs[i])?.order ?? []))
  return { front: all.flatMap((t) => t.front), back: all.flatMap((t) => t.back) }
}

/** How badly two photos go together as the front and back of one layout; 0 is no sign against it. */
function mismatch(a: Pairable, b: Pairable): number {
  if (a.outlines.length !== b.outlines.length) return 0.7
  // Two photos of the same side: a retake, or a shot is missing.
  const sameSide = a.look?.print && b.look?.print ? Math.max(0, 1 - Math.abs(backsAreSecond(a, b)) * 2) : 0
  const few = Math.min(1, a.outlines.length / 4)
  const misfit = matchBacks(a, b)?.misfit ?? 0
  return 0.6 * sameSide * few + (misfit > 0.35 ? 0.4 : 0)
}

/** The first of two photos shows the backs. In doubt, fronts were shot first. */
const backFirst = (a: Pairable, b: Pairable) => backsAreSecond(a, b) < -0.5

/**
 * Pairs each front with its back. `alone` holds fronts that have no back photo; `swapped` the pairs (by key)
 * whose sides were told apart wrongly.
 */
export function pairShots<P extends Pairable>(
  photos: P[],
  shotOrder: ShotOrder,
  alone: ReadonlySet<string> = new Set(),
  swapped: ReadonlySet<string> = new Set(),
): Sheet<P>[] {
  const sheet = (first: P, second: P | null, backExpected: boolean): Sheet<P> => {
    const key = second ? `${first.id}:${second.id}` : first.id
    const [front, back] = second && backFirst(first, second) !== swapped.has(key) ? [second, first] : [first, second]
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

  // Each photo goes with the next one, or stays alone: whatever makes the whole row fit best, so one stray shot
  // doesn't put every pair after it out of step.
  const cost: number[] = Array(photos.length + 2).fill(0)
  const paired: boolean[] = []
  for (let i = photos.length - 1; i >= 0; i--) {
    const single = cost[i + 1] + (alone.has(photos[i].id) ? 0 : UNPAIRED)
    const canPair = i + 1 < photos.length && !alone.has(photos[i].id) && !alone.has(photos[i + 1].id)
    const pair = canPair ? cost[i + 2] + mismatch(photos[i], photos[i + 1]) : Infinity
    paired[i] = pair <= single + 1e-9
    cost[i] = Math.min(pair, single)
  }
  const sheets: Sheet<P>[] = []
  for (let i = 0; i < photos.length; i += paired[i] ? 2 : 1) {
    sheets.push(sheet(photos[i], paired[i] ? photos[i + 1] : null, !alone.has(photos[i].id)))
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
  if (!back) return backExpected ? 'Its other side is missing.' : null
  const backs = back.outlines.length
  if (backs === fronts) return null
  return `${count(fronts, 'front')} but ${count(backs, 'back')}. Fix the outlines, or remove a photo that doesn’t belong.`
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/**
 * Were the photos shot front, back, front, back, or all the fronts and then all the backs? Whichever makes the
 * better pairs; the first when it can't be told.
 */
export function guessShotOrder(photos: Pairable[]): ShotOrder {
  const cost = (order: ShotOrder) =>
    pairShots(photos, order).reduce((sum, { front, back }) => sum + (back ? mismatch(front, back) : UNPAIRED), 0)
  return cost('halves') < cost('alternate') - 1e-9 ? 'halves' : 'alternate'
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
