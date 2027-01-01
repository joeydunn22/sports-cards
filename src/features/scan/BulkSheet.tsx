import { useState } from 'react'
import { Icon } from '../../components/Icon'
import { buttonSecondary, panel } from '../../components/ui'
import type { Outline } from '../../lib/cardFinder'
import type { BulkPhoto, Sheet } from './bulkPhotos'
import { cardSpots, swap } from './captureState'
import { flawText } from './flaws'
import { OutlineEditor } from './OutlineEditor'
import { PairGrid } from './PairGrid'
import { matchBacks } from './photoMatch'

type BulkSheetProps = {
  sheet: Sheet<BulkPhoto>
  /** Number of its first card: counting carries on from the sheets before. */
  first: number
  order: number[]
  /** Another way the backs could go, when it's a close call. */
  otherOrder: number[] | null
  /** Part or all of it is in the inbox already, or on its way. */
  locked: boolean
  done: boolean
  onOutlines: (photoId: string, outlines: Outline[]) => void
  onOrder: (order: number[]) => void
  /** Quarter turns that put each card upright, by its place in its photo. */
  turns: { front: number[]; back: number[] }
  onTurnBack: (back: number) => void
  onRemove: (photoId: string) => void
  onSwap: () => void
  /** Offered while the back is missing or doesn't fit. */
  onNoBack: () => void
}

/** One layout of cards: front and back photo side by side, opening up to fix outlines and pairs. */
export function BulkSheet({ sheet, first, order, otherOrder, locked, done, onOutlines, onOrder, turns, onTurnBack, onRemove, onSwap, onNoBack }: BulkSheetProps) {
  const { front, back, issue } = sheet
  const [opened, setOpened] = useState(false)
  const [selected, setSelected] = useState<number | null>(null)
  const open = opened && !locked
  const cards = front.outlines.length
  const backNumber = backNumbers(order, first)
  const flaws = [
    flawText(front.outlines.map((o, i) => ({ flaw: o.flaw, number: first + i + 1 })), 'front'),
    back && flawText(back.outlines.map((o, i) => ({ flaw: o.flaw, number: (!issue && backNumber[i]) || first + i + 1 })), 'back'),
  ]
    .filter(Boolean)
    .join(' ')
  const filledIn = (front.filledIn ?? 0) + (back?.filledIn ?? 0)

  function tapBack(index: number) {
    if (selected === null) return setSelected(index)
    if (selected !== index) onOrder(swap(order, selected, index))
    setSelected(null)
  }

  return (
    <section className={`${panel} overflow-hidden`}>
      <button
        type="button"
        aria-expanded={open}
        disabled={locked}
        onClick={() => setOpened(!opened)}
        className="flex w-full flex-col gap-2 p-3 text-left"
      >
        <span className="flex w-full items-center gap-2">
          <span className="flex-1 font-semibold">
            {cards === 0 ? 'No cards' : cards === 1 ? `Card ${first + 1}` : `Cards ${first + 1}–${first + cards}`}
          </span>
          {done ? (
            <span className="flex items-center gap-1 text-sm text-accent-400">
              <Icon name="check" size={16} /> Uploaded
            </span>
          ) : (
            !locked && (
              <span className="flex items-center gap-1 text-sm text-ink-400">
                {open ? 'Close' : 'Check'}
                <Icon name="chevron" size={16} className={open ? 'rotate-180' : ''} />
              </span>
            )
          )}
        </span>
        {!open && (
          <span className="grid w-full grid-cols-2 items-start gap-2">
            <SheetThumb photo={front} label="Fronts" />
            {back ? (
              <SheetThumb photo={back} label="Backs" />
            ) : (
              <span className="grid aspect-[4/3] place-items-center rounded-lg border border-dashed border-ink-700 text-sm text-ink-500">
                No back
              </span>
            )}
          </span>
        )}
        <span className="text-xs text-ink-500">{explain(sheet)}</span>
        {issue && <span className="text-sm text-amber-200">{issue}</span>}
        {flaws && !open && !locked && <span className="text-sm text-amber-200">{flaws} Take it again if you still can.</span>}
        {!issue && filledIn > 0 && !done && (
          <span className="text-sm text-ink-400">
            {filledIn === 1 ? 'One card was' : `${filledIn} cards were`} hard to see and outlined with the help of the
            other photo.
          </span>
        )}
        {!issue && otherOrder && !locked && (
          <span className="text-sm text-amber-200">
            It’s not clear which way round the backs go. Open this and check that each back is with its front.
          </span>
        )}
      </button>

      {!open && issue && !locked && (
        <div className="flex flex-wrap gap-2 px-3 pb-3">
          {!back && (
            <button type="button" onClick={onNoBack} className={buttonSecondary}>
              There’s no back photo
            </button>
          )}
          <button type="button" onClick={() => onRemove(front.id)} className={buttonSecondary}>
            <Icon name="trash" size={16} /> Remove front
          </button>
          {back && (
            <button type="button" onClick={() => onRemove(back.id)} className={buttonSecondary}>
              <Icon name="trash" size={16} /> Remove back
            </button>
          )}
        </div>
      )}

      {open && (
        <div className="flex flex-col gap-4 pb-3">
          {[front, back].map(
            (photo, i) =>
              photo && (
                <div key={photo.id}>
                  <div className="flex items-center justify-between px-3">
                    <h3 className="text-sm font-semibold text-ink-300">{i === 0 ? 'Fronts' : 'Backs'}</h3>
                    <button type="button" onClick={() => onRemove(photo.id)} className="min-h-11 text-sm text-ink-400">
                      Remove photo
                    </button>
                  </div>
                  <OutlineEditor
                    url={photo.url}
                    outlines={photo.outlines}
                    first={first}
                    numbers={i === 1 && !issue ? backNumbers(order, first) : undefined}
                    onChange={(outlines) => onOutlines(photo.id, outlines)}
                  />
                </div>
              ),
          )}
          <div className="flex flex-wrap gap-2 px-3">
            {back ? (
              <button type="button" onClick={onSwap} className={buttonSecondary}>
                Switch front and back
              </button>
            ) : (
              issue && (
                <button type="button" onClick={onNoBack} className={buttonSecondary}>
                  There’s no back photo
                </button>
              )
            )}
          </div>
          {back && !issue && (
            <div className="flex flex-col gap-3 px-3">
              <p className="text-sm text-ink-400">
                If a back is with the wrong front, tap it, then tap the one to swap with. The arrow turns a back.
              </p>
              {otherOrder && (
                <button type="button" onClick={() => onOrder(otherOrder)} className={`${buttonSecondary} self-start`}>
                  Turn the backs the other way
                </button>
              )}
              <PairGrid
                fronts={cardSpots([front], turns.front)}
                backs={cardSpots([back], turns.back)}
                order={order}
                selected={selected}
                onTapBack={tapBack}
                onTurnBack={onTurnBack}
                first={first}
              />
            </div>
          )}
        </div>
      )}
    </section>
  )
}

/** Every back gets the number of the front it's paired with. */
function backNumbers(order: number[], first: number): number[] {
  const numbers: number[] = []
  order.forEach((back, i) => (numbers[back] = first + i + 1))
  return numbers
}

const TURNED = ['held the same way', 'backs turned a quarter right', 'backs turned halfway', 'backs turned a quarter left']

/** Which photos these are and how the backs were laid over the fronts: what to go by when a pair is wrong. */
function explain({ front, back }: Sheet<BulkPhoto>): string {
  const match = back && matchBacks(front, back)
  return [front.name, back?.name, match && TURNED[match.turn], match && match.misfit > 0.2 && 'cards don’t line up']
    .filter(Boolean)
    .join(' · ')
}

function SheetThumb({ photo, label }: { photo: BulkPhoto; label: string }) {
  return (
    <span className="flex flex-col gap-1">
      <span className="relative block overflow-hidden rounded-lg" style={{ aspectRatio: `${photo.width} / ${photo.height}` }}>
        <img src={photo.thumbUrl} alt="" loading="lazy" decoding="async" className="size-full" />
        <svg className="absolute inset-0 size-full" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden>
          {photo.outlines.map(({ quad }, i) => (
            <polygon
              key={i}
              points={quad.map((p) => `${p.x},${p.y}`).join(' ')}
              className="fill-accent-400/10 stroke-accent-400"
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
      </span>
      <span className="text-xs text-ink-400">
        {label} · {photo.outlines.length}
      </span>
    </span>
  )
}
