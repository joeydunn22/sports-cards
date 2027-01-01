/**
 * Collecting results while the app is closed. After cards are sent to the AI, the function calls itself: wait a
 * little, collect what's finished (which also sends second looks), and again until nothing is out. Each call runs
 * as the signed-in user who sent the cards, so it ends with their sign-in, after about an hour; the app goes on
 * from there when it's next opened. Pure parts, so they're tested.
 */

/** Short enough that a check, with its set pages, fits in what's left of Supabase's 150 seconds a call. */
export const WATCH_WAIT_MS = 45_000
/** About an hour of checks: the sign-in has run out by then. */
export const WATCH_MAX_STEPS = 75

/** The next check's number, or null to stop. `out`: cards still with the AI, null when a check failed. */
export function nextWatch(step: number, out: number | null): number | null {
  return out === 0 || step + 1 >= WATCH_MAX_STEPS ? null : step + 1
}

/** A step number from a request, kept in range so that no call can make the chain longer. */
export function asStep(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0
}

const CLAIM = 'collecting '
/** A check that died is taken over after this; Supabase ends every call before then. */
const CLAIM_MS = 3 * 60_000

/**
 * The app and the background check may find the same finished batch. Whoever writes this on its cards first
 * collects it, so nothing is logged, asked or sent twice. Kept in `error`, which is empty while cards are out.
 */
export const claimMark = (now = Date.now()) => CLAIM + new Date(now).toISOString()

/** PostgREST filter for cards nobody is collecting, or whose collector died. */
export const unclaimed = (now = Date.now()) => `error.is.null,error.lt."${claimMark(now - CLAIM_MS)}"`
