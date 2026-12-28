import type { Json } from '../../lib/database.types'
import type { CardFormValues } from '../cards/cardSchema'

/** What the collector says about a stack before uploading it; blank means mixed or not said. */
export type Stack = { sport: string; year: string; set_name: string }

const COMMON: { sport: string; label: string }[] = [
  { sport: 'Baseball', label: 'MLB' },
  { sport: 'Basketball', label: 'NBA' },
  { sport: 'Football', label: 'NFL' },
  { sport: 'Hockey', label: 'NHL' },
  { sport: 'Soccer', label: 'Soccer' },
]

/** The sport buttons: the usual ones, then any other sport already in the collection, then Mixed. */
export function sportChoices(own: string[]): { sport: string; label: string }[] {
  const usual = new Set(COMMON.map((c) => c.sport.toLowerCase()))
  const others = own.filter((s) => s.trim() && !usual.has(s.trim().toLowerCase()))
  return [...COMMON, ...others.map((sport) => ({ sport, label: sport })), { sport: '', label: 'Mixed' }]
}

/** The stack as stored with each scan: only what was said, or null. */
export function stackToSave(stack: Stack): Record<string, string> | null {
  const said = Object.entries(stack)
    .map(([key, value]) => [key, value.trim()])
    .filter(([, value]) => value)
  return said.length ? Object.fromEntries(said) : null
}

/** Form values to start a scan's review from, for what the AI didn't read. */
export function stackValues(stack: Json | null | undefined): Partial<CardFormValues> {
  if (!stack || typeof stack !== 'object' || Array.isArray(stack)) return {}
  const values: Partial<CardFormValues> = {}
  for (const key of ['sport', 'year', 'set_name'] as const) {
    const value = stack[key]
    if (typeof value === 'string' && value) values[key] = value
  }
  return values
}

const SPORT_KEY = 'sports-cards:stack-sport'

/** The sport picked last time on this device; baseball at first, since most of the collection is. */
export function lastStackSport(): string {
  try {
    return localStorage.getItem(SPORT_KEY) ?? 'Baseball'
  } catch {
    return 'Baseball'
  }
}

export function rememberStackSport(sport: string) {
  try {
    localStorage.setItem(SPORT_KEY, sport)
  } catch {
    // Not critical.
  }
}
