import { useEffect, useRef, useState } from 'react'
import type { PhotoReplacement } from '../../hooks/useCards'
import { downloadPhoto } from '../../hooks/usePhotos'
import { touchUpInBackground } from '../../lib/backgroundTouchUp'
import type { TouchUpChange } from '../../lib/autoTouchUp'
import type { Pixels } from '../../lib/cardDetect'
import { rotateQuarter } from '../../lib/photoEdit'
import {
  drawPixels,
  finishPhoto,
  imagePixels,
  isAutoPhoto,
  isFlatPhoto,
  isGlarePhoto,
  loadImage,
  PHOTO_MAX_EDGE,
  UPRIGHT_SINCE,
  type CardCrop,
  type Side,
} from '../../lib/photos'
import { savedBackTurn } from '../../lib/printRun'
import type { Card } from '../../types/card'

/** Cards worked on at a time: enough to review in one go, few enough for a phone's memory. */
export const BATCH_SIZE = 8

/**
 * One photo the automatic touch-up changed: object URLs of both versions, and the new one ready to upload.
 * `original`: the photo as it was, when it only needs the glare mark in its name if it's the one kept.
 */
export type SideResult = {
  side: Side
  before: string
  after: string
  crop: CardCrop
  original: CardCrop | null
  changes: TouchUpChange[]
}
export type CardResult = { card: Card; sides: SideResult[] }
/**
 * `flagged`: photos with nothing to change but glare over the card, stored again with the mark for it (no review).
 * `failed`: photos that couldn't be downloaded or decoded; those cards stay unchecked.
 */
export type Batch = { cards: Card[]; changed: CardResult[]; flagged: PhotoReplacement[]; failed: Card[] }

/** A batch being worked on, or done (`finished`). Once `dropped` it stops, and its object URLs are released. */
type Job = {
  key: string
  done: number
  total: number
  finished: Batch | null
  result: Promise<Batch>
  urls: string[]
  dropped: boolean
  onProgress: ((done: number) => void) | null
}

/**
 * When the card finder that crops to the card itself came in: photos checked before then come up once more.
 * Not later than the release, or photos checked since would keep coming back.
 */
const CARD_FINDER_SINCE = Date.parse('2026-12-29T04:00:00Z')

const checkedSince = ({ photos_checked_at }: Card, since: number) =>
  photos_checked_at !== null && Date.parse(photos_checked_at) >= since

/**
 * Cards with photos that haven't been through the (current) touch-up yet, in the collection's order (newest first).
 * Backs checked before they were turned upright come round once more for that.
 */
export function touchUpQueue(cards: Card[]): Card[] {
  return cards.filter(
    (c) =>
      (c.front_image_path || c.back_image_path) &&
      !checkedSince(c, c.back_image_path ? UPRIGHT_SINCE : CARD_FINDER_SINCE),
  )
}

function turnBy(pixels: Pixels, turns: number): Pixels {
  return turns > 0 ? turnBy(rotateQuarter(pixels), turns - 1) : pixels
}

const keyOf = (cards: Card[]) => cards.map((c) => c.id).join(',')

function drop(job: Job) {
  job.dropped = true
  for (const url of job.urls) URL.revokeObjectURL(url)
  job.urls = []
}

/**
 * Runs the automatic touch-up over a batch of cards in the browser (in a worker, so the screen stays
 * responsive), and gets the next batch ready while the current one is being reviewed.
 */
export function useTouchUpBatch() {
  const [batch, setBatch] = useState<Batch | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const shown = useRef<Job | null>(null)
  const ahead = useRef<Job | null>(null)
  const mounted = useRef(false)

  // Leaving the page lets go of both batches (and stops the one being worked on). Checked a moment later,
  // since React's development mode unmounts and remounts once on purpose.
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      setTimeout(() => {
        if (mounted.current) return
        for (const job of [shown.current, ahead.current]) if (job) drop(job)
        shown.current = ahead.current = null
      })
    }
  }, [])

  /** What the touch-up changed in one photo, or just the photo with its glare mark, or null for neither. */
  async function touchUpPhoto(card: Card, side: Side, path: string, job: Job): Promise<Omit<SideResult, 'side'> | CardCrop | null> {
    const blob = await downloadPhoto(path)
    const flat = isFlatPhoto(path)
    const image = await loadImage(blob)
    const auto = isAutoPhoto(path)
    // Trimmed and lit before: only the turn is left, and doing the rest twice would wear the photo.
    const done = auto || checkedSince(card, CARD_FINDER_SINCE)
    const fixed = done
      ? { pixels: imagePixels(image), changes: [], glare: isGlarePhoto(path) }
      : await touchUpInBackground(imagePixels(image), { flat, maxEdge: PHOTO_MAX_EDGE })
    const { glare } = fixed
    const turns = side === 'back' ? savedBackTurn(fixed.pixels) : 0
    const pixels = turnBy(fixed.pixels, turns)
    const changes: TouchUpChange[] = turns ? [...fixed.changes, 'turned'] : fixed.changes
    let original: CardCrop | null = null
    if (glare && !isGlarePhoto(path)) {
      const marks = { flat, auto, glare }
      const { thumb } = await finishPhoto(drawPixels(imagePixels(image)), marks)
      original = { ...marks, thumb, photo: { blob, ext: path.endsWith('.webp') ? 'webp' : 'jpg' } }
    }
    if (changes.length === 0) return original
    const crop = await finishPhoto(drawPixels(pixels), { flat: flat || changes.includes('straightened'), auto, glare })
    const before = URL.createObjectURL(blob)
    const after = URL.createObjectURL(crop.photo.blob)
    job.urls.push(before, after)
    if (job.dropped) drop(job) // let go while this photo was in the works
    return { before, after, crop, original, changes }
  }

  function prepare(cards: Card[]): Job {
    const job: Job = { key: keyOf(cards), done: 0, total: cards.length, finished: null, result: null!, urls: [], dropped: false, onProgress: null }
    job.result = (async () => {
      const changed: CardResult[] = []
      const flagged: PhotoReplacement[] = []
      const failed: Card[] = []
      for (const card of cards) {
        if (job.dropped) break
        try {
          const sides: SideResult[] = []
          const flags: PhotoReplacement[] = []
          for (const side of ['front', 'back'] as const) {
            const path = side === 'front' ? card.front_image_path : card.back_image_path
            const result = path ? await touchUpPhoto(card, side, path, job) : null
            if (result && 'changes' in result) sides.push({ side, ...result })
            else if (result) flags.push({ card, side, crop: result })
          }
          flagged.push(...flags)
          if (sides.length) changed.push({ card, sides })
        } catch {
          failed.push(card)
        }
        job.done++
        job.onProgress?.(job.done)
      }
      job.finished = { cards, changed, flagged, failed }
      return job.finished
    })()
    return job
  }

  /**
   * Shows `cards` for review (straight away if they were got ready ahead), then gets `next` ready behind them.
   * The batch shown before is let go.
   */
  async function load(cards: Card[], next: Card[]) {
    const job = ahead.current?.key === keyOf(cards) ? ahead.current : prepare(cards)
    if (ahead.current && ahead.current !== job) drop(ahead.current)
    ahead.current = null
    if (shown.current) drop(shown.current)
    shown.current = job
    showJob(job)
    const result = job.finished ?? (await job.result)
    if (shown.current !== job) return // moved on, or the page closed
    showJob(job, result)
    if (next.length) ahead.current = prepare(next)
  }

  /** The batch's review once it's done, its progress until then. */
  function showJob(job: Job, result = job.finished) {
    job.onProgress = result ? null : (done) => setProgress({ done, total: job.total })
    setProgress(result ? null : { done: job.done, total: job.total })
    setBatch(result)
  }

  /** Turns the new version of a photo another quarter clockwise, when the automatic turn got it wrong. */
  async function turn(cardId: string, side: Side) {
    const job = shown.current
    const result = job?.finished?.changed.find((r) => r.card.id === cardId)?.sides.find((s) => s.side === side)
    if (!job?.finished || !result) return
    const { flat, auto, glare, photo } = result.crop
    const image = await loadImage(photo.blob)
    const crop = await finishPhoto(drawPixels(rotateQuarter(imagePixels(image))), { flat, auto, glare })
    if (job.dropped) return
    const after = URL.createObjectURL(crop.photo.blob)
    job.urls.push(after)
    const changed = job.finished.changed.map((r) =>
      r.card.id === cardId ? { ...r, sides: r.sides.map((s) => (s.side === side ? { ...s, after, crop } : s)) } : r,
    )
    job.finished = { ...job.finished, changed }
    setBatch(job.finished)
  }

  function clear() {
    for (const job of [shown.current, ahead.current]) if (job) drop(job)
    shown.current = ahead.current = null
    setBatch(null)
    setProgress(null)
  }

  return { batch, progress, load, turn, clear }
}
