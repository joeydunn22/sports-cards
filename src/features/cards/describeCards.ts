import type { Card, CardInput } from '../../types/card'
import { insertFlags, type Spot } from './autofill'
import { isSold } from './collection'
import { productOf, sameCard } from './described'
import { nameKey, samePlayer } from './nameMatch'
import { parallelsFor, type SetParallel } from './parallels'
import { onTeam, type Roster } from './rosters'
import { findTeam } from './teams'

/**
 * Many cards from one sentence: "2021 Topps complete set", "2025 Yankees team set", "2014 Bowman Chrome Todd
 * Frazier rainbow". The sentence becomes a Draft the collector checks and corrects, and the draft becomes the
 * list of cards to tick. Nothing is settled silently: what isn't said stays blank, and a guess is marked as one.
 */

export type Kind = 'complete' | 'team' | 'rainbow'
export const KINDS: [Kind, string][] = [
  ['complete', 'Complete set'],
  ['team', 'Team set'],
  ['rainbow', 'Rainbow'],
]

export type DraftField = 'kind' | 'year' | 'sets' | 'sport' | 'team' | 'player'
export type Draft = {
  /** Null when the sentence didn't say. */
  kind: Kind | null
  year: string
  /** One set, or for a team set every product it covers. */
  sets: string[]
  sport: string
  team: string
  player: string
  /** A rainbow's card: which of the player's cards in the set. Null until it's settled. */
  spot: { insert_name: string; card_number: string } | null
  /** "Autographs" was said: prefer the player's autographed card. */
  autos: boolean
  /** Filled in without being said outright; cleared once the collector confirms or changes it. */
  guesses: DraftField[]
}

export type DraftContext = {
  /** Every set name known, for the spelling and to tell the set from the player. */
  sets: string[]
  players: string[]
  /** The sport to start from when none is said. */
  sport: string
}

const norm = (value: string | null | undefined) => (value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')

const SPORTS: [RegExp, string][] = [
  [/\b(mlb|baseball)\b/i, 'Baseball'],
  [/\b(nba|basketball)\b/i, 'Basketball'],
  [/\b(nfl|football)\b/i, 'Football'],
  [/\b(nhl|hockey)\b/i, 'Hockey'],
  [/\bsoccer\b/i, 'Soccer'],
]
const FILLER = /\b(the|an?|my|i|have|own|got|of|for|from|and|all|every|each|whole|entire|full|complete|factory|base|cards?|sets?|team)\b/gi
const SERIES_WORD = /\bseries (one|two)\b/gi
const SUFFIX = /^(jr|sr|ii|iii|iv)\.?$/i

const titleCase = (text: string) => text.replace(/\S+/g, (w) => (/[A-Z]/.test(w) ? w : w[0].toUpperCase() + w.slice(1)))
const tidy = (text: string) => text.replace(/[,.;:!?"“”]+(?=\s|$)|(^|\s)["“”]+/g, ' ').replace(/\s+/g, ' ').trim()

/** The set as it's spelled elsewhere in the collection, or as said. */
const spelled = (set: string, known: string[]) => known.find((k) => norm(k) === norm(set)) ?? titleCase(set)

/** Set and player in one run of words: a known set in front, else the last two words are the player. */
function splitSetAndPlayer(text: string, context: DraftContext): { set: string; player: string; sure: boolean } {
  const words = text.split(' ').filter(Boolean)
  const splits = words.slice(1).map((_, i) => ({ set: words.slice(0, i + 1).join(' '), player: words.slice(i + 1).join(' ') }))
  const isSet = (s: string) => context.sets.some((k) => norm(k) === norm(s))
  const isPlayer = (p: string) => context.players.some((k) => nameKey(k) === nameKey(p))
  const both = splits.findLast((s) => isSet(s.set) && isPlayer(s.player))
  if (both) return { ...both, sure: true }
  // A player already in the collection, in a set that isn't; or a known set followed by two words, as a name has.
  const named = splits.find((s) => isPlayer(s.player))
  if (named) return { ...named, sure: false }
  const known = splits.findLast((s) => isSet(s.set))
  const size = (p: string) => p.split(' ').filter((w) => !SUFFIX.test(w)).length
  if (known && size(known.player) === 2) return { ...known, sure: true }
  const two = splits.find((s) => size(s.player) === 2)
  return { ...(known ?? two ?? { set: text, player: '' }), sure: false }
}

export function parseDescription(input: string, context: DraftContext): Draft {
  let text = ` ${input.replace(/[–—]/g, '-').replace(SERIES_WORD, (_, n: string) => `Series ${/one/i.test(n) ? 1 : 2}`)} `
  const guesses: DraftField[] = []
  const take = (pattern: RegExp) => {
    const m = pattern.exec(text)
    if (m) text = text.replace(m[0], ' ')
    return m
  }
  const y = take(/\b(?:19|20)\d{2}(?:\s*[-/]\s*\d{2})?\b/)
  const year = y ? y[0].replace(/\s/g, '').replace('/', '-') : ''
  let sport = ''
  for (const [pattern, name] of SPORTS) if (take(pattern)) sport ||= name

  let kind: Kind | null = null
  if (take(/\brainbows?\b|\b(?:all|every|each)(?: of)?(?: the| his)? parallels?\b/i)) kind = 'rainbow'
  else if (take(/\bteam[\s-]+sets?\b/i)) kind = 'team'
  const wantsSet = /\bsets?\b/i.test(text)
  const wantsAll = /\b(complete|full|whole|entire|factory)\b/i.test(text)
  const autos = kind === 'rainbow' && Boolean(take(/\b(?:autographs?|autos?|signed)\b/i))

  let team = ''
  if (kind !== 'rainbow') {
    const found = findTeam(tidy(text), { year, sport }) ?? findTeam(tidy(text), { year, sport: sport || context.sport })
    if (found) {
      team = found.team
      text = ` ${tidy(text).replace(found.said, ' ')} `
      // "Yankees complete set" most likely means the team's set, but it wasn't said that way.
      if (!kind && (wantsSet || wantsAll)) {
        kind = 'team'
        guesses.push('kind')
      }
    } else if (!kind && wantsSet) {
      kind = 'complete'
      if (!wantsAll) guesses.push('kind')
    }
  }
  if (!sport) {
    sport = context.sport
    guesses.push('sport')
  }

  const rest = tidy(text.replace(FILLER, ' '))
  const draft: Draft = { kind, year, sets: [], sport, team, player: '', spot: null, autos, guesses }
  if (!rest) return draft
  if (kind === 'rainbow' || kind == null) {
    const { set, player, sure } = splitSetAndPlayer(rest, context)
    draft.sets = [spelled(set, context.sets)]
    draft.player = titleCase(player)
    if (!sure) guesses.push('sets', 'player')
  } else {
    draft.sets = [spelled(rest, context.sets)]
  }
  return draft
}

/** What still has to be filled in before the cards can be listed. */
export function missing(draft: Draft): DraftField[] {
  const fields: DraftField[] = []
  if (!draft.kind) fields.push('kind')
  if (!/\d{4}/.test(draft.year)) fields.push('year')
  if (!draft.sets.some((s) => norm(s))) fields.push('sets')
  if (!draft.sport.trim()) fields.push('sport')
  if (draft.kind === 'team' && !norm(draft.team)) fields.push('team')
  if (draft.kind === 'rainbow' && !norm(draft.player)) fields.push('player')
  return fields
}

/** "2025 Topps, Topps Update New York Yankees team set" */
export function draftTitle(d: Draft): string {
  const set = `${d.year} ${d.sets.join(', ')}`
  if (d.kind === 'team') return `${set} ${d.team} team set`
  if (d.kind === 'rainbow') return [set, d.spot?.insert_name, d.player, 'rainbow'].filter(Boolean).join(' ')
  return `${set} complete set`
}

// ---- The cards ----

/** What the card database knows about one set. */
export type SetList = { set_name: string; spots: (Spot & { source?: string })[]; parallels: SetParallel[] }

export type Row = {
  key: string
  card: CardInput
  /** Why this one may not belong: shown apart, and never ticked by itself. */
  check?: string
  /** The copy already in the collection. */
  owned?: Card
}

/** The whole checklist is known, not only the spots of cards saved one by one. */
export const hasChecklist = (list: SetList) => list.spots.some((s) => s.source === 'cardpedia')

/** Notes some checklists put after a name ("RCup", "UER: Photo is Logan O'Hoppe") aren't part of it. */
const cleanName = (player: string) => player.replace(/\s+(ERR|UER)\b.*$/, '').replace(/\s+RCup\b/, '').trim()
const letters = (cardNumber: string) => (/^[a-z]+(?=[-\s]?\d)/i.exec(cardNumber)?.[0] ?? '').toUpperCase()
const digits = (cardNumber: string) => Number(/\d+/.exec(cardNumber)?.[0] ?? 0)
/** A list this long holds both series. */
const BOTH_SERIES = 400

/** A set's base cards in order; for "Topps Series 1", the first half of the product's numbering. */
function baseSpots(list: SetList): { spot: Spot; odd: boolean }[] {
  const spots = list.spots.filter((s) => !norm(s.insert_name))
  const prefixes = new Map<string, number>()
  for (const s of spots) prefixes.set(letters(s.card_number), (prefixes.get(letters(s.card_number)) ?? 0) + 1)
  const odd = (s: Spot) => (prefixes.get(letters(s.card_number)) ?? 0) < spots.length * 0.02
  const last = Math.max(0, ...spots.filter((s) => !odd(s)).map((s) => digits(s.card_number)))
  const series = productOf(list.set_name) === list.set_name.trim() ? null : /(1|one)$/i.test(list.set_name.trim()) ? 1 : 2
  const half = Math.round(last / 2)
  return spots
    .filter((s) => !series || last <= BOTH_SERIES || digits(s.card_number) <= half === (series === 1))
    .map((spot) => ({ spot, odd: odd(spot) }))
    .sort(
      (a, b) =>
        digits(a.spot.card_number) - digits(b.spot.card_number) ||
        a.spot.card_number.localeCompare(b.spot.card_number),
    )
}

/** The player's own cards in the set (not ones shared with others), base first. */
export function playerSpots(list: SetList, player: string): Spot[] {
  return list.spots
    .filter((s) => !/\//.test(s.player) && samePlayer(cleanName(s.player), player))
    .sort((a, b) => Number(Boolean(norm(a.insert_name))) - Number(Boolean(norm(b.insert_name))))
}

/** The rainbow's card: the one picked, else the only one or the base card (an autograph when that was said). */
export function rainbowSpot(draft: Draft, list: SetList): Spot | null {
  const spots = playerSpots(list, draft.player)
  const picked = draft.spot
  if (picked) {
    const known = spots.find((s) => norm(s.insert_name) === norm(picked.insert_name) && norm(s.card_number) === norm(picked.card_number))
    return known ?? {
      player: draft.player.trim(), year: draft.year, set_name: list.set_name, team: null, sport: draft.sport, is_rookie: false, ...picked,
    }
  }
  if (draft.autos) return spots.find((s) => insertFlags(s.insert_name ?? '').includes('is_auto')) ?? null
  return spots[0] ?? null
}

export function rowKey(c: Pick<CardInput, 'set_name' | 'insert_name' | 'card_number' | 'parallel'>): string {
  return [c.set_name, c.insert_name, c.card_number, c.parallel].map(norm).join('|')
}

function makeRow(draft: Draft, set_name: string, spot: Spot, more: Partial<CardInput>, cards: Card[], check?: string): Row {
  const flags = insertFlags(spot.insert_name ?? '')
  const card: CardInput = {
    player: cleanName(spot.player),
    year: draft.year.trim(),
    set_name,
    insert_name: spot.insert_name?.trim() || null,
    card_number: spot.card_number,
    parallel: null,
    variation: null,
    sport: draft.sport.trim(),
    team: spot.team,
    is_rookie: spot.is_rookie,
    is_auto: flags.includes('is_auto'),
    is_relic: flags.includes('is_relic'),
    ...more,
  }
  return { key: rowKey(card), card, check, owned: cards.find((c) => !isSold(c) && sameCard(card, c)) }
}

/** Every card the draft covers. `cards` is the collection, without the cards this description already added. */
export function expandDraft(draft: Draft, lists: SetList[], roster: Roster | null, cards: Card[]): Row[] {
  const rows: Row[] = []
  // A whole set against a whole collection: only cards with the same number are compared.
  const byNumber = new Map<string, Card[]>()
  for (const c of cards) byNumber.set(norm(c.card_number), [...(byNumber.get(norm(c.card_number)) ?? []), c])
  const near = (spot: Spot) => byNumber.get(norm(spot.card_number)) ?? []
  for (const list of lists) {
    if (draft.kind === 'rainbow') {
      const spot = rainbowSpot(draft, list)
      if (!spot) continue
      rows.push(makeRow(draft, list.set_name, spot, {}, near(spot)))
      const rainbow = parallelsFor(list.parallels, { year: draft.year, set_name: list.set_name, insert_name: spot.insert_name ?? '' })
      for (const p of rainbow) rows.push(makeRow(draft, list.set_name, spot, { parallel: p.parallel, print_run: p.print_run }, near(spot)))
      continue
    }
    for (const { spot, odd } of baseSpots(list)) {
      const why = odd ? 'Numbered apart from the rest of the set' : undefined
      if (draft.kind === 'complete') {
        rows.push(makeRow(draft, list.set_name, spot, {}, near(spot), why))
        continue
      }
      const member = roster && onTeam(cleanName(spot.player), roster)
      if (member) rows.push(makeRow(draft, list.set_name, spot, { team: draft.team }, near(spot), why ?? (member.kind === 'maybe' ? member.why : undefined)))
    }
  }
  return [...new Map(rows.map((r) => [r.key, r])).values()]
}

/** What starts out ticked: a set's cards not owned yet; nothing of a rainbow, which is rarely whole. */
export function startingTicks(kind: Kind | null, rows: Row[]): string[] {
  return kind === 'rainbow' ? [] : rows.filter((r) => !r.owned && !r.check).map((r) => r.key)
}

/** A card the checklist lacks, added by hand. */
export function extraRow(
  draft: Draft,
  lists: SetList[],
  typed: { card_number: string; player: string; parallel: string; print_run: string },
  cards: Card[],
): Row | null {
  const list = lists[0]
  const run = /^\d+$/.test(typed.print_run.trim()) && Number(typed.print_run) > 0 ? Number(typed.print_run) : null
  if (!list) return null
  if (draft.kind === 'rainbow') {
    const spot = rainbowSpot(draft, list)
    return spot && typed.parallel.trim()
      ? makeRow(draft, list.set_name, spot, { parallel: typed.parallel.trim(), print_run: run }, cards)
      : null
  }
  const [card_number, player] = [typed.card_number.trim().replace(/^#\s*/, ''), typed.player.trim()]
  if (!card_number || !player) return null
  const spot: Spot = { player, card_number, year: draft.year, set_name: list.set_name, insert_name: null, team: draft.team || null, sport: draft.sport, is_rookie: false }
  return makeRow(draft, list.set_name, spot, {}, cards)
}

/** A card this description added earlier, as a row, so the list can show it ticked. */
export const rowOf = (card: Card): Row => ({ key: rowKey(card), card })

/** Reads the draft stored with a description. */
export function storedDraft(details: unknown, kind: string): Draft {
  const d = (details ?? {}) as Partial<Draft>
  const text = (v: unknown) => (typeof v === 'string' ? v : '')
  return {
    kind: KINDS.some(([k]) => k === kind) ? (kind as Kind) : null,
    year: text(d.year),
    sets: Array.isArray(d.sets) ? d.sets.filter((s) => typeof s === 'string') : [],
    sport: text(d.sport),
    team: text(d.team),
    player: text(d.player),
    spot: d.spot ? { insert_name: text(d.spot.insert_name), card_number: text(d.spot.card_number) } : null,
    autos: d.autos === true,
    guesses: [],
  }
}
