import { useState, type FormEvent } from 'react'
import { inputClass } from '../../components/Field'
import { Icon } from '../../components/Icon'
import { buttonPrimary, buttonSecondary, panel, sectionTitle } from '../../components/ui'
import { useUpdateCard } from '../../hooks/useCards'
import { usePriceHistory } from '../../hooks/usePriceHistory'
import { flashSaved } from '../../lib/feedback'
import type { Card } from '../../types/card'
import { fromCard, normalizeMoney, toCardInput } from '../cards/cardSchema'
import { isSold } from '../cards/collection'
import { soldSearchUrl } from './soldSearch'
import { money } from './valueTotals'

const day = (d: string) =>
  new Date(d.length === 10 ? `${d}T12:00:00` : d).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })

/** A card's money, out of the way until opened: what it sold for on eBay (a link), my estimate, and what I paid. */
export function ValuePanel({ card, open }: { card: Card; open: boolean }) {
  const rows: [string, string | null][] = [
    ['Paid', card.purchase_price != null ? money(card.purchase_price) : null],
    ['Bought', card.purchase_date ? day(card.purchase_date) : null],
    ['Sold for', card.sold_price != null ? money(card.sold_price) : null],
    ['Sold', card.sold_date ? day(card.sold_date) : null],
  ]
  const filled = rows.filter(([, v]) => v != null)
  return (
    <details className={`${panel} group`} open={open}>
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between px-4 [&::-webkit-details-marker]:hidden">
        <span className={sectionTitle}>Value</span>
        <Icon name="chevron" size={18} className="text-ink-500 transition-transform group-open:rotate-180" />
      </summary>
      <div className="flex flex-col gap-4 px-4 pb-4">
        {!isSold(card) && <Estimate key={`${card.id}:${card.estimated_value}`} card={card} />}
        {filled.length > 0 && (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
            {filled.map(([label, v]) => (
              <div key={label}>
                <dt className={sectionTitle}>{label}</dt>
                <dd className="text-[15px] text-ink-100">{v}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </details>
  )
}

function Estimate({ card }: { card: Card }) {
  const update = useUpdateCard()
  const { data: history = [] } = usePriceHistory(card.id, card.estimated_value)
  const [text, setText] = useState(card.estimated_value == null ? '' : String(card.estimated_value))
  const [problem, setProblem] = useState<string | null>(null)
  const typed = normalizeMoney(text)
  const changed = typed !== (card.estimated_value == null ? '' : String(card.estimated_value))

  function save(e: FormEvent) {
    e.preventDefault()
    if (typed && !/^\d{1,8}(\.\d{1,2})?$/.test(typed)) return setProblem('Use an amount like 12.50')
    setProblem(null)
    const input = { ...toCardInput(fromCard(card)), estimated_value: typed ? Number(typed) : null }
    update.mutate({ id: card.id, input }, { onSuccess: flashSaved, onError: (err) => setProblem(`Not saved: ${err.message}`) })
  }

  return (
    <div className="flex flex-col gap-3">
      <a href={soldSearchUrl(card)} target="_blank" rel="noreferrer" className={`${buttonSecondary} min-h-12`}>
        <Icon name="search" size={18} /> Check sold prices on eBay
      </a>
      <a
        href={soldSearchUrl(card, { wide: true })}
        target="_blank"
        rel="noreferrer"
        className="-my-2 inline-flex min-h-11 items-center self-center text-sm text-accent-400"
      >
        No sales? Search more widely
      </a>
      <form onSubmit={save} className="flex items-end gap-2">
        <label className="flex flex-1 flex-col gap-1 text-[13px] font-medium text-ink-400">
          {card.quantity > 1 ? 'What one copy is worth ($)' : 'What it’s worth ($)'}
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            inputMode="decimal"
            placeholder="e.g. 25"
            aria-invalid={problem != null}
            className={inputClass}
          />
        </label>
        <button type="submit" disabled={!changed || update.isPending} className={buttonPrimary}>
          Save
        </button>
      </form>
      {problem && <p className="text-xs text-red-400">{problem}</p>}
      {history.length > 1 && (
        <div>
          <h3 className={sectionTitle}>Over time</h3>
          <ul className="mt-1 text-sm text-ink-300">
            {history.map((point) => (
              <li key={point.id} className="flex justify-between py-0.5 tabular-nums">
                <span className="text-ink-500">{day(point.created_at)}</span>
                {money(point.value)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
