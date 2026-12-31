import type { Card } from '../../types/card'
import { isSold } from '../cards/collection'

/** What a row is worth: the estimate is for one copy. */
export const worth = (card: Card) => (card.estimated_value ?? 0) * card.quantity

export type ValueSummary = {
  total: number
  /** Rows with and without an estimate. */
  valued: number
  unvalued: Card[]
  bySport: { sport: string; total: number; cards: number }[]
  top: Card[]
}

const TOP = 10

/** The cards most likely to be worth something: graded, then autos, then numbered (scarcest first), then the rest. */
function promise(card: Card): number {
  if (card.is_graded) return 0
  if (card.is_auto) return 1
  if (card.print_run != null) return 2 + Math.min(card.print_run, 9999) / 10_000
  if (card.variation || card.is_relic) return 3
  if (card.is_rookie || card.is_first_bowman) return 4
  return 5
}

/** The collection's value from the estimates entered so far. Sold cards don't count. */
export function summarizeValue(cards: Card[]): ValueSummary {
  const owned = cards.filter((c) => !isSold(c))
  const valued = owned.filter((c) => c.estimated_value != null)
  const sports = new Map<string, { sport: string; total: number; cards: number }>()
  for (const card of valued) {
    const key = card.sport.trim().toLowerCase()
    const row = sports.get(key) ?? { sport: card.sport.trim(), total: 0, cards: 0 }
    sports.set(key, { ...row, total: row.total + worth(card), cards: row.cards + 1 })
  }
  return {
    total: valued.reduce((sum, c) => sum + worth(c), 0),
    valued: valued.length,
    unvalued: owned.filter((c) => c.estimated_value == null).sort((a, b) => promise(a) - promise(b)),
    bySport: [...sports.values()].sort((a, b) => b.total - a.total),
    top: [...valued].sort((a, b) => worth(b) - worth(a)).slice(0, TOP),
  }
}

export const money = (n: number) =>
  n.toLocaleString(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: n >= 1000 ? 0 : 2 })
