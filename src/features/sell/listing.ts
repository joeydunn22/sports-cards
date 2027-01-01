import { formatSerial } from '../../lib/format'
import type { Card, CardInput } from '../../types/card'
import { cleanCardNumber, titleParts, type TitlePart } from '../cards/cardText'

/** What an eBay listing needs from a card. Pure, so it's unit tested. */

export const EBAY_TITLE_MAX = 80

/** Left out first when a title is too long. The rest (year, set, parallel, player, auto, grade) says which card it is. */
const SPARE: TitlePart[] = ['relic', 'rookie', 'firstBowman', 'variation', 'insert', 'serial', 'number']

/** The card's title in at most 80 characters, losing what a buyer misses least. */
export function ebayTitle(card: Parameters<typeof titleParts>[0]): string {
  const parts = titleParts(card)
  const text = () => Object.values(parts).filter(Boolean).join(' ')
  // "Prospect Autographs ... Auto" says it twice.
  if (text().length > EBAY_TITLE_MAX && /auto/i.test(card.insert_name ?? '')) parts.auto = ''
  for (const part of SPARE) {
    if (text().length <= EBAY_TITLE_MAX) break
    parts[part] = ''
    if (part === 'insert' && card.is_auto) parts.auto = 'Auto'
  }
  const title = text()
  if (title.length <= EBAY_TITLE_MAX) return title
  return title.slice(0, EBAY_TITLE_MAX + 1).replace(/\s+\S*$/, '').slice(0, EBAY_TITLE_MAX)
}

/** The card's facts, one per line; nothing the card doesn't say. */
export function ebayDescription(card: Card): string {
  const grade = [card.grade_company, card.grade].filter(Boolean).join(' ')
  const extras = [card.is_rookie && 'Rookie card', card.is_first_bowman && '1st Bowman', card.is_auto && 'Autograph', card.is_relic && 'Relic']
  const rows: [string, string | null | undefined][] = [
    ['Player', card.player],
    ['Team', card.team],
    ['Year', card.year],
    ['Set', card.set_name],
    ['Insert', card.insert_name],
    ['Parallel', card.parallel],
    ['Variation', card.variation],
    ['Card number', cleanCardNumber(card.card_number)],
    ['Numbered', formatSerial(card.serial_number, card.print_run)],
    ['Features', extras.filter(Boolean).join(', ')],
    ['Grade', card.is_graded ? grade || 'Graded' : null],
    ['Cert number', card.is_graded ? card.cert_number : null],
    ['Condition', card.is_graded ? null : card.raw_condition],
  ]
  return rows.filter(([, v]) => v).map(([label, v]) => `${label}: ${v}`).join('\n')
}

export type Sale = { sold_price: number | null; sold_date: string }

/**
 * Selling one of several copies: the sold one becomes a row of its own. Without the photos, which stay with the
 * copies still owned: two rows sharing a photo would lose it when either is deleted.
 */
export function soldCopy(card: Card, sale: Sale): CardInput {
  const copy: Partial<Card> = { ...card, ...sale, quantity: 1, front_image_path: null, back_image_path: null, photos_checked_at: null }
  delete copy.id
  delete copy.user_id
  delete copy.created_at
  delete copy.updated_at
  return copy as CardInput
}
