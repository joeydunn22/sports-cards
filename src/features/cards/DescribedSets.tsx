import { Link } from 'react-router'
import { Icon } from '../../components/Icon'
import { ToggleChip } from '../../components/ToggleChip'
import { buttonSecondary, listGroup, panel } from '../../components/ui'
import type { DescribedSet } from './described'
import { UndoDescribed } from './UndoDescribed'

const progress = (s: DescribedSet) => `${s.photographed.toLocaleString()} of ${s.total.toLocaleString()} photographed`

function ProgressBar({ set }: { set: DescribedSet }) {
  return (
    <span aria-hidden className="mt-2 block h-1 overflow-hidden rounded-full bg-ink-800">
      <span className="block h-full rounded-full bg-accent-400" style={{ width: `${(set.photographed / set.total) * 100}%` }} />
    </span>
  )
}

/** Described sets above the collection's list: one entry each, however many cards they hold. */
export function DescribedSetList({ sets, onOpen }: { sets: DescribedSet[]; onOpen: (id: string) => void }) {
  if (!sets.length) return null
  return (
    <ul className={`${listGroup} mb-4`} aria-label="Described sets">
      {sets.map((set) => (
        <li key={set.description.id}>
          <button
            type="button"
            onClick={() => onOpen(set.description.id)}
            className="flex min-h-16 w-full items-center gap-3.5 px-4 py-3 text-left active:bg-ink-800"
          >
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 text-[16px] font-semibold tracking-tight text-ink-50">{set.description.title}</span>
              <span className="text-[13px] text-ink-400 tabular-nums">{progress(set)}</span>
              <ProgressBar set={set} />
            </span>
            <Icon name="back" size={16} className="rotate-180 text-ink-600" />
          </button>
        </li>
      ))}
    </ul>
  )
}

type DescribedSetHeaderProps = {
  set: DescribedSet
  onlyWaiting: boolean
  onOnlyWaiting: (on: boolean) => void
  onClose: () => void
}

/** One described set, open: its progress and what can be done with it. Its cards follow in the normal list. */
export function DescribedSetHeader({ set, onlyWaiting, onOnlyWaiting, onClose }: DescribedSetHeaderProps) {
  return (
    <section className={`${panel} mb-3 flex flex-col gap-3 p-4`}>
      <button
        type="button"
        onClick={onClose}
        className="-my-2 -ml-1 flex min-h-11 items-center gap-0.5 self-start pr-2 text-[15px] font-medium text-accent-400"
      >
        <Icon name="back" size={20} /> Collection
      </button>
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-ink-50">{set.description.title}</h2>
        <p className="text-sm text-ink-400 tabular-nums">{progress(set)}</p>
        <ProgressBar set={set} />
      </div>
      <div className="flex flex-wrap gap-2">
        <ToggleChip label="Only without a photo" pressed={onlyWaiting} onToggle={() => onOnlyWaiting(!onlyWaiting)} />
        <Link to={`/cards/describe/${set.description.id}`} className={buttonSecondary}>
          Change the cards
        </Link>
        <UndoDescribed id={set.description.id} waiting={set.total - set.photographed} onDone={onClose} />
      </div>
    </section>
  )
}
