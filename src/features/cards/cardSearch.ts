import type { Card } from '../../types/card'
import { cardTitle } from './cardText'

/**
 * Forgiving collection search: accents and punctuation don't matter ("acuna" finds "Acuña", "oneill"
 * finds "O'Neill"), and a word no card contains may be a typo ("ohtanni"). Every word typed must match.
 */

export type SearchResult = {
  /** Matching card ids with how far off they are; 0 is a perfect match. */
  scores: Map<string, number>
  /** True when a word was found nowhere, so the matches are guesses at what it meant. */
  close: boolean
}

const WHOLE = 0
const START = 1
const INSIDE = 2
const TYPO = 3

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
const squash = (word: string) => word.replace(/[^\p{L}\p{N}]/gu, '')
const hasLetter = (word: string) => /\p{L}/u.test(word)

type Words = { words: string[]; joinedNames: string[] }

// Splitting a card into words is the slow part, and cards are replaced rather than changed when edited.
const cache = new WeakMap<Card, Words>()

function cardWords(card: Card): Words {
  const cached = cache.get(card)
  if (cached) return cached
  const words = new Set<string>()
  const text = `${cardTitle(card)} ${card.team ?? ''} ${card.sport} ${card.cert_number ?? ''}`
  for (const word of fold(text).split(/\s+/).filter(Boolean)) {
    words.add(word)
    // "crow-armstrong" is also "crowarmstrong", "crow" and "armstrong"; "23/99" isn't also "2399".
    if (hasLetter(word)) words.add(squash(word))
    for (const part of word.split(/[^\p{L}\p{N}]+/u)) if (part) words.add(part)
  }
  // "delacruz" for "Elly De La Cruz": the name run together from each of its words on.
  const name = fold(card.player).split(/\s+/).map(squash).filter(Boolean)
  const joinedNames = name.slice(0, -1).map((_, i) => name.slice(i).join(''))
  const result = { words: [...words], joinedNames }
  cache.set(card, result)
  return result
}

/** How well a card contains a word as typed, or null if it doesn't. */
function literalScore({ words, joinedNames }: Words, token: string): number | null {
  const forms = hasLetter(token) ? [token, squash(token)] : [token]
  let best: number | null = null
  for (const form of forms) {
    for (const word of words) {
      if (word === form) return WHOLE
      if (word.startsWith(form)) best = START
      else if (best === null && word.includes(form)) best = INSIDE
    }
    if (best !== START && form.length >= 5 && joinedNames.some((name) => name.startsWith(form))) best = START
  }
  return best
}

/** Slips forgiven in a word. Short words and anything with a digit (years, card numbers) must be right. */
function allowedSlips(token: string): number {
  if (token.length < 4 || /\p{N}/u.test(token)) return 0
  return token.length < 8 ? 1 : 2
}

/**
 * Slips (a wrong, missing, extra or swapped letter) between what was typed and a word, and between it
 * and the closest beginning of that word, since results show while still typing.
 */
function slips(typed: string, word: string): { whole: number; start: number } {
  let beforePrev: number[] = []
  let prev = Array.from({ length: word.length + 1 }, (_, j) => j)
  for (let i = 1; i <= typed.length; i++) {
    const row = [i]
    for (let j = 1; j <= word.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (typed[i - 1] === word[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && typed[i - 1] === word[j - 2] && typed[i - 2] === word[j - 1]) {
        row[j] = Math.min(row[j], beforePrev[j - 2] + 1)
      }
    }
    beforePrev = prev
    prev = row
  }
  return { whole: prev[word.length], start: Math.min(...prev) }
}

/** How close a card comes to a mistyped word, or null if nothing on it is near enough. */
function typoScore({ words, joinedNames }: Words, token: string): number | null {
  const typed = squash(token)
  const max = allowedSlips(typed)
  if (max === 0) return null
  let best: number | null = null
  for (const word of [...words, ...joinedNames]) {
    if (word.length < typed.length - max || !hasLetter(word)) continue
    const { whole, start } = slips(typed, word)
    // A beginning is only trusted once enough is typed to tell words apart.
    const score = whole <= max ? TYPO + whole * 2 : typed.length >= 5 && start <= max ? TYPO + start * 2 + 1 : null
    if (score !== null && (best === null || score < best)) best = score
  }
  return best
}

/** Searches the cards, or returns null when nothing to search for was typed. */
export function searchCards(cards: Card[], search: string): SearchResult | null {
  const tokens = fold(search).split(/\s+/).filter(squash)
  if (!tokens.length) return null

  let close = false
  let scores = new Map(cards.map((card) => [card.id, 0]))
  for (const token of tokens) {
    let found = scoreAll(cards, (words) => literalScore(words, token))
    // Typos are only considered for a word no card contains, so a correct search gets no near misses.
    if (found.size === 0) {
      close = true
      found = scoreAll(cards, (words) => typoScore(words, token))
    }
    scores = new Map([...scores].flatMap(([id, sum]) => (found.has(id) ? [[id, sum + found.get(id)!]] : [])))
  }
  return { scores, close }
}

function scoreAll(cards: Card[], score: (words: Words) => number | null): Map<string, number> {
  const found = new Map<string, number>()
  for (const card of cards) {
    const value = score(cardWords(card))
    if (value !== null) found.set(card.id, value)
  }
  return found
}
