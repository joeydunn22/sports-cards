import { Icon } from '../../components/Icon'
import { panel } from '../../components/ui'
import { quadBox, savedArea } from '../../lib/cardFinder'
import type { CardSpot } from './captureState'
import { CropPreview } from './CropPreview'

type PairGridProps = {
  fronts: CardSpot[]
  /** Empty when there are no back photos. */
  backs: CardSpot[]
  /** `order[i]` is the back paired with front i. */
  order: number[]
  selected: number | null
  onTapBack: (index: number) => void
  /** Turns a back (its place among `backs`) a quarter clockwise. */
  onTurnBack?: (back: number) => void
  /** Number of the first card. */
  first?: number
}

/** Every card's front next to its back; tapping two backs swaps them. */
export function PairGrid({ fronts, backs, order, selected, onTapBack, onTurnBack, first = 0 }: PairGridProps) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {fronts.map((front, i) => {
        const back = backs.length ? backs[order[i]] : null
        return (
          <li key={i} className={`${panel} flex flex-col gap-2 p-2`}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink-400">Card {first + i + 1}</span>
              {back && onTurnBack && (
                <button
                  type="button"
                  aria-label={`Turn the back of card ${first + i + 1}`}
                  onClick={() => onTurnBack(order[i])}
                  className="-my-2 -mr-1 grid size-11 place-items-center text-ink-400"
                >
                  <Icon name="refresh" size={16} />
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 items-start gap-1.5">
              <SpotPreview spot={front} />
              {back ? (
                <button
                  type="button"
                  aria-label={`Back of card ${first + i + 1}${selected === i ? ' (selected)' : ''}`}
                  aria-pressed={selected === i}
                  onClick={() => onTapBack(i)}
                  className={`rounded-md ${selected === i ? 'ring-2 ring-accent-400 ring-offset-2 ring-offset-ink-900' : ''}`}
                >
                  <SpotPreview spot={back} />
                </button>
              ) : (
                <div className="grid aspect-[5/7] place-items-center rounded-md border border-dashed border-ink-700 text-xs text-ink-500">
                  No back
                </div>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}

function SpotPreview({ spot }: { spot: CardSpot }) {
  return <CropPreview url={spot.photo.url} box={quadBox(savedArea(spot.outline))} width={spot.photo.width} height={spot.photo.height} turn={spot.turn} />
}
