import type { Card, CardDescription, CardInput } from '../../types/card'
import { isSold } from './collection'
import { nameKey, samePlayer } from './nameMatch'

/**
 * Cards described before they were photographed: which one a photographed card fills in, so a scan completes
 * it instead of adding the card a second time. Pure, so it's unit tested.
 */

const norm = (value: string | null | undefined) => (value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')

/** "Topps" and "Topps Series 1" are one product with one numbering; Series 1 and Series 2 aren't the same cards. */
const SERIES = / series (1|2|one|two)$/i
const seriesOf = (set: string) => SERIES.exec(set.trim())?.[1].toLowerCase().replace('one', '1').replace('two', '2')
export const productOf = (set: string) => set.trim().replace(SERIES, '')

export function sameProduct(a: string, b: string): boolean {
  if (norm(a) === norm(b)) return true
  const [x, y] = [seriesOf(a), seriesOf(b)]
  return norm(productOf(a)) === norm(productOf(b)) && !(x && y && x !== y)
}

/** The people on a card: "Aaron Judge / Juan Soto "Bronx Bombers"" is two, without the caption or TC. */
const people = (player: string) =>
  player
    .replace(/["“][^"”]*["”]/g, ' ')
    .split(/\s*[/&]\s*/)
    .map((p) => p.replace(/\s+TC$/, '').trim())
    .filter((p) => nameKey(p))

/** Whether two spellings of a card's player can be the same card, given the same number in the same set. */
const samePeople = (a: string, b: string) => people(a).some((x) => people(b).some((y) => samePlayer(x, y)))

type Identity = Pick<CardInput, 'player' | 'year' | 'set_name' | 'insert_name' | 'parallel' | 'variation' | 'card_number'>

/** The same place on a checklist, whatever the parallel. */
export function sameSpot(a: Identity, b: Identity): boolean {
  return (
    norm(a.card_number) === norm(b.card_number) &&
    norm(a.card_number) !== '' &&
    norm(a.year) === norm(b.year) &&
    norm(a.insert_name) === norm(b.insert_name) &&
    sameProduct(a.set_name, b.set_name) &&
    samePeople(a.player, b.player)
  )
}

export const sameCard = (a: Identity, b: Identity) =>
  sameSpot(a, b) && norm(a.parallel) === norm(b.parallel) && norm(a.variation) === norm(b.variation)

/** In the collection, but never photographed. */
export const isWaiting = (card: Card) => !card.front_image_path && !card.back_image_path && !isSold(card)

/** Both known and different: two cards, not one. */
const differ = (a: unknown, b: unknown) => a != null && a !== '' && b != null && b !== '' && a !== b

const couldBe = (scan: CardInput, card: Card) =>
  isWaiting(card) &&
  !differ(scan.serial_number, card.serial_number) &&
  !differ(scan.print_run, card.print_run) &&
  !(card.is_graded && !scan.is_graded) &&
  !differ(norm(scan.cert_number), norm(card.cert_number))

/** The described card this photographed one fills in, or null. One with the same serial number comes first. */
export function findDescribed(scan: CardInput, cards: Card[], taken: string[] = []): Card | null {
  const fits = cards
    .filter((card) => !taken.includes(card.id) && couldBe(scan, card) && sameCard(scan, card))
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
  return fits.find((c) => c.serial_number != null && c.serial_number === scan.serial_number) ?? fits[0] ?? null
}

/** Described cards of the same player and number in another parallel: maybe the parallel was misread. */
export function otherParallels(scan: CardInput, cards: Card[]): Card[] {
  const seen = new Set<string>()
  return cards.filter((card) => {
    if (!couldBe(scan, card) || !sameSpot(scan, card)) return false
    if (norm(scan.parallel) === norm(card.parallel) || seen.has(norm(card.parallel))) return false
    seen.add(norm(card.parallel))
    return true
  })
}

const KEPT = [
  'team', 'variation', 'serial_number', 'print_run', 'grade_company', 'grade', 'cert_number', 'raw_condition',
  'purchase_price', 'purchase_date', 'estimated_value', 'sold_price', 'sold_date',
] as const

/** What the described card becomes: the reviewed card, with what was already entered where the review left a blank. */
export function fillIn(card: Card, scan: CardInput): CardInput {
  const merged: CardInput = { ...scan }
  for (const field of KEPT) Object.assign(merged, { [field]: scan[field] ?? card[field] })
  return merged
}

// ---- The collection's view of described sets ----

export type DescribedSet = { description: CardDescription; total: number; photographed: number }

/** Whole sets and team sets with cards still owned, as the collection lists them. A rainbow's cards were picked one by one, so they're ordinary entries. */
export function describedSets(cards: Card[], descriptions: CardDescription[]): DescribedSet[] {
  const counts = new Map<string, { total: number; photographed: number }>()
  for (const card of cards) {
    if (!card.description_id || isSold(card)) continue
    const count = counts.get(card.description_id) ?? { total: 0, photographed: 0 }
    count.total += 1
    if (!isWaiting(card)) count.photographed += 1
    counts.set(card.description_id, count)
  }
  return descriptions.flatMap((description) => {
    const count = counts.get(description.id)
    return count && description.kind !== 'rainbow' ? [{ description, ...count }] : []
  })
}

/** The plain list: a described set's unphotographed cards are behind the set's own entry. */
export function withoutWaiting(cards: Card[], sets: DescribedSet[]): Card[] {
  const ids = new Set(sets.map((s) => s.description.id))
  return ids.size ? cards.filter((c) => !(c.description_id && ids.has(c.description_id) && isWaiting(c))) : cards
}
