import { Link, useLocation } from 'react-router'
import type { Card } from '../../types/card'
import { CardThumb } from './CardThumb'
import { countCopies } from './copies'

/** Each copy of this card with its own photo; a tap shows that one on the card screen. */
export function CopyPicker({ card, copies }: { card: Card; copies: Card[] }) {
  const { state } = useLocation()
  if (copies.length < 2) return null
  // A row typed in with a quantity stands for several copies: "Copies 2–4".
  const label = (i: number) => {
    const from = countCopies(copies.slice(0, i)) + 1
    const to = from + copies[i].quantity - 1
    return to > from ? `Copies ${from}–${to}` : `Copy ${from}`
  }
  return (
    <nav aria-label="Your copies" className="mt-4 flex flex-col items-center gap-2">
      <p className="text-[13px] text-ink-400">You have {countCopies(copies)} of this card. Tap one to see its photos.</p>
      <ul className="flex max-w-full gap-2 overflow-x-auto p-1">
        {copies.map((copy, i) => {
          const shown = copy.id === card.id
          return (
            <li key={copy.id}>
              <Link
                to={`/cards/${copy.id}`}
                state={state}
                replace
                aria-current={shown || undefined}
                className={`flex flex-col items-center gap-1.5 rounded-xl px-3 py-2 text-[13px] font-medium whitespace-nowrap ${
                  shown ? 'bg-ink-800 text-ink-50 ring-2 ring-gold' : 'text-ink-400 active:bg-ink-800'
                }`}
              >
                <CardThumb path={copy.front_image_path} className="w-12" />
                {label(i)}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
