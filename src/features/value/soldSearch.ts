import type { Card } from '../../types/card'
import { cleanCardNumber } from '../cards/cardText'

type SearchCard = Pick<
  Card,
  | 'year' | 'set_name' | 'insert_name' | 'parallel' | 'variation' | 'player' | 'card_number'
  | 'print_run' | 'is_auto' | 'is_graded' | 'grade_company' | 'grade'
>

/** eBay's category for single sports cards. */
const SINGLES = '261328'
/** Keeps slabs out of a raw card's results: they sell for something else entirely. */
const NOT_GRADED = '-PSA -BGS -SGC -CGC'

/**
 * eBay's sold listings for a card: what it really went for, free and without an account. The words are the ones
 * sellers use; the serial itself (12/99) is left out, since every copy has its own. `wide` drops the insert, variation
 * and print run, for when the exact card has no sales.
 */
export function soldSearchUrl(card: SearchCard, { wide = false } = {}): string {
  const grade = card.is_graded ? [card.grade_company, card.grade].filter(Boolean).join(' ') : NOT_GRADED
  const run = card.print_run == null ? '' : card.print_run === 1 ? '1/1' : `/${card.print_run}`
  const words = [
    card.year,
    card.set_name,
    !wide && card.insert_name,
    card.parallel,
    !wide && card.variation,
    card.player,
    cleanCardNumber(card.card_number),
    !wide && run,
    card.is_auto && 'auto',
    grade,
  ]
  const query = new URLSearchParams({
    _nkw: words.filter(Boolean).join(' '),
    _sacat: SINGLES,
    LH_Sold: '1',
    LH_Complete: '1',
  })
  return `https://www.ebay.com/sch/i.html?${query}`
}
