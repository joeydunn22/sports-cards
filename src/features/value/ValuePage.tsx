import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Icon } from '../../components/Icon'
import { PageHeader } from '../../components/PageHeader'
import { buttonSecondary, listGroup, panel, sectionTitle } from '../../components/ui'
import { NO_CARDS, useCards } from '../../hooks/useCards'
import type { Card } from '../../types/card'
import { CardThumb } from '../cards/CardThumb'
import { cardTitle } from '../cards/cardText'
import { money, summarizeValue, worth } from './valueTotals'

/** Unvalued cards shown at first; the likeliest to matter come first anyway. */
const SHOWN = 10

/** What the collection is worth, from my own estimates, and which cards to look up next. */
export function ValuePage() {
  const { data, isPending } = useCards()
  const cards = data ?? NO_CARDS
  const value = useMemo(() => summarizeValue(cards), [cards])
  const [all, setAll] = useState(false)
  if (isPending) return <p className="p-6 text-ink-400">Loading…</p>

  const owned = value.valued + value.unvalued.length
  const todo = all ? value.unvalued : value.unvalued.slice(0, SHOWN)
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 pt-[env(safe-area-inset-top)] pb-6 md:pt-4">
      <PageHeader title="Value" backTo="/more" backLabel="More" />

      <section className={`${panel} -mt-2 p-5`}>
        <p className={sectionTitle}>Estimated value</p>
        <p className="mt-1 text-4xl font-bold tracking-tight text-ink-50 tabular-nums">{money(value.total)}</p>
        <p className="mt-1 text-sm text-ink-400">
          From {value.valued.toLocaleString()} of {owned.toLocaleString()} cards. Sold cards aren’t counted.
        </p>
      </section>

      {value.bySport.length > 1 && (
        <section className="flex flex-col gap-2">
          <h2 className={`${sectionTitle} px-1`}>By sport</h2>
          <ul className={listGroup}>
            {value.bySport.map((row) => (
              <li key={row.sport} className="flex min-h-12 items-center gap-3 px-4">
                <span className="flex-1 font-medium">{row.sport}</span>
                <span className="text-sm text-ink-500 tabular-nums">
                  {row.cards} {row.cards === 1 ? 'card' : 'cards'}
                </span>
                <span className="min-w-20 text-right font-semibold tabular-nums">{money(row.total)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {value.top.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className={`${sectionTitle} px-1`}>Top cards</h2>
          <CardRows cards={value.top} />
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h2 className={`${sectionTitle} px-1`}>Not valued yet</h2>
        {value.unvalued.length === 0 ? (
          <p className="px-1 text-sm text-ink-400">Every card has a value.</p>
        ) : (
          <>
            <p className="px-1 text-sm text-ink-400">
              Graded cards, autos and low-numbered cards first. Open one, check its sold prices, then use the arrows to
              go to the next.
            </p>
            <CardRows cards={todo} order={value.unvalued} />
            {todo.length < value.unvalued.length && (
              <button type="button" onClick={() => setAll(true)} className={buttonSecondary}>
                Show all {value.unvalued.length.toLocaleString()}
              </button>
            )}
          </>
        )}
      </section>
    </main>
  )
}

/** Cards that open on their Value section, with next and previous following `order`. */
function CardRows({ cards, order = cards }: { cards: Card[]; order?: Card[] }) {
  const state = { order: order.map((c) => c.id), value: true }
  return (
    <ul className={listGroup}>
      {cards.map((card) => (
        <li key={card.id}>
          <Link to={`/cards/${card.id}`} state={state} className="flex min-h-16 items-center gap-3 px-4 py-2.5 active:bg-ink-800">
            {card.front_image_path && <CardThumb path={card.front_image_path} className="w-9" />}
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{card.player}</span>
              <span className="line-clamp-2 text-[13px] text-ink-400">{cardTitle({ ...card, player: '' })}</span>
            </span>
            {card.estimated_value != null && <span className="font-semibold tabular-nums">{money(worth(card))}</span>}
            <Icon name="back" size={16} className="rotate-180 text-ink-600" />
          </Link>
        </li>
      ))}
    </ul>
  )
}
