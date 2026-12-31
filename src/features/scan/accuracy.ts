import type { CardInput } from '../../types/card'
import { standardTeam } from '../cards/teams'
import type { Json } from '../../lib/database.types'
import type { Extraction } from './extraction'
import { isClean } from './rapidReview'

/**
 * How well the AI reads cards, measured against what the collector saved. Each reviewed scan becomes one
 * row (public.scan_readings) naming the fields the AI got wrong, for the accuracy panel on More.
 */
const FIELDS = [
  'player',
  'year',
  'set_name',
  'insert_name',
  'parallel',
  'card_number',
  'sport',
  'team',
  'is_rookie',
  'is_first_bowman',
  'is_auto',
  'is_relic',
  'serial_number',
  'print_run',
  'is_graded',
  'grade_company',
  'grade',
  'cert_number',
] as const

/** Read off a slab’s label since 2026-12-30. */
const GRADING: readonly string[] = ['is_graded', 'grade_company', 'grade', 'cert_number']

type Values = Partial<Record<(typeof FIELDS)[number], unknown>>

/** Case, spacing, accents and punctuation are spelling, not mistakes; blank, null and missing are the same. */
const norm = (value: unknown) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[^\p{L}\p{N}]/gu, '')
    .toLowerCase()

function wrongFields(read: Values, saved: CardInput): string[] {
  // "Reds" is saved as "Cincinnati Reds": the app's spelling, not the AI's mistake.
  const team = (value: unknown) =>
    standardTeam(typeof value === 'string' ? value : '', { sport: saved.sport, year: saved.year, known: [] })
  // Readings from before 1st Bowman or the slab's label were asked for didn't get them wrong.
  const asked = FIELDS.filter(
    (f) =>
      (f !== 'is_first_bowman' || read[f] !== undefined) && (!GRADING.includes(f) || read.is_graded !== undefined),
  )
  return asked.filter((f) =>
    f === 'team' ? norm(team(read.team)) !== norm(team(saved.team)) : norm(read[f]) !== norm(saved[f]),
  )
}

export type ReadingRow = {
  model: string
  extraction: Extraction
  saved: Values
  first_wrong: string[]
  final_wrong: string[]
}

/**
 * The reading without CardSight's part: their terms allow only short-lived copies of their data, and no use of
 * it to measure recognition, so it goes no further than the review.
 */
function withoutCardSight(extraction: Extraction): Extraction {
  const e = { ...extraction }
  delete e.cardsight
  const own = (check: Extraction['check']) => (check?.by === 'cardsight' ? null : check)
  return {
    ...e,
    ...(e.check ? { check: own(e.check) } : {}),
    ...(e.lookup?.check ? { lookup: { ...e.lookup, check: own(e.lookup.check) } } : {}),
  }
}

/** The row to keep for a reviewed scan, or null when the AI never read it. */
export function readingRow(extraction: Extraction | null, saved: CardInput): ReadingRow | null {
  // A failed reading still has a model, but no fields to judge.
  if (!extraction?.model || extraction.player === undefined) return null
  return {
    model: extraction.model,
    extraction: withoutCardSight(extraction),
    saved: Object.fromEntries(FIELDS.map((f) => [f, saved[f] ?? null])),
    first_wrong: wrongFields(extraction, saved),
    final_wrong: wrongFields({ ...extraction, ...extraction.lookup?.fields }, saved),
  }
}

export type ModelAccuracy = {
  model: string
  cards: number
  /** Cards that came up for review with every field right, and those right from the first reading. */
  right: number
  rightFirst: number
  /** The fields corrected most often, worst first. */
  worst: { field: string; count: number }[]
}

const WORST_SHOWN = 3

/** Accuracy per model, most used first. */
export function accuracyByModel(rows: Pick<ReadingRow, 'model' | 'first_wrong' | 'final_wrong'>[]): ModelAccuracy[] {
  const byModel = new Map<string, typeof rows>()
  for (const row of rows) byModel.set(row.model, [...(byModel.get(row.model) ?? []), row])
  return [...byModel]
    .map(([model, list]) => {
      const counts = new Map<string, number>()
      for (const field of list.flatMap((r) => r.final_wrong)) counts.set(field, (counts.get(field) ?? 0) + 1)
      return {
        model,
        cards: list.length,
        right: list.filter((r) => r.final_wrong.length === 0).length,
        rightFirst: list.filter((r) => r.first_wrong.length === 0).length,
        worst: [...counts]
          .map(([field, count]) => ({ field, count }))
          .sort((a, b) => b.count - a.count)
          .slice(0, WORST_SHOWN),
      }
    })
    .sort((a, b) => b.cards - a.cards)
}

/** Of the cards the AI had no doubt about (the ones the review sheet offers), how many were right as read. */
export function cleanAccuracy(rows: { extraction: Json; final_wrong: string[] }[]): { cards: number; right: number } {
  const clean = rows.filter((r) => isClean({ status: 'ready', extraction: r.extraction }))
  return { cards: clean.length, right: clean.filter((r) => r.final_wrong.length === 0).length }
}
