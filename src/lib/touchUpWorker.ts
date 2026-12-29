import type { WorkerReply, WorkerRequest } from './backgroundTouchUp'
import { runJob } from './photoJobs'

/** Runs photo jobs off the main thread (see backgroundTouchUp.ts), so the screen keeps responding. */
self.onmessage = ({ data: { id, job } }: MessageEvent<WorkerRequest>) => {
  let reply: WorkerReply
  try {
    reply = { id, result: runJob(job) }
  } catch (e) {
    reply = { id, error: e instanceof Error ? e.message : String(e) }
  }
  const pixels = 'result' in reply && 'pixels' in reply.result ? [reply.result.pixels.data.buffer] : []
  self.postMessage(reply, { transfer: pixels })
}
