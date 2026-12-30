/**
 * Short prints and image variations, by the code Topps and Bowman print at the end of the legal text on the
 * back ("CODE#CMP104426"): variations usually have a different one from the base card. What each code means
 * comes from Rorz Cards' lists (https://www.rorzcards.com/cmp-code-lookup/, CC BY 4.0), one page per set.
 * Pure, so it's unit tested (backCode.test.ts, run by Vitest from the app).
 */
export const CODE_LOOKUP = 'https://www.rorzcards.com/cmp-code-lookup/'

export type BackCode = { code: string; label: string }
export type CodePage = { codes: BackCode[]; source_url: string }

/** Stored as extraction.back. */
export type BackResult = {
  /**
   * - variation: the code belongs to a variation (`name`).
   * - maybe: a digit short of certain, and a variation is among the codes it could be.
   * - regular: the code of the base card, an insert or a parallel.
   * - unchecked: no readable code, or one that isn't on the set's list.
   */
  kind: 'variation' | 'maybe' | 'regular' | 'unchecked'
  code: string
  name?: string
  note: string
  source_url?: string
}

// ---- The set's page ----

const FIRST_YEAR = 2012
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

/** Page names for a card's set, or none when the lists don't cover it (they are for Topps and Bowman baseball). */
export function codeSlugs(card: Record<string, unknown>): string[] {
  const year = text(card.year)
  if (!/^\d{4}$/.test(year) || Number(year) < FIRST_YEAR || !/baseball/i.test(text(card.sport))) return []
  const slug = text(card.set_name)
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’.]/g, '')
    .toLowerCase()
    .replace(/&/g, ' ')
    .replace(/\band\b/g, ' ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .replace(/-update-series$/, '-update')
    .replace(/-series-one$/, '-series-1')
    .replace(/-series-two$/, '-series-2')
  if (!/^(topps|bowmans?)(-|$)/.test(slug)) return []
  // Plain "Topps" is the flagship set: the card number tells the series.
  if (slug === 'topps') {
    const number = text(card.card_number)
    if (/^US\d/i.test(number)) return ['topps-update']
    if (!/^\d+$/.test(number)) return ['topps-series-1', 'topps-series-2']
    return [Number(number) <= 350 ? 'topps-series-1' : 'topps-series-2']
  }
  // Mega boxes are often cataloged under the set itself, but have codes of their own.
  if (slug === 'bowman' || slug === 'bowman-chrome') return [slug, `${slug}-mega-box`]
  return [slug]
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ' }
const plain = (html: string) =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&([a-z]+);/g, (whole, name) => ENTITIES[name] ?? whole)
    .replace(/\s+/g, ' ')
    .trim()

/** The codes on a set's page: the full code where it's given, otherwise its last three digits. */
export function parseCodePage(html: string): BackCode[] {
  const codes: BackCode[] = []
  for (const [row] of html.matchAll(/<tr>[\s\S]*?<\/tr>/g)) {
    const code = /class="rz-cmp-code"[^>]*>(\d+)<\/a>(?:<br><small>CMP(\d+))?/.exec(row)
    const cell = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)][1]?.[1]
    if (!code || !cell) continue
    const label = plain(cell.replace(/<span class="rz-cmp-check[\s\S]*?<\/span>/g, '').replace(/<small[\s\S]*?<\/small>/g, ''))
    if (label) codes.push({ code: code[2] ?? code[1], label })
  }
  return codes
}

// ---- What a code means ----

const VARIATION = /\bvariations?\b|\bS*SP\b|\bshort prints?\b|golden mirror|true photo/i
/** Autographs are told by the signature, a "Refractor variation" is a parallel, and "Base cards (…variations)" shares one code with the regular card. */
const NOT_A_VARIATION = /autograph|refractor variations?\b|^base cards\b/i

export const isVariation = (label: string) => VARIATION.test(label) && !NOT_A_VARIATION.test(label)

/** A label as the card's Variation: "Base image variation Refractors (SP)" is "SP Image Variation". */
export function variationName(label: string): string {
  if (/golden mirror/i.test(label)) return 'Golden Mirror'
  if (/true photo/i.test(label)) return 'True Photo'
  const tier = /\bSSSP\b/.test(label) ? 'SSSP ' : /\bSSP\b|super short/i.test(label) ? 'SSP ' : /\bSP\b|short print/i.test(label) ? 'SP ' : ''
  if (/\b(image|photo) variation/i.test(label)) return `${tier}Image Variation`
  const name = label
    .replace(/\([^)]*\)/g, ' ')
    .split(/[,;]/)[0]
    .replace(/^base\b(?:[- ]*card)?[\s-]*/i, '')
    .replace(/\bvariations\b/i, 'Variation')
    .replace(/\bshort prints\b/i, 'Short Print')
    .replace(/\s+/g, ' ')
    .trim()
  return name.replace(/(^|[\s-])([a-z])/g, (_, gap, letter) => gap + letter.toUpperCase()) || 'Variation'
}

/** Digits that differ, compared from the end; a "?" fits any digit. */
function misses(read: string, code: string): number {
  let count = 0
  for (let i = 1; i <= Math.min(read.length, code.length); i++) {
    const digit = read[read.length - i]
    if (digit !== '?' && digit !== code[code.length - i]) count++
  }
  return count
}

/** The digits of the code as the AI gave them, or '' when too few were read to go by. */
export function readDigits(value: unknown): string {
  const read = text(value).replace(/^.*CMP/i, '').replace(/[^\d?]/g, '')
  const known = (digits: string) => digits.replace(/\?/g, '').length
  return known(read) >= 4 || (read.length >= 3 && known(read.slice(-3)) >= 2) ? read : ''
}

/**
 * Looks the code read off a card up in its set's list. Digits marked "?" are left open, so the rest can still
 * rule every variation out ("1044??" isn't 104560). A code read in full may be one digit off, since the print is
 * tiny (426 reads as 428 in a photo), but that alone never makes a card a variation: it only asks for a look.
 */
export function checkBackCode(value: unknown, pages: CodePage[]): BackResult | null {
  const codes = pages.flatMap((page) => page.codes.map((c) => ({ ...c, source_url: page.source_url })))
  if (codes.length === 0) return null
  const read = readDigits(value)
  if (!read) return { kind: 'unchecked', code: '', note: 'Not checked for a short print: the code on the back couldn’t be read.' }

  const fits = codes.filter((c) => misses(read, c.code) === 0)
  const near = fits.length ? fits : read.includes('?') ? [] : codes.filter((c) => misses(read, c.code) === 1)
  if (near.length === 0) {
    return { kind: 'unchecked', code: read, note: `Not checked for a short print: back code ${read} isn’t on the set’s list.` }
  }
  const variations = near.filter((c) => isVariation(c.label))
  const { source_url } = variations[0] ?? near[0]
  if (variations.length === 0) {
    const mixed = near.some((c) => VARIATION.test(c.label) && /^base cards\b/i.test(c.label))
    const note = mixed
      ? `Back code ${read}: the regular card shares it with some variations, so it can’t tell them apart.`
      : `Back code ${read}: not a short print (${near[0].label}).`
    return { kind: mixed ? 'unchecked' : 'regular', code: read, note, source_url }
  }
  const names = [...new Set(variations.map((c) => variationName(c.label)))]
  if (fits.length && variations.length === near.length) {
    if (names.length === 1) {
      return { kind: 'variation', code: read, name: names[0], note: `From the code on the back (${read}): ${variations[0].label}.`, source_url }
    }
    return { kind: 'variation', code: read, name: 'Image Variation', note: `The code on the back (${read}) is a variation’s: ${names.join(' or ')}. Check which.`, source_url }
  }
  const endings = variations.map((c) => c.code.slice(-3)).join(' or ')
  return { kind: 'maybe', code: read, note: `Could be a ${names.join(' or ')}: check if the code on the back ends in ${endings}.`, source_url }
}
