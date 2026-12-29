import { autoTouchUp, type TouchUpOptions, type TouchUpResult } from './autoTouchUp'
import type { Pixels } from './cardDetect'
import { findCardAt, findCardOutlines, type Outline } from './cardFinder'
import type { Point, Quad } from './photoEdit'

/** The heavy photo work, as jobs a worker can be sent (see backgroundTouchUp.ts). */
export type PhotoJob =
  | { kind: 'find'; pixels: Pixels }
  | { kind: 'findAt'; pixels: Pixels; tap: Point; others: Quad[] }
  | { kind: 'touchUp'; pixels: Pixels; options: TouchUpOptions }
export type JobResult = Outline[] | Outline | TouchUpResult

export function runJob(job: PhotoJob): JobResult {
  switch (job.kind) {
    case 'find':
      return findCardOutlines(job.pixels)
    case 'findAt':
      return findCardAt(job.pixels, job.tap, job.others)
    case 'touchUp':
      return autoTouchUp(job.pixels, job.options)
  }
}
