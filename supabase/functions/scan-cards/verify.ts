/**
 * Checks a reading against what's known about its set: does that card number belong to that player, and
 * does the parallel exist? The AI can be sure and still be wrong (a misread digit, last year's design), and
 * everyday photos make that likelier, so this runs on every card and not only on the ones it doubted.
 * Also picks the shortlist of cards a doubtful one could be, for the AI's second look. Pure, so it's unit
 * tested (verify.test.ts, run by Vitest from the app).
 */
import { labelNames } from './slabLabel.ts'
import type { Entry } from './cache.ts'
import { rainbowFor, type Rainbow } from './rainbow.ts'

/** Stored as extraction.check (first reading) and extraction.lookup.check (after the second look). */
export type Check = {
  kind: 'confirmed' | 'conflict'
  fields: string[]
  note: string
  /** Who objects, when it isn't the checklist (see cardsight.ts). */
  by?: 'cardsight'
}

type Reading = Record<string, unknown> & { uncertain_fields?: string[] }

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')
const plain = (value: unknown) =>
  text(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
export const norm = (value: unknown) => plain(value).replace(/[^a-z0-9]/g, '')

// ---- Loose matching ----

/** Whether two short strings are at most one slip apart (a changed, missing or extra character). */
export function oneSlip(a: string, b: string): boolean {
  if (a === b) return true
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1)
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1)
}

const SUFFIXES = new Set(['jr', 'sr', 'ii', 'iii', 'iv'])
const nameWords = (name: string) =>
  plain(name)
    .replace(/[.'’]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !SUFFIXES.has(w))

function sameName(a: string, b: string): boolean {
  const [x, y] = [nameWords(a), nameWords(b)]
  if (x.length === 0 || y.length === 0) return false
  if (x.join('') === y.join('')) return true
  // One name inside the other: "Ichiro" is "Ichiro Suzuki", "Angels" is "Los Angeles Angels".
  const [short, long] = x.length <= y.length ? [x, y] : [y, x]
  if (short.every((w) => long.includes(w))) return true
  const [lastX, lastY] = [x[x.length - 1], y[y.length - 1]]
  const sameLast = lastX === lastY || (Math.min(lastX.length, lastY.length) >= 5 && oneSlip(lastX, lastY))
  // Same surname and first initial: "Mike Trout" / "Michael Trout", "J. Soto" / "Juan Soto".
  return sameLast && x[0][0] === y[0][0]
}

/** Same player, allowing for spelling. A card of several players matches on any one of them. */
export function samePlayer(a: unknown, b: unknown): boolean {
  const split = (v: unknown) => text(v).split(/\s*(?:\/|&|,(?!\s*(?:jr|sr|i)))\s*/i).filter(Boolean)
  return split(a).some((x) => split(b).some((y) => sameName(x, y)))
}

/** Words every other parallel carries, which don't tell two of them apart. */
const FILLER = new Set(['refractor', 'refractors', 'prizm', 'parallel', 'foil', 'the', 'border', 'bordered'])
export const parallelWords = (name: string) =>
  plain(name)
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !FILLER.has(w))

/** Whether a parallel is on the list under this or a similar name ("Gold" is "Gold Refractor"). */
function listed(parallel: string, rows: Rainbow[]): boolean {
  const mine = parallelWords(parallel)
  return rows.some((r) => {
    if (norm(r.parallel) === norm(parallel)) return true
    const theirs = parallelWords(r.parallel)
    if (mine.length === 0) return theirs.length === 0
    return mine.some((w) => theirs.includes(w))
  })
}

const sameInsert = (a: unknown, b: unknown) => {
  if (norm(a) === norm(b)) return true
  if (!norm(a) || !norm(b)) return false
  const [x, y] = [nameWords(text(a)), nameWords(text(b))]
  return x.every((w) => y.includes(w)) || y.every((w) => x.includes(w))
}

// ---- The check ----

/** Only Cardpedia brings a whole checklist; saved cards and searches know single spots. */
const isWhole = (setSpots: Entry[]) => setSpots.some((e) => e.source === 'cardpedia')
/** Fewer listed parallels than this and the list is probably partial. */
const MIN_PARALLELS = 3

/**
 * What the card database says about a reading: confirmed (this number is this player in this set), a
 * conflict with the reason, or null when it can't tell. Spots may include other sets; they're ignored.
 */
export function checkReading(reading: Reading, spots: Entry[], parallels: Rainbow[]): Check | null {
  return checkSpot(reading, spots) ?? checkParallel(reading, parallels)
}

function checkSpot(reading: Reading, spots: Entry[]): Check | null {
  const player = text(reading.player)
  const number = text(reading.card_number)
  if (!norm(player) || !norm(number) || !norm(reading.year) || !norm(reading.set_name)) return null
  const set = `${text(reading.year)} ${text(reading.set_name)}`
  const setSpots = spots.filter((e) => norm(e.year) === norm(reading.year) && norm(e.set_name) === norm(reading.set_name))
  const whole = isWhole(setSpots)
  const atNumber = setSpots.filter((e) => norm(e.card_number) === norm(number))
  const mine = atNumber.filter((e) => samePlayer(e.player, player))

  if (mine.length > 0) {
    if (!whole || mine.some((e) => sameInsert(e.insert_name, reading.insert_name))) return null
    const where = [...new Set(mine.map((e) => e.insert_name || 'the base set'))].join(' or ')
    const read = text(reading.insert_name) || 'the base set'
    return conflict(['insert_name'], `In ${set}, ${player} #${number} is in ${where}, not ${read}.`)
  }
  // A partial list can miss the reading's own insert, so it only counts against the same insert.
  const others = whole ? atNumber : atNumber.filter((e) => norm(e.insert_name) === norm(reading.insert_name))
  const theirs = setSpots.filter((e) => samePlayer(e.player, player))
  const numbers = [...new Set(theirs.map((e) => `#${e.card_number}`))].slice(0, 4).join(', ')
  const elsewhere = numbers ? ` ${player} is ${numbers}.` : ''
  if (others.length > 0) {
    const names = [...new Set(others.map((e) => e.player))].slice(0, 3).join(' or ')
    return conflict(['player', 'card_number', 'set_name'], `In ${set}, #${number} is ${names}, not ${player}.${elsewhere}`)
  }
  if (!whole) return null
  return theirs.length > 0
    ? conflict(['card_number'], `The ${set} checklist has no #${number}.${elsewhere}`)
    : conflict(['year', 'set_name'], `The ${set} checklist has neither #${number} nor ${player}.`)
}

function checkParallel(reading: Reading, parallels: Rainbow[]): Check | null {
  const parallel = text(reading.parallel)
  // The grading company named it, with the card in hand; lists often miss retail parallels.
  if (!parallel || labelNames(reading)) return null
  const rows = rainbowFor(reading, parallels)
  if (rows.filter((r) => r.source !== 'collection').length < MIN_PARALLELS || listed(parallel, rows)) return null
  const set = [text(reading.year), text(reading.set_name), text(reading.insert_name)].filter(Boolean).join(' ')
  return conflict(['parallel'], `“${parallel}” isn’t on the parallel list of ${set}.`)
}

const conflict = (fields: string[], note: string): Check => ({ kind: 'conflict', fields, note })

/** Whether the set's checklist has this player at this number (in the insert that was read). */
export function isConfirmed(reading: Reading, spots: Entry[]): boolean {
  return spots.some(
    (e) =>
      norm(e.year) === norm(reading.year) &&
      norm(e.set_name) === norm(reading.set_name) &&
      norm(e.card_number) !== '' &&
      norm(e.card_number) === norm(reading.card_number) &&
      sameInsert(e.insert_name, reading.insert_name) &&
      samePlayer(e.player, reading.player),
  )
}

/**
 * The check to store with a reading, and the reading with the conflicting fields marked unsure. A spot
 * that matches is recorded as confirmed even when the parallel is off the list.
 */
export function verify<R extends Reading>(reading: R, spots: Entry[], parallels: Rainbow[]): { reading: R; check: Check | null } {
  const found = checkReading(reading, spots, parallels)
  if (!found) {
    const check: Check | null = isConfirmed(reading, spots)
      ? { kind: 'confirmed', fields: ['player', 'year', 'set_name', 'card_number'], note: 'Matches the set’s checklist.' }
      : null
    return { reading, check }
  }
  const unsure = [...new Set([...(reading.uncertain_fields ?? []), ...found.fields])]
  return { reading: { ...reading, uncertain_fields: unsure }, check: found }
}

/**
 * The first reading's conflict after the second look: dropped when a source confirmed those very fields
 * (the checklist can be missing a card), otherwise it stays for the collector to settle.
 */
export function openConflict(check: Check | null, confirmed: string[]): Check | null {
  if (check?.kind === 'conflict' && check.fields.every((f) => confirmed.includes(f))) return null
  return check
}

// ---- The shortlist ----

const MAX_CANDIDATES = 12

/** The checklist spots a doubtful card is most likely to be, best first. */
export function candidates(reading: Reading, spots: Entry[]): Entry[] {
  const number = norm(reading.card_number)
  const scored = spots.map((e) => {
    const theirs = norm(e.card_number)
    const sameSet = norm(e.set_name) === norm(reading.set_name)
    const sameYear = norm(e.year) === norm(reading.year)
    let score = 0
    if (samePlayer(e.player, reading.player)) score += 4
    if (number && theirs === number) score += 3
    // A misread character: 3 for 8, a lost digit.
    else if (number.length > 1 && theirs.length > 1 && oneSlip(theirs, number)) score += 1
    const identity = score
    if (sameSet) score += 2
    if (sameYear) score += 1
    if (sameInsert(e.insert_name, reading.insert_name)) score += 0.5
    return { e, score, identity }
  })
  return scored
    .filter((s) => s.identity >= 3)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_CANDIDATES)
    .map((s) => s.e)
}

/** The shortlist and what the check found, for the second look's prompt; "" when there's neither. */
export function secondLookHint(reading: Reading, spots: Entry[], check: Check | null): string {
  const lines: string[] = []
  if (check?.kind === 'conflict') lines.push(`Problem found: ${check.note}`)
  const list = candidates(reading, spots)
  if (list.length) {
    lines.push('Cards from the collector’s checklists that it could be (the right one may not be listed):')
    for (const e of list) {
      const insert = e.insert_name ? ` ${e.insert_name}` : ''
      lines.push(`- ${e.year} ${e.set_name}${insert} #${e.card_number} ${e.player}${e.is_rookie ? ' RC' : ''}`)
    }
  }
  return lines.join('\n')
}
