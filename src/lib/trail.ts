/**
 * The pages behind the current one, so a "back" button can really go back instead of opening the list again
 * on top. Opening it again left old cards in the phone's history, where a swipe brought them up out of nowhere.
 */
export type Trail = (string | null)[]

/** The trail after arriving at place `idx` of the browser's history. Opening a page drops what was ahead. */
export function recordStep(trail: Trail, idx: number, path: string, opened: boolean): Trail {
  const next = opened ? trail.slice(0, idx) : [...trail]
  while (next.length < idx) next.push(null)
  next[idx] = path
  return next
}

/** How many steps back (a negative number) the nearest visit to `path` is; null when there is none. */
export function stepsBack(trail: Trail, idx: number, path: string): number | null {
  const at = idx > 0 ? trail.lastIndexOf(path, idx - 1) : -1
  return at < 0 ? null : at - idx
}
