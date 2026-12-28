/**
 * What the collector said about a stack before uploading it ("Baseball", maybe a year or set too), as a
 * starting point for the reading. Pure, so it's unit tested (stack.test.ts, run by Vitest from the app).
 */
export type Stack = { sport?: string; year?: string; set_name?: string }

const MAX_LENGTH = 100

/** The stack as stored on the scan, with only what's usable; null when nothing was said (a mixed stack). */
export function asStack(value: unknown): Stack | null {
  if (!value || typeof value !== 'object') return null
  const stack: Stack = {}
  for (const key of ['sport', 'year', 'set_name'] as const) {
    const v = (value as Record<string, unknown>)[key]
    const text = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, MAX_LENGTH) : ''
    if (text) stack[key] = text
  }
  return Object.keys(stack).length ? stack : null
}

/** What to tell the AI about the stack this card came from; "" when nothing was said. */
export function stackHint(stack: Stack | null): string {
  if (!stack) return ''
  const said = [
    stack.sport && `sport: ${stack.sport}`,
    stack.year && `year: ${stack.year}`,
    stack.set_name && `set: ${stack.set_name}`,
  ].filter(Boolean)
  return `The collector sorted this stack before photographing it and says every card in it is ${said.join('; ')}. Start from that: it settles these fields when the photo leaves them open, and they then don't belong in inferred_fields or uncertain_fields. A card can still be in the wrong stack, so if what is printed clearly says otherwise, go by the card, add the field to uncertain_fields and say so in notes.`
}

const CARDSIGHT_SEGMENTS = new Set(['baseball', 'basketball', 'football', 'hockey', 'soccer'])

/** CardSight's name for the stack's sport, or null to let it work the sport out. */
export function cardSightSegment(stack: Stack | null): string | null {
  const sport = stack?.sport?.toLowerCase() ?? ''
  return CARDSIGHT_SEGMENTS.has(sport) ? sport : null
}
