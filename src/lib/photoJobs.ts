import { autoTouchUp, type TouchUpOptions, type TouchUpResult } from './autoTouchUp'
import type { Pixels } from './cardDetect'
import { findCardAt, findCardOutlines, type Outline } from './cardFinder'
import type { Point, Quad } from './photoEdit'
import { findFlaw, type Flaw } from './sharpness'

/** The heavy photo work, as jobs a worker can be sent (see backgroundTouchUp.ts). */
export type PhotoJob =
  | { kind: 'find'; pixels: Pixels }
  | { kind: 'findAt'; pixels: Pixels; tap: Point; others: Quad[] }
  | { kind: 'flaw'; pixels: Pixels }
  | { kind: 'touchUp'; pixels: Pixels; options: TouchUpOptions }
export type JobResult = Outline[] | Outline | TouchUpResult | Flaw | null

export function runJob(job: PhotoJob): JobResult {
  switch (job.kind) {
    case 'find':
      return findCardOutlines(job.pixels)
    case 'findAt':
      return findCardAt(job.pixels, job.tap, job.others)
    case 'flaw':
      return findFlaw(job.pixels)
    case 'touchUp':
      return autoTouchUp(job.pixels, job.options)
  }
}
