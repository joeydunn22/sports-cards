/**
 * What happens to a card after the AI's first reading and the check against its set's checklist. Pure, so
 * the rules are unit tested (see triage.test.ts, run by Vitest from the app).
 *
 * - ready: confident enough to review as is.
 * - lookup: a second look, with a shortlist from the card database and web search: the checklist or
 *   CardSight disagrees with the reading, or part of the card's identity is in doubt.
 * - retake: the AI said the photo hides something a second look can't recover (a serial number, say).
 * - unidentified: not even the player was read, so there's nothing to look it up by.
 *
 * Photos are taken in everyday conditions, so a poor photo alone doesn't stop a card: while there's
 * something to go on, it gets its second look. A card gets at most one. Whatever that leaves unsettled
 * goes to the collector, never back.
 */
import type { Check } from './verify.ts'

export type Triage = 'ready' | 'lookup' | 'retake' | 'unidentified'

export const CORE_FIELDS = ['player', 'year', 'set_name', 'card_number'] as const

type Reading = {
  uncertain_fields?: string[]
  inferred_fields?: string[]
  needs_lookup?: boolean
  retake?: string
  cardsight?: { kind: string }
}

/** Something solid to look the card up by: the player, or a spot on a known checklist. */
function searchable(unsure: Set<string>): boolean {
  const known = (f: string) => !unsure.has(f)
  return known('player') || (known('set_name') && known('year') && known('card_number'))
}

export function triage(reading: Reading, check: Check | null = null): Triage {
  if (check?.kind === 'conflict') return 'lookup'
  const unsure = new Set(reading.uncertain_fields ?? [])
  const retake = Boolean(reading.retake?.trim())
  if (!searchable(unsure)) return retake ? 'retake' : 'unidentified'
  if (CORE_FIELDS.some((f) => unsure.has(f))) return 'lookup'
  if (retake) return 'retake'
  // A year or set worked out from the design is a guess until a checklist or CardSight agrees.
  const guessed = (reading.inferred_fields ?? []).some((f) => f === 'year' || f === 'set_name')
  if (guessed && check?.kind !== 'confirmed' && reading.cardsight?.kind !== 'agrees') return 'lookup'
  return reading.needs_lookup ? 'lookup' : 'ready'
}
