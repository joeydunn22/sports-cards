import { formatSerial } from '../../lib/format'
import type { Card } from '../../types/card'

type TitleFields = Partial<Pick<
  Card,
  | 'year'
  | 'set_name'
  | 'insert_name'
  | 'parallel'
  | 'variation'
  | 'player'
  | 'card_number'
  | 'serial_number'
  | 'print_run'
  | 'is_rookie'
  | 'is_first_bowman'
  | 'is_auto'
  | 'is_relic'
  | 'is_graded'
  | 'grade_company'
  | 'grade'
>>

/** Strips a leading "#" so "#12" and "12" display the same. */
export function cleanCardNumber(cardNumber: string): string {
  return cardNumber.trim().replace(/^#\s*/, '')
}

/** An insert named for its memorabilia ("Rookie Patch", "Relics") already says it. */
const RELIC_WORD = /(relics?|patch(es)?|jerseys?|memorabilia)/i

/** The pieces of a card's title, in hobby order; empty ones are blank. */
export function titleParts(card: TitleFields) {
  return {
    year: card.year,
    set: card.set_name,
    insert: card.insert_name,
    parallel: card.parallel,
    variation: card.variation,
    player: card.player,
    number: card.card_number && `#${cleanCardNumber(card.card_number)}`,
    serial: formatSerial(card.serial_number, card.print_run),
    rookie: card.is_rookie && 'RC',
    firstBowman: card.is_first_bowman && '1st Bowman',
    auto: card.is_auto && 'Auto',
    relic: card.is_relic && !RELIC_WORD.test(card.insert_name ?? '') && 'Relic',
    grade: card.is_graded ? [card.grade_company, card.grade].filter(Boolean).join(' ') : '',
  } as Partial<Record<TitlePart, string | null | undefined | false>>
}
export type TitlePart =
  | 'year' | 'set' | 'insert' | 'parallel' | 'variation' | 'player' | 'number' | 'serial'
  | 'rookie' | 'firstBowman' | 'auto' | 'relic' | 'grade'

/** e.g. "2023 Topps Finest Red Refractor Shohei Ohtani #12 3/5 Auto PSA 10" */
export function cardTitle(card: TitleFields): string {
  return Object.values(titleParts(card)).filter(Boolean).join(' ')
}

const PARALLEL_WORD =
  /\b(refractor|silver|gold|red|blue|green|orange|purple|black|pink|yellow|wave|mojo|shimmer|holo)\b/i

/**
 * Soft check that a parallel hasn't leaked into the Set field.
 * Non-blocking: some real sets contain these words (e.g. Topps Gold Label).
 */
export function setNameWarning(setName: string): string | null {
  const match = setName.match(PARALLEL_WORD)
  if (!match) return null
  return `"${match[0]}" looks like a parallel. Colors and finishes go in Parallel; Set is just the product (e.g. Topps Finest).`
}
