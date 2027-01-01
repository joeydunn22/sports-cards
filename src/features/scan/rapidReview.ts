import type { Card, CardScan } from '../../types/card'
import { cardFormSchema, toCardInput, type CardFormValues } from '../cards/cardSchema'
import { findDescribed } from '../cards/described'
import { findDuplicates } from '../cards/duplicates'
import { asExtraction, fieldLabel, fieldNotes, inboxSection } from './extraction'

/**
 * Why a card can't be saved straight from the rapid review deck, or null when it can. The full form
 * handles these: a required field the AI left blank (or a serial without its print run), and a card
 * already in the collection (another copy, or the same one photographed twice). One that fills in a card
 * described earlier, or that I said is `another` copy, is fine.
 */
export function quickSaveBlocker(values: CardFormValues, cards: Card[], another = false): string | null {
  const parsed = cardFormSchema.safeParse(values)
  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map((issue) => fieldLabel(String(issue.path[0]))))]
    return `Fill in ${fields.join(', ')}`
  }
  if (another || findDescribed(toCardInput(values), cards)) return null
  const match = findDuplicates(toCardInput(values), cards).find((m) => m.kind !== 'other-copy')
  if (match) return match.kind === 'plain-copy' ? 'Already in your collection' : 'Looks like a card you’ve saved'
  return null
}

/** What has to be read off the card itself: a blank here would be filled in from the last card saved. */
const MUST_READ = ['player', 'year', 'set_name', 'card_number', 'sport'] as const

/** The AI had no doubt at all about this card: nothing flagged on any field, nothing hidden, nothing in dispute. */
export function isClean(scan: Pick<CardScan, 'status' | 'extraction'>): boolean {
  const e = asExtraction(scan.extraction)
  if (!e || inboxSection(scan) !== 'ready') return false
  const read = { ...e, ...e.lookup?.fields }
  if (!MUST_READ.every((f) => read[f]?.trim())) return false
  // A numbered card is nearly always a parallel, so one without a name needs a look.
  if (read.print_run != null && !read.parallel?.trim()) return false
  return Object.keys(fieldNotes(e)).length === 0
}

/** `fills` is the described card this one completes. */
export type SheetItem = { scan: CardScan; values: CardFormValues; fills: Card | null }

/**
 * The cards the review sheet offers, in inbox order: clean ones that can be saved as they are. A second copy
 * of a card on the same sheet waits for the deck, where I confirm that there are two.
 */
export function sheetItems(scans: CardScan[], cards: Card[], valuesOf: (scan: CardScan) => CardFormValues): SheetItem[] {
  const items: SheetItem[] = []
  let known = [...cards]
  for (const scan of scans) {
    if (!isClean(scan)) continue
    const values = valuesOf(scan)
    if (quickSaveBlocker(values, known)) continue
    const input = toCardInput(values)
    const fills = findDescribed(input, known)
    items.push({ scan, values, fills })
    // Described copies left over can still go to the next scan of the same card.
    if (fills) {
      known = known.flatMap((c) => (c.id !== fills.id ? [c] : c.quantity > 1 ? [{ ...c, quantity: c.quantity - 1 }] : []))
    }
    known.push({ ...input, id: scan.id, front_image_path: scan.front_image_path } as Card)
  }
  return items
}
