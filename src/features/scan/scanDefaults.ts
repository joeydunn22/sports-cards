import type { CardScan } from '../../types/card'
import { emptyCardForm, stickyForm, type CardFormValues } from '../cards/cardSchema'
import { getLastSport } from '../cards/suggestions'
import { standardTeam } from '../cards/teams'
import { asExtraction, extractionToForm } from './extraction'
import { stackValues } from './stack'

const LAST_VALUES_KEY = 'sports-cards:last-scan-values'

/**
 * Starting values for reviewing a scan: the AI's reading on top of the year, set, insert and sport
 * carried over from the last saved scan (like "Save & add another"), since a batch is usually one set, or from
 * what the collector said about the stack.
 */
export function scanFormValues(scan: CardScan): CardFormValues {
  const extraction = asExtraction(scan.extraction)
  const base = { ...carriedOver(), ...stackValues(scan.stack) }
  // While the checklist search runs, the first reading is already worth showing.
  const read = scan.status === 'ready' || scan.status === 'looking_up'
  return extraction && read ? extractionToForm(extraction, base) : base
}

/**
 * What a scan saves as when reviewed: the starting values with the AI's team spelled the way the
 * collection spells it ("Reds" is "Cincinnati Reds"). The review form and the rapid review deck share it,
 * so saving from either gives the same card.
 */
export function reviewValues(scan: CardScan, knownTeams: string[] = []): CardFormValues {
  const values = scanFormValues(scan)
  return { ...values, team: standardTeam(values.team, { ...values, known: knownTeams }) }
}

/** Answers given in the quick review, per scan. */
export type DeckEdits = Record<string, Partial<CardFormValues>>
export const DECK_EDITS_KEY = 'sports-cards:deck-edits'

/** What was answered in the quick review for this card, so opening its form doesn't lose it. */
export function deckEdits(id: string): Partial<CardFormValues> {
  try {
    return (JSON.parse(sessionStorage.getItem(DECK_EDITS_KEY) ?? '{}') as DeckEdits)[id] ?? {}
  } catch {
    return {}
  }
}

function carriedOver(): CardFormValues {
  try {
    const stored = sessionStorage.getItem(LAST_VALUES_KEY)
    if (stored) return stickyForm({ ...emptyCardForm, ...(JSON.parse(stored) as Partial<CardFormValues>) })
  } catch {
    // Storage unavailable or corrupt: fall through to blank values.
  }
  return { ...emptyCardForm, sport: getLastSport() }
}

export function rememberScanValues(values: CardFormValues) {
  try {
    sessionStorage.setItem(LAST_VALUES_KEY, JSON.stringify(values))
  } catch {
    // Not critical: the next card just starts blank.
  }
}
