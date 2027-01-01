import type { Card } from '../../types/card'
import { isSold } from './collection'
import { sameIdentity } from './duplicates'

/**
 * Every copy of a card is a row of its own, so it has its own photos, value and sale. The collection shows
 * plain copies as one entry with a count. Pure, so it's unit tested.
 */

/** Two rows nothing tells apart but the photos. Graded, serial-numbered and sold cards always stand alone. */
function isCopyOf(a: Card, b: Card): boolean {
  if (a.id === b.id) return true
  if ([a, b].some((c) => c.is_graded || c.serial_number != null || isSold(c))) return false
  // A difference here is another card, or a misreading that should stay in sight.
  return a.is_auto === b.is_auto && a.is_relic === b.is_relic && a.print_run === b.print_run && sameIdentity(a, b)
}

/** All the copies owned of a card, itself included, the first one added first. */
export function copiesOf(card: Card, cards: Card[]): Card[] {
  return cards
    .filter((c) => isCopyOf(card, c))
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
}

export const countCopies = (copies: Card[]) => copies.reduce((sum, c) => sum + c.quantity, 0)

/**
 * One entry per card, in the order given: the first copy with a photo stands for all, with the total quantity
 * and the date the last one was added.
 */
export function groupCopies(cards: Card[]): Card[] {
  const entries: Card[][] = []
  // Only rows with the same card number can be copies; punctuation in it doesn't count.
  const byNumber = new Map<string, Card[][]>()
  for (const card of cards) {
    const key = card.card_number.toLowerCase().replace(/[^a-z0-9]/g, '')
    const near = byNumber.get(key) ?? []
    const entry = near.find(([first]) => isCopyOf(first, card))
    if (entry) {
      entry.push(card)
      continue
    }
    const added = [card]
    entries.push(added)
    byNumber.set(key, [...near, added])
  }
  return entries.map((copies) => {
    if (copies.length === 1) return copies[0]
    const lead = copies.find((c) => c.front_image_path) ?? copies[0]
    const created_at = copies.reduce((last, c) => (c.created_at > last ? c.created_at : last), lead.created_at)
    return { ...lead, quantity: countCopies(copies), created_at }
  })
}
