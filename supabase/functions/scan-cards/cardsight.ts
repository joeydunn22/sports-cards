/**
 * CardSight AI (cardsight.ai) as a second pair of eyes: it matches a card's picture against its own catalog,
 * while Claude reads what's printed. They fail in different ways, so where they agree the card is probably
 * right, and where they don't it gets a second look. Pure apart from identify(), so it's unit tested
 * (cardsight.test.ts, run by Vitest from the app).
 *
 * CardSight's terms allow only short-lived copies of its data, and no use of it as ground truth or to
 * benchmark recognition. So its answer lives on the scan until the card is reviewed, is never put in the
 * card database or in scan_readings, and isn't scored on the AI accuracy panel.
 */
import { norm, parallelWords, samePlayer, type Check } from './verify.ts'

type Confidence = 'High' | 'Medium' | 'Low'
type CatalogCard = {
  id?: string
  year?: string
  manufacturer?: string
  releaseName?: string
  setName?: string
  name?: string
  number?: string
  numberedTo?: number
  parallelSuggestions?: { name?: string; numberedTo?: number; confidence?: Confidence }[]
  suggestions?: CatalogCard[]
}
/** The parts of POST /v1/identify/card's answer that are used. */
export type IdentifyResponse = {
  success?: boolean
  detectedCount?: number
  messages?: { type?: string; message?: string }[]
  detections?: { confidence?: Confidence; card?: CatalogCard; zIndex?: number }[]
}

/** A card as CardSight names it, in the app's terms (set and insert kept apart). */
export type Match = {
  year: string
  set_name: string
  insert_name: string
  card_number: string
  player: string
  manufacturer: string
  parallel?: { name: string; print_run: number | null }
}

/** Stored as extraction.cardsight. */
export type CardSight = {
  /** unknown: it couldn't tell. skipped: it wasn't asked, or didn't answer. */
  kind: 'agrees' | 'differs' | 'unknown' | 'skipped'
  confidence?: Confidence
  match?: Match
  /** Other cards it considered. */
  others?: Match[]
  fields?: string[]
  note: string
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

// ---- Its answer, in the app's terms ----

const BASE_SET = /^base(\s+set)?$/i
/** Brands collectors name on their own, without the company in front. */
const OWN_BRAND = /^(bowman|donruss|fleer|score|select|leaf|skybox|pinnacle|hoops)\b/i

function toMatch(card: CatalogCard): Match {
  const manufacturer = text(card.manufacturer)
  const release = text(card.releaseName)
  const named = !manufacturer || OWN_BRAND.test(release) || norm(release).startsWith(norm(manufacturer))
  const setName = text(card.setName)
  const best = card.parallelSuggestions?.[0]
  return {
    year: text(card.year),
    set_name: named ? release : `${manufacturer} ${release}`.trim(),
    insert_name: BASE_SET.test(setName) || norm(setName) === norm(release) ? '' : setName,
    card_number: text(card.number),
    player: text(card.name),
    manufacturer,
    // Parallels are a beta there: only one it's sure of counts.
    ...(best?.name && best.confidence === 'High'
      ? { parallel: { name: best.name, print_run: best.numberedTo ?? null } }
      : {}),
  }
}

const MAX_OTHERS = 4
const isExact = (card: CatalogCard | undefined): card is CatalogCard => Boolean(card?.id && card.name && card.number)

/** What it saw, before it's compared with the AI's reading. */
export function readResponse(response: IdentifyResponse): CardSight {
  const detections = response.success === false ? [] : (response.detections ?? [])
  // Each photo is cut to one card; if another one shows at the edge, the closest to the camera is ours.
  const found = [...detections].sort((a, b) => (b.zIndex ?? 0) - (a.zIndex ?? 0))[0]
  const others = (found?.card?.suggestions ?? []).filter(isExact).slice(0, MAX_OTHERS).map(toMatch)
  if (!found || !isExact(found.card)) {
    return { kind: 'unknown', ...(others.length ? { others } : {}), note: 'CardSight couldn’t identify this card.' }
  }
  return { kind: 'unknown', confidence: found.confidence, match: toMatch(found.card), others, note: '' }
}

// ---- Compared with a reading ----

type Reading = Record<string, unknown> & { uncertain_fields?: string[] }

const words = (value: string) => value.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
/** Words two names of the same product may differ by. */
const LOOSE = new Set(
  'topps panini donruss series 1 2 one two base set edition baseball football basketball hockey soccer cards trading the'.split(' '),
)

/** Whether two set names can be the same product: whatever one says extra has to be explained elsewhere. */
function sameSet(reading: Reading, match: Match): boolean {
  const mine = words(text(reading.set_name))
  const theirs = words(match.set_name)
  if (mine.length === 0) return false
  // It may file "Bowman Chrome" prospects under release "Bowman", set "Chrome Prospects".
  const explained = new Set([...words(match.manufacturer), ...words(match.insert_name), ...words(text(reading.insert_name))])
  const extra = [...mine.filter((w) => !theirs.includes(w)), ...theirs.filter((w) => !mine.includes(w))]
  return extra.every((w) => LOOSE.has(w) || explained.has(w))
}

const number = (value: unknown) => norm(value).replace(/^0+(?=.)/, '')
/** "2023-24" and "2023" are the same season. */
const season = (value: unknown) => text(value).slice(0, 4)

function sameParallel(reading: Reading, theirs: NonNullable<Match['parallel']>): boolean {
  const [a, b] = [parallelWords(text(reading.parallel)), parallelWords(theirs.name)]
  if (!text(reading.parallel)) return false
  return a.length === 0 || b.length === 0 ? a.length === b.length : a.some((w) => b.includes(w))
}

const describe = (m: Match) =>
  [m.year, m.set_name, m.insert_name, `#${m.card_number}`, m.player].filter(Boolean).join(' ')

/** The same answer judged against a reading (the first one, then the second look's). */
export function compare(seen: CardSight, reading: Reading): CardSight {
  const { match } = seen
  // A low-confidence match is only a hint for the second look, not a vote.
  if (!match || seen.confidence === 'Low') return seen
  const fields: string[] = []
  if (!samePlayer(match.player, reading.player)) fields.push('player')
  if (season(match.year) !== season(reading.year)) fields.push('year')
  if (!sameSet(reading, match)) fields.push('set_name')
  if (number(match.card_number) !== number(reading.card_number)) fields.push('card_number')
  if (fields.length > 0) return { ...seen, kind: 'differs', fields, note: `CardSight says this is ${describe(match)}.` }

  const { parallel } = match
  // The number stamped on the card outranks a parallel recognized by its look.
  const stamped = typeof reading.print_run === 'number' ? reading.print_run : null
  const possible = parallel && (stamped === null || parallel.print_run === stamped)
  if (possible && !sameParallel(reading, parallel)) {
    const run = parallel.print_run ? ` /${parallel.print_run}` : ''
    return { ...seen, kind: 'differs', fields: ['parallel'], note: `CardSight says the parallel is ${parallel.name}${run}.` }
  }
  return { ...seen, kind: 'agrees', fields: [], note: 'CardSight identified the same card.' }
}

const CORE = ['player', 'year', 'set_name', 'card_number']

/**
 * A checked first reading with CardSight's vote: agreement settles the AI's doubts about which card it is
 * (unless the checklist objects); disagreement counts as a conflict, so the card gets a second look.
 */
export function withCardSight<R extends Reading & { check?: Check | null }>(
  reading: R,
  seen: CardSight | undefined,
): R & { cardsight?: CardSight } {
  if (!seen) return reading
  const cardsight = compare(seen, reading)
  if (reading.check?.kind === 'conflict') return { ...reading, cardsight }
  const unsure = reading.uncertain_fields ?? []
  if (cardsight.kind === 'agrees' && cardsight.confidence === 'High') {
    return { ...reading, cardsight, uncertain_fields: unsure.filter((f) => !CORE.includes(f)) }
  }
  if (cardsight.kind !== 'differs') return { ...reading, cardsight }
  return {
    ...reading,
    cardsight,
    check: asConflict(cardsight),
    uncertain_fields: [...new Set([...unsure, ...cardsight.fields!])],
  }
}

export const asConflict = (c: CardSight): Check => ({ kind: 'conflict', fields: c.fields ?? [], note: c.note, by: 'cardsight' })

/** Its candidates for the second look's prompt; "" when it had none. */
export function cardSightHint(seen: CardSight | undefined): string {
  const list = [...(seen?.match ? [seen.match] : []), ...(seen?.others ?? [])]
  if (list.length === 0) return ''
  const parallel = seen?.match?.parallel
  const run = parallel?.print_run ? ` /${parallel.print_run}` : ''
  return [
    'An image-matching service that compared the front with its own catalog suggests (it can be wrong, so go by what is printed on the card):',
    ...list.map((m, i) => `- ${describe(m)}${i === 0 && parallel ? `, parallel: ${parallel.name}${run}` : ''}`),
  ].join('\n')
}

/** Whether the second look was given any of CardSight's data, so its answer may rest on it. */
export const gaveHint = (seen: CardSight | undefined) => cardSightHint(seen) !== ''

// ---- Asking it ----

const IDENTIFY_URL = 'https://api.cardsight.ai/v1/identify/card'
const TIMEOUT_MS = 25_000
/** The free plan takes 4 requests a second. */
export const SPACING_MS = 300

/** TEMPORARY (cardsight_log): how a request went, without anything it said about the card. */
export type Trace = { outcome: string; details: Record<string, unknown> }

export function traceOf(response: IdentifyResponse): Trace {
  const cards = (response.detections ?? []).map((d) => ({
    confidence: d.confidence ?? null,
    match: isExact(d.card) ? 'card' : d.card && (d.card as { setId?: string }).setId ? 'set' : 'none',
    others: d.card?.suggestions?.length ?? 0,
  }))
  const outcome = cards.some((c) => c.match === 'card')
    ? 'matched'
    : cards.some((c) => c.match === 'set')
      ? 'set_only'
      : cards.length || response.detectedCount
        ? 'not_identified'
        : 'no_card'
  return {
    outcome,
    details: {
      success: response.success ?? null,
      detected: response.detectedCount ?? null,
      cards,
      messages: (response.messages ?? []).map((m) => String(m.message ?? '').slice(0, 200)),
    },
  }
}

const RANK = { High: 3, Medium: 2, Low: 1 }
const sureness = (seen: CardSight | null) =>
  !seen || seen.kind === 'skipped' ? -1 : seen.match ? (seen.confidence ? RANK[seen.confidence] : 1) : 0

/** It looked, but has no match or only a hint: worth trying with the other photo of the card. */
export const needsAnotherPhoto = (seen: CardSight | null) => sureness(seen) >= 0 && sureness(seen) < RANK.Medium

/** The surer of two answers about the same card; the first when they're as sure. */
export const surer = (first: CardSight | null, second: CardSight | null) => (sureness(second) > sureness(first) ? second : first)

const skipped = (note: string): CardSight => ({ kind: 'skipped', note })

/**
 * Sends one front photo, narrowed to a sport when it's known. Never throws: without an answer the card goes on with Claude's reading alone.
 * `stop` means the rest would fail the same way (bad key, monthly limit).
 */
export async function identify(photo: Blob, apiKey: string, segment: string | null = null): Promise<{ seen: CardSight; stop?: boolean; trace: Trace }> {
  const failed = (details: Record<string, unknown>): Trace => ({ outcome: 'failed', details })
  try {
    const response = await fetch(segment ? `${IDENTIFY_URL}/${segment}` : IDENTIFY_URL, {
      method: 'POST',
      headers: { 'X-API-Key': apiKey, 'Content-Type': photo.type || 'image/webp' },
      body: photo,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (response.ok) {
      const body = (await response.json()) as IdentifyResponse
      return { seen: readResponse(body), trace: traceOf(body) }
    }
    const trace = failed({ status: response.status, error: (await response.text().catch(() => '')).slice(0, 500) })
    if (response.status === 401 || response.status === 403) {
      return { seen: skipped('CardSight didn’t accept the API key, so it didn’t check this card.'), stop: true, trace }
    }
    if (response.status === 429 || response.status === 402) {
      return { seen: skipped('CardSight’s request limit was reached, so it didn’t check this card.'), stop: true, trace }
    }
    return { seen: skipped(`CardSight couldn’t check this card (error ${response.status}).`), trace }
  } catch (err) {
    return { seen: skipped('CardSight didn’t answer, so it didn’t check this card.'), trace: failed({ error: String(err).slice(0, 500) }) }
  }
}
