import { autoTouchUp, type TouchUpOptions, type TouchUpResult } from './autoTouchUp'
import type { Pixels } from './cardDetect'
import { findCardAt, findCardOutlines, type Outline } from './cardFinder'
import type { Point, Quad } from './photoEdit'
import { findFlaw, type Flaw } from './sharpness'
import { squareUp } from './squareUp'

/** The heavy photo work, as jobs a worker can be sent (see backgroundTouchUp.ts). */
export type PhotoJob =
  | { kind: 'find'; pixels: Pixels }
  | { kind: 'findAt'; pixels: Pixels; tap: Point; others: Quad[] }
  | { kind: 'flaw'; pixels: Pixels }
  | { kind: 'squareUp'; pixels: Pixels; maxEdge: number; from?: number }
  | { kind: 'touchUp'; pixels: Pixels; options: TouchUpOptions }
export type JobResult = Outline[] | Outline | TouchUpResult | Flaw | Pixels | null

export function runJob(job: PhotoJob): JobResult {
  switch (job.kind) {
    case 'find':
      return findCardOutlines(job.pixels)
    case 'findAt':
      return findCardAt(job.pixels, job.tap, job.others)
    case 'flaw':
      return findFlaw(job.pixels)
    case 'squareUp':
      return squareUp(job.pixels, job.maxEdge, job.from)
    case 'touchUp':
      return autoTouchUp(job.pixels, job.options)
  }
}
