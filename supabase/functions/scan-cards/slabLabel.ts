/**
 * What a grading company's label says about the parallel. The company had the card in hand, so its wording
 * leads: a parallel it names isn't disputed, and one it doesn't name is the AI's own idea, for the
 * collector to check (a PSA label saying "BOWMAN CHROME M/B" came back as "Mojo Refractor"). Pure, so it's
 * unit tested (slabLabel.test.ts, run by Vitest from the app).
 */
type Reading = Record<string, unknown> & { uncertain_fields?: string[] }

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

/** How labels shorten words. */
const SHORT: [RegExp, string][] = [
  [/\bm\/b\b/g, 'mega box'],
  [/\bx-?\s?fr(actor)?s?\b/g, 'xfractor'],
  [/\b(ref|refr|rfr|refrac)\b/g, 'refractor'],
  [/\b(gld|gd)\b/g, 'gold'],
  [/\b(slv|slvr)\b/g, 'silver'],
  [/\bblk\b/g, 'black'],
  [/\bblu\b/g, 'blue'],
  [/\b(grn|gr)\b/g, 'green'],
  [/\b(org|orng)\b/g, 'orange'],
  [/\b(pur|purp|prpl)\b/g, 'purple'],
  [/\b(yel|ylw)\b/g, 'yellow'],
  [/\bwht\b/g, 'white'],
  [/\bshim\b/g, 'shimmer'],
]
const NOISE = new Set(['the', 'parallel', 'version', 'border', 'bordered', 'foil'])

function words(value: string): string[] {
  let plain = value.toLowerCase()
  for (const [pattern, word] of SHORT) plain = plain.replace(pattern, word)
  return plain
    .split(/[^a-z0-9]+/)
    .map((w) => w.replace(/s$/, ''))
    .filter((w) => w && !NOISE.has(w))
}

export const isMegaBox = (name: unknown) => /\bmega\b|\bm\/b\b/i.test(text(name))

/** Whether the label names this parallel: true, false, or null when there's no label or no parallel to compare. */
export function labelNames(reading: Reading): boolean | null {
  const label = text(reading.slab_label)
  const parallel = words(text(reading.parallel))
  if (reading.is_graded !== true || !label || parallel.length === 0) return null
  const said = new Set(words(label))
  // Every Mega Box Chrome card is a refractor, so "M/B" alone says that much.
  if (said.has('mega')) said.add('refractor')
  const missing = parallel.filter((w) => !said.has(w))
  // "GOLD" on the label is the Gold Refractor.
  return missing.length === 0 || (missing.length < parallel.length && missing.every((w) => w === 'refractor' || w === 'prizm'))
}

/** Marks a parallel the label doesn't name as one to check. */
export function checkLabel(reading: Reading): Reading {
  if (labelNames(reading) !== false) return reading
  return {
    ...reading,
    uncertain_fields: [...new Set([...(reading.uncertain_fields ?? []), 'parallel'])],
    label_note: `The grading label doesn’t say “${text(reading.parallel)}”. It reads: ${text(reading.slab_label)}. Check it.`,
  }
}
