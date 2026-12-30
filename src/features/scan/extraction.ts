import type { Json } from '../../lib/database.types'
import type { CardScan } from '../../types/card'
import type { CardFormValues } from '../cards/cardSchema'

type Usage = {
  input_tokens?: number
  output_tokens?: number
  cache_creation_input_tokens?: number | null
  cache_read_input_tokens?: number | null
}

/** The fields the AI reads off a card. */
type Reading = {
  player?: string
  year?: string
  set_name?: string
  insert_name?: string
  parallel?: string
  card_number?: string
  sport?: string
  team?: string
  is_rookie?: boolean
  /** Missing on readings from before 1st Bowman was read. */
  is_first_bowman?: boolean
  is_auto?: boolean
  is_relic?: boolean
  /** Readings from before Patch merged into Relic. */
  is_patch?: boolean
  serial_number?: number | null
  print_run?: number | null
  /** From a slab's label. Missing on readings from before 2026-12-30. */
  is_graded?: boolean
  grade_company?: string
  grade?: string
  cert_number?: string
}

/** The card against its set's checklist and parallel list (see supabase/functions/scan-cards/verify.ts). */
export type Check = { kind: 'confirmed' | 'conflict'; fields: string[]; note: string; by?: 'cardsight' }

/** What CardSight, a second identifier, made of the photo (see supabase/functions/scan-cards/cardsight.ts). */
export type CardSight = {
  kind: 'agrees' | 'differs' | 'unknown' | 'skipped'
  fields?: string[]
  note: string
}

/** The checklist search pass, when the first reading had a doubt a checklist could settle. */
export type Lookup = {
  fields?: Reading
  changed?: string[]
  confirmed?: string[]
  still_uncertain?: string[]
  sources?: { url: string; title?: string }[]
  notes?: string
  /** Settled from the checklist cache instead of a web search (free). */
  cached?: 'collection' | 'search' | 'cardpedia'
  /** The second look's answer against the set's checklist. */
  check?: Check | null
  /** Set when the search didn't run or didn't finish; the first reading stands. */
  error?: string
  model?: string
  usage?: Usage
  searches?: number
}

/** What the server decided after the first reading (see supabase/functions/scan-cards/triage.ts). */
export type Triage = 'ready' | 'lookup' | 'retake' | 'unidentified'

/** What the scan-cards Edge Function stores in card_scans.extraction (see supabase/functions/scan-cards). */
export type Extraction = Reading & {
  inferred_fields?: string[]
  uncertain_fields?: string[]
  needs_lookup?: boolean
  retake?: string
  notes?: string
  model?: string
  usage?: Usage
  triage?: Triage
  lookup?: Lookup
  /** The first reading against the set's checklist. */
  check?: Check | null
  /** Compared with the reading as it stands. Dropped once the card is reviewed. */
  cardsight?: CardSight
  /** The code printed on the back, "?" for digits that couldn't be read. */
  back_code?: string
  /** The grading label, word for word. */
  slab_label?: string
  /** Set when the label doesn't name the parallel (see supabase/functions/scan-cards/slabLabel.ts). */
  label_note?: string
  /** A variation the card or its slab names. */
  variation?: string
  /** What makes the AI suspect a short print. */
  variation_hint?: string
  /** The back code against its set's list (see supabase/functions/scan-cards/backCode.ts). */
  back?: { kind: 'variation' | 'maybe' | 'regular' | 'unchecked'; code: string; name?: string; note: string; source_url?: string } | null
  /** What the set's parallel list said about the parallel (see supabase/functions/scan-cards/rainbow.ts). */
  rainbow?: { kind: 'settled' | 'conflict' | 'choices'; was?: string; note: string }
}

export function asExtraction(value: Json | null): Extraction | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Extraction) : null
}

const MEMORABILIA = /\b(relics?|patch(es)?|memorabilia|swatch(es)?|materials?|game[- ](used|worn)|jerseys?(?! numbers?\b))\b/i
/** Patches made for the card rather than worn by anyone: the name alone doesn't settle those. */
const MADE_FOR_THE_CARD = /\b(manufactured|commemorative)\b/i

/**
 * The AI doubted or guessed Relic, but the card's own name says it holds memorabilia ("Triple Threads
 * Patches"), so there's nothing to ask. A Relic answer the AI was sure of is left alone, and a doubt
 * about the name itself still shows on that field.
 */
function relicByName(e: Extraction): boolean {
  const lookup = e.lookup?.fields ? e.lookup : null
  const doubts = [...(e.inferred_fields ?? []), ...((lookup ? lookup.still_uncertain : e.uncertain_fields) ?? [])]
  if (!doubts.includes('is_relic')) return false
  const card = { ...e, ...lookup?.fields }
  const name = [card.set_name, card.insert_name, card.parallel].join(' ')
  return MEMORABILIA.test(name) && !MADE_FOR_THE_CARD.test(name)
}

const TEXT_FIELDS = ['player', 'year', 'set_name', 'insert_name', 'parallel', 'card_number', 'sport', 'team'] as const
const FLAG_FIELDS = ['is_rookie', 'is_first_bowman', 'is_auto', 'is_relic', 'is_graded'] as const
const GRADING_FIELDS = ['grade_company', 'grade', 'cert_number'] as const

/** The AI's reading as form values. Anything it didn't return keeps the fallback value. */
export function extractionToForm(extraction: Extraction, fallback: CardFormValues): CardFormValues {
  // Where the checklist search settled a field, its answer wins.
  const e = { ...extraction, ...extraction.lookup?.fields }
  const values = { ...fallback }
  for (const field of TEXT_FIELDS) {
    const v = e[field]
    if (typeof v === 'string' && (v.trim() || field === 'insert_name' || field === 'parallel')) values[field] = v.trim()
  }
  for (const field of FLAG_FIELDS) {
    if (typeof e[field] === 'boolean') values[field] = e[field]
  }
  if (e.is_graded) for (const field of GRADING_FIELDS) values[field] = e[field]?.trim() ?? ''
  values.variation = variationOf(extraction)
  if (e.is_patch || relicByName(extraction)) values.is_relic = true
  if (e.serial_number !== undefined) values.serial_number = e.serial_number == null ? '' : String(e.serial_number)
  if (e.print_run !== undefined) values.print_run = e.print_run == null ? '' : String(e.print_run)
  return values
}

/** The short print this card is: by the code on its back, or named on the card itself. */
function variationOf(e: Extraction): string {
  return (e.back?.kind === 'variation' ? e.back.name : '') || e.variation?.trim() || ''
}

/** Why a card may be a short print, for the Variation field; undefined for a regular card. */
function variationNote(e: Extraction): string | undefined {
  if (e.back?.kind === 'variation' || e.back?.kind === 'maybe') return e.back.note
  if (e.variation?.trim()) return 'Named on the card or its label. Check it.'
  // The regular card's code outweighs an unusual photo.
  if (e.back?.kind === 'regular' || !e.variation_hint?.trim()) return undefined
  return `Possible short print, compare it with the regular card: ${e.variation_hint.trim()}`
}

/** The AI found no serial number and had no doubt about it (after any checklist search). */
export function readUnnumbered(extraction: Extraction): boolean {
  const e = { ...extraction, ...extraction.lookup?.fields }
  const doubts = [...(extraction.uncertain_fields ?? []), ...(extraction.lookup?.still_uncertain ?? [])]
  return e.print_run === null && !doubts.some((f) => f === 'print_run' || f === 'serial_number')
}

/** The check that applies to the card as shown: the second look's, once there is one. */
export function currentCheck(e: Extraction): Check | null {
  return (e.lookup?.fields ? e.lookup.check : e.check) ?? null
}

/** The whole reason sits above the form (and in the inbox), so several fields don't each repeat it. */
const conflictNote = (check: Check) =>
  check.fields.length === 1
    ? check.note
    : check.by === 'cardsight'
      ? 'CardSight sees a different card. Check it.'
      : 'Doesn’t match the set’s checklist. Check it.'

export type FieldNotes = Partial<Record<keyof CardFormValues, string>>

const LABELS: Record<string, string> = {
  player: 'Player',
  year: 'Year',
  set_name: 'Set',
  insert_name: 'Insert',
  parallel: 'Parallel',
  variation: 'Variation',
  card_number: 'Card #',
  sport: 'Sport',
  team: 'Team',
  is_rookie: 'RC',
  is_first_bowman: '1st Bowman',
  is_auto: 'Auto',
  is_relic: 'Relic',
  serial_number: 'Serial',
  print_run: 'Print run',
  is_graded: 'Graded',
  grade_company: 'Grading company',
  grade: 'Grade',
  cert_number: 'Cert #',
}

export const fieldLabel = (field: string) => LABELS[field] ?? field

function shown(value: unknown): string {
  if (value === true) return 'yes'
  if (value === false) return 'no'
  if (value == null || value === '') return 'blank'
  return `“${String(value)}”`
}

/** Per-field flags shown under the form inputs so the collector knows what to double-check. */
export function fieldNotes(e: Extraction): FieldNotes {
  const notes = allNotes(e)
  if (relicByName(e)) delete notes.is_relic
  const variation = variationNote(e)
  if (variation) notes.variation = variation
  return notes
}

function allNotes(e: Extraction): FieldNotes {
  const notes: FieldNotes = {}
  const note = (field: string, text: string) => (notes[field as keyof CardFormValues] = text)
  const lookup = e.lookup?.fields ? e.lookup : null
  const check = currentCheck(e)
  const confirmed = [...(lookup?.confirmed ?? []), ...(check?.kind === 'confirmed' ? check.fields : [])]
  for (const field of e.inferred_fields ?? []) {
    if (!confirmed.includes(field)) note(field, 'AI guessed this (not printed clearly). Check it.')
  }
  // The second look overruled CardSight with a source; its view is still worth a glance.
  if (e.cardsight?.kind === 'differs' && check?.kind !== 'conflict') {
    for (const field of e.cardsight.fields ?? []) note(field, e.cardsight.note)
  }
  const rainbow = e.rainbow
    ? e.rainbow.kind === 'settled'
      ? `From the set’s parallel list: ${e.rainbow.note}${e.rainbow.was ? ` (first read as “${e.rainbow.was}”)` : ''}`
      : e.rainbow.note
    : null
  if (!lookup) {
    for (const field of e.uncertain_fields ?? []) note(field, 'AI isn’t sure about this. Check it.')
    if (e.label_note) note('parallel', e.label_note)
    if (rainbow) note('parallel', rainbow)
    if (check?.kind === 'conflict') for (const field of check.fields) note(field, conflictNote(check))
    return notes
  }
  for (const field of lookup.still_uncertain ?? []) note(field, 'The checklist search didn’t settle this. Check it.')
  for (const field of lookup.changed ?? []) {
    note(field, `Corrected by the checklist search (first read as ${shown(e[field as keyof Reading])}).`)
  }
  if (rainbow && !notes.parallel) note('parallel', rainbow)
  if (check?.kind === 'conflict') for (const field of check.fields) note(field, conflictNote(check))
  return notes
}

/** The fields that identify a card; doubt about these is worth the collector's attention first. */
const CORE_FIELDS = ['player', 'year', 'set_name', 'card_number']

/**
 * Inbox sections. "needs-you" is for cards the AI couldn't settle: something the photo hides, a card it
 * couldn't identify, one that doesn't match its set's checklist or that CardSight sees differently, or a second look that left the card's
 * identity open. They already had their one try and go to the collector instead.
 */
export type InboxSection = 'unread' | 'reading' | 'needs-you' | 'ready'

/** The set's checklist or CardSight disagrees about which card this is. An unlisted parallel only gets its amber note. */
function coreConflict(e: Extraction): Check | null {
  const check = currentCheck(e)
  return check?.kind === 'conflict' && check.fields.some((f) => CORE_FIELDS.includes(f)) ? check : null
}

const SERIAL_FIELDS = ['serial_number', 'print_run']

/** The photo hid something, and the second look (if there was one) didn't make up for it. */
function hiddenByPhoto(e: Extraction): boolean {
  if (e.triage !== 'retake' && !e.retake?.trim()) return false
  if (!e.lookup?.fields) return true
  return (e.lookup.still_uncertain ?? []).some((f) => CORE_FIELDS.includes(f) || SERIAL_FIELDS.includes(f))
}

export function inboxSection(scan: Pick<CardScan, 'status' | 'extraction'>): InboxSection {
  if (scan.status === 'pending') return 'unread'
  if (scan.status === 'processing' || scan.status === 'looking_up') return 'reading'
  const e = asExtraction(scan.extraction)
  if (scan.status !== 'ready' || !e) return 'needs-you'
  if (coreConflict(e) || hiddenByPhoto(e)) return 'needs-you'
  if (e.triage === 'unidentified' && !e.lookup?.fields) return 'needs-you'
  if (e.lookup?.still_uncertain?.some((f) => CORE_FIELDS.includes(f))) return 'needs-you'
  return 'ready'
}

const SECTION_ORDER: InboxSection[] = ['ready', 'needs-you', 'reading', 'unread']

/** Inbox order: ready cards first (quick to save), then the ones that need the collector. Stable within a section. */
export function sortForReview<T extends Pick<CardScan, 'status' | 'extraction'>>(scans: T[]): T[] {
  return scans
    .map((scan, index) => ({ scan, index, rank: SECTION_ORDER.indexOf(inboxSection(scan)) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((x) => x.scan)
}

/** One line on why a card is waiting on the collector, for the inbox list. */
export function needsYouReason(scan: Pick<CardScan, 'status' | 'extraction'>): string {
  const e = asExtraction(scan.extraction)
  if (scan.status === 'failed' || !e) return 'Couldn’t read: fill in by hand'
  if (hiddenByPhoto(e)) {
    const hidden = e.lookup?.fields ? e.lookup.still_uncertain : e.uncertain_fields
    return hidden?.length ? `Hard to see: ${hidden.map(fieldLabel).join(', ')}` : 'Hard to see in the photo'
  }
  const conflict = coreConflict(e)
  if (conflict) return conflict.note
  if (e.triage === 'unidentified' && !e.lookup?.fields) return 'AI couldn’t identify it'
  const open = (e.lookup?.still_uncertain ?? []).filter((f) => CORE_FIELDS.includes(f))
  return `Checklist didn’t settle: ${open.map(fieldLabel).join(', ')}`
}

/** Batch prices in dollars per million tokens (half the standard rate). */
const BATCH_PRICES: { prefix: string; label: string; input: number; output: number }[] = [
  { prefix: 'claude-sonnet-5-6', label: 'Sonnet 5.6', input: 1, output: 5 },
  { prefix: 'claude-opus-5-6', label: 'Opus 5.6', input: 2, output: 10 },
  { prefix: 'claude-sonnet-5-5', label: 'Sonnet 5.5', input: 1, output: 5 },
  { prefix: 'claude-opus-5-5', label: 'Opus 5.5', input: 2, output: 10 },
  { prefix: 'claude-haiku-4-5', label: 'Haiku 4.5', input: 0.5, output: 2.5 },
]

/** Web search is billed per search, on top of tokens. */
const SEARCH_DOLLARS = 0.01

function tokenDollars(model: string | undefined, u: Usage | undefined): number | null {
  const price = BATCH_PRICES.find((p) => model?.startsWith(p.prefix))
  if (!price || !u) return null
  const input =
    (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) * 1.25 + (u.cache_read_input_tokens ?? 0) * 0.1
  return (input * price.input + (u.output_tokens ?? 0) * price.output) / 1_000_000
}

/** Roughly what reading this card cost (with its checklist search, if any), in dollars, or null if unknown. */
export function extractionCost(e: Extraction): { dollars: number; model: string } | null {
  const reading = tokenDollars(e.model, e.usage)
  if (reading == null) return null
  const lookup = e.lookup
    ? (tokenDollars(e.lookup.model, e.lookup.usage) ?? 0) + (e.lookup.searches ?? 0) * SEARCH_DOLLARS
    : 0
  const label = BATCH_PRICES.find((p) => e.model?.startsWith(p.prefix))!.label
  return { dollars: reading + lookup, model: label }
}
