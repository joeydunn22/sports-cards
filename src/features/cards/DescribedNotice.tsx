import type { Card } from '../../types/card'
import { cardTitle } from './cardText'

type DescribedNoticeProps = {
  /** The described card this one fills in. */
  fills: Card | null
  /** It's another copy: saved as a card of its own. */
  separate: boolean
  onSeparate: (separate: boolean) => void
  /** Described in another parallel; a tap takes that one. */
  others: Card[]
  onPick: (card: Card) => void
}

/** On review: this photo completes a card described earlier, or may be one described in another parallel. */
export function DescribedNotice({ fills, separate, onSeparate, others, onPick }: DescribedNoticeProps) {
  if (!fills && !others.length) return null
  return (
    <section role="status" className="flex flex-col gap-2 rounded-2xl bg-accent-950/40 p-3 text-sm ring-1 ring-accent-900/60">
      {fills ? (
        <>
          <p className="font-medium text-accent-200">
            {separate ? 'Saved as another copy' : 'Fills in a card you described'}
          </p>
          <p className="text-ink-300">{cardTitle(fills)}</p>
          <button
            type="button"
            onClick={() => onSeparate(!separate)}
            className="min-h-11 self-start text-sm font-medium text-accent-400"
          >
            {separate ? 'Fill in the described card instead' : 'It’s another copy'}
          </button>
        </>
      ) : (
        <>
          <p className="text-ink-300">You described this card in these versions. Is it one of them?</p>
          <div className="flex flex-wrap gap-2">
            {others.map((card) => (
              <button
                key={card.id}
                type="button"
                onClick={() => onPick(card)}
                className="min-h-11 rounded-full bg-ink-900 px-4 font-medium text-ink-200 ring-1 ring-ink-700 ring-inset active:bg-ink-800"
              >
                {card.parallel || 'Base'}
                {card.print_run && ` /${card.print_run}`}
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  )
}
