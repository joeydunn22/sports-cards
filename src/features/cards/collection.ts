import { isGlarePhoto } from '../../lib/photos'
import type { Card } from '../../types/card'
import { setKey } from '../sets/setIndex'
import { searchCards, type SearchResult } from './cardSearch'
import { nameKey } from './nameMatch'

export const FILTER_FIELDS = ['sport', 'year', 'set_name', 'insert_name', 'parallel', 'team', 'player'] as const
export type FilterField = (typeof FILTER_FIELDS)[number]

export const FLAG_FILTERS = {
  is_rookie: 'RC',
  is_first_bowman: '1st Bowman',
  is_auto: 'Auto',
  is_relic: 'Relic',
  is_graded: 'Graded',
  variation: 'Variation / SP',
  numbered: 'Numbered',
  glare: 'Needs better photo',
  no_photo: 'No photo yet',
} as const
export type FlagFilter = keyof typeof FLAG_FILTERS

/** Picked together, these show cards with either one: rookies and 1st Bowmans in one list. Other flags must all fit. */
const EITHER: FlagFilter[] = ['is_rookie', 'is_first_bowman']

export type Ownership = 'owned' | 'sold' | 'all'

export type CardFilters = {
  search: string
  fields: Partial<Record<FilterField, string>>
  flags: FlagFilter[]
  ownership: Ownership
}

export const emptyFilters: CardFilters = { search: '', fields: {}, flags: [], ownership: 'owned' }

export function isSold(card: Card): boolean {
  return card.sold_date != null || card.sold_price != null
}

function hasFlag(card: Card, flag: FlagFilter): boolean {
  if (flag === 'variation') return Boolean(card.variation)
  if (flag === 'numbered') return card.print_run != null
  if (flag === 'glare') return [card.front_image_path, card.back_image_path].some((path) => path && isGlarePhoto(path))
  if (flag === 'no_photo') return !card.front_image_path && !card.back_image_path
  return card[flag]
}

/** The cards that pass the filters; with a search, the closest matches first. */
export function filterCards(
  cards: Card[],
  filters: CardFilters,
  found: SearchResult | null = searchCards(cards, filters.search),
): Card[] {
  // A filter saved before a flag was retired (Patch) is ignored.
  const flags = filters.flags.filter((flag) => flag in FLAG_FILTERS)
  const either = flags.filter((flag) => EITHER.includes(flag))
  const all = flags.filter((flag) => !EITHER.includes(flag))
  const fieldEntries = Object.entries(filters.fields).filter(([, value]) => value) as [FilterField, string][]

  const matches = cards.filter((card) => {
    if (found && !found.scores.has(card.id)) return false
    if (filters.ownership === 'owned' && isSold(card)) return false
    if (filters.ownership === 'sold' && !isSold(card)) return false
    for (const [field, value] of fieldEntries) {
      if ((card[field] ?? '').toLowerCase() !== value.toLowerCase()) return false
    }
    if (either.length && !either.some((flag) => hasFlag(card, flag))) return false
    return all.every((flag) => hasFlag(card, flag))
  })
  return found ? matches.sort((a, b) => found.scores.get(a.id)! - found.scores.get(b.id)!) : matches
}

export function countActiveFilters(filters: CardFilters): number {
  return (
    Object.values(filters.fields).filter(Boolean).length +
    filters.flags.length +
    (filters.ownership === 'owned' ? 0 : 1)
  )
}

/** Unique non-empty values of a text field, case-insensitive, first spelling wins. */
export function distinctValues(cards: Card[], field: FilterField | 'variation' | 'grade_company' | 'raw_condition'): string[] {
  const seen = new Map<string, string>()
  for (const card of cards) {
    const value = card[field]?.trim()
    if (value && !seen.has(value.toLowerCase())) seen.set(value.toLowerCase(), value)
  }
  const values = [...seen.values()]
  return field === 'year'
    ? values.sort((a, b) => b.localeCompare(a))
    : values.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
}

export type CollectionSummary = {
  entries: number
  totalCards: number
  players: number
  sets: number
}

/** Counts for cards still owned (sold cards are excluded). Quantity counts toward the card total. */
export function summarize(cards: Card[]): CollectionSummary {
  const summary: CollectionSummary = { entries: 0, totalCards: 0, players: 0, sets: 0 }
  const players = new Set<string>()
  const sets = new Set<string>()
  for (const card of cards) {
    if (isSold(card)) continue
    summary.entries += 1
    summary.totalCards += card.quantity
    players.add(nameKey(card.player))
    sets.add(setKey(card))
  }
  summary.players = players.size
  summary.sets = sets.size
  return summary
}

export type GroupBy = 'set' | 'player' | 'team'

export type CardGroup = {
  key: string
  label: string
  /** Cards in the group, quantity included. */
  count: number
  /** The first card with a photo (else the first card), for the row's thumbnail. */
  cover: Card
  /** The filter fields that narrow the list to this group. */
  fields: Partial<Record<FilterField, string>>
}

/** Groups (already filtered) cards by set, player or team; biggest groups first, then by name (with a search, the closest match first). Cards with no team are left out of the team view. */
export function groupCards(cards: Card[], by: GroupBy, found: SearchResult | null = null): CardGroup[] {
  const score = (card: Card) => found?.scores.get(card.id) ?? 0
  const closest = new Map<string, number>()
  const groups = new Map<string, CardGroup>()
  for (const card of cards) {
    const team = card.team?.trim()
    if (by === 'team' && !team) continue
    const key = by === 'set' ? setKey(card) : by === 'player' ? nameKey(card.player) : team!.toLowerCase()
    closest.set(key, Math.min(closest.get(key) ?? Infinity, score(card)))
    const group = groups.get(key)
    if (group) {
      group.count += card.quantity
      if (!group.cover.front_image_path && card.front_image_path) group.cover = card
      continue
    }
    groups.set(key, {
      key,
      label: by === 'set' ? `${card.year} ${card.set_name}` : by === 'player' ? card.player : team!,
      count: card.quantity,
      cover: card,
      fields:
        by === 'set'
          ? { year: card.year, set_name: card.set_name }
          : by === 'player'
            ? { player: card.player }
            : { team: team! },
    })
  }
  return [...groups.values()].sort(
    (a, b) =>
      closest.get(a.key)! - closest.get(b.key)! ||
      b.count - a.count ||
      a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }),
  )
}
