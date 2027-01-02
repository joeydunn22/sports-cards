import type { TouchUpOptions, TouchUpResult } from './autoTouchUp'
import type { Pixels } from './cardDetect'
import type { Outline } from './cardFinder'
import type { Point, Quad } from './photoEdit'
import { runJob, type JobResult, type PhotoJob } from './photoJobs'
import type { Flaw } from './sharpness'

/**
 * Finding cards and the automatic touch-up in web workers: each takes a second or more on a phone, which would
 * otherwise freeze the screen. A few workers, so capture can fix several cards at once. Falls back to running in
 * place where workers aren't available (tests, or a browser that can't load one).
 */

export type WorkerRequest = { id: number; job: PhotoJob }
export type WorkerReply = { id: number; result: JobResult } | { id: number; error: string }

type Waiting = { job: PhotoJob; resolve: (r: JobResult) => void; reject: (e: Error) => void }
type Slot = { worker: Worker; waiting: Map<number, Waiting> }

/** Photos worked on at once: a core is left for the screen, and each photo in flight holds about 15 MB. */
export const TOUCH_UP_PARALLEL = Math.min(3, Math.max(1, (globalThis.navigator?.hardwareConcurrency ?? 2) - 1))

let pool: Slot[] | null = null
let nextId = 0

/** Lets the "working" state paint before the main thread is busy. */
const inPlace = (job: PhotoJob) => new Promise((resolve) => setTimeout(resolve, 30)).then(() => runJob(job))

function startWorker(): Slot | null {
  let worker: Worker
  try {
    if (typeof Worker === 'undefined') return null
    worker = new Worker(new URL('./touchUpWorker.ts', import.meta.url), { type: 'module' })
  } catch {
    return null
  }
  const slot: Slot = { worker, waiting: new Map() }
  worker.addEventListener('message', ({ data }: MessageEvent<WorkerReply>) => {
    const waiting = slot.waiting.get(data.id)
    slot.waiting.delete(data.id)
    if ('error' in data) waiting?.reject(new Error(data.error))
    else waiting?.resolve(data.result)
  })
  // The worker couldn't load: run what was sent to it in place, and stop sending it more.
  worker.addEventListener('error', () => {
    worker.terminate()
    pool = pool?.filter((s) => s !== slot) ?? null
    for (const { job, resolve, reject } of slot.waiting.values()) inPlace(job).then(resolve, reject)
    slot.waiting.clear()
  })
  return slot
}

/** Pixels passed in are copied, not handed over: the caller keeps them as they are. */
function runInBackground(job: PhotoJob): Promise<JobResult> {
  pool ??= Array.from({ length: TOUCH_UP_PARALLEL }, startWorker).filter((s): s is Slot => s !== null)
  if (pool.length === 0) return inPlace(job)
  const slot = pool.reduce((a, b) => (b.waiting.size < a.waiting.size ? b : a))
  return new Promise((resolve, reject) => {
    const id = nextId++
    slot.waiting.set(id, { job, resolve, reject })
    slot.worker.postMessage({ id, job } satisfies WorkerRequest)
  })
}

/** `autoTouchUp` without blocking the screen. */
export const touchUpInBackground = (pixels: Pixels, options: TouchUpOptions) =>
  runInBackground({ kind: 'touchUp', pixels, options }) as Promise<TouchUpResult>

/** `findCardOutlines` without blocking the screen. */
export const findInBackground = (pixels: Pixels) => runInBackground({ kind: 'find', pixels }) as Promise<Outline[]>

/** `findFlaw` without blocking the screen. */
export const findFlawInBackground = (pixels: Pixels) => runInBackground({ kind: 'flaw', pixels }) as Promise<Flaw | null>

/** `squareUp` without blocking the screen. */
export const squareUpInBackground = (pixels: Pixels, maxEdge: number, from?: number) =>
  runInBackground({ kind: 'squareUp', pixels, maxEdge, from }) as Promise<Pixels | null>

/** `findCardAt` without blocking the screen. */
export const findAtInBackground = (pixels: Pixels, tap: Point, others: Quad[]) =>
  runInBackground({ kind: 'findAt', pixels, tap, others }) as Promise<Outline>
