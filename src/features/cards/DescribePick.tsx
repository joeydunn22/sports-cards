import { memo, useMemo, useState } from 'react'
import { inputClass } from '../../components/Field'
import { Icon } from '../../components/Icon'
import { buttonSecondary, listGroup, panel, sectionTitle } from '../../components/ui'
import type { Draft, Row } from './describeCards'
import { nameKey } from './nameMatch'

export type Typed = { card_number: string; player: string; parallel: string; print_run: string; set_name: string }

type DescribePickProps = {
  draft: Draft
  rows: Row[]
  ticks: Set<string>
  /** Photographed already: these stay, whatever is ticked. */
  locked: Set<string>
  onTicks: (ticks: Set<string>) => void
  /** Adds a card the list lacks; false when something is missing. */
  onAdd: (typed: Typed) => boolean
}

/** The cards a description covers, each with a tick. Doubtful ones stand apart, and are never ticked by "Tick all". */
export function DescribePick({ draft, rows, ticks, locked, onTicks, onAdd }: DescribePickProps) {
  const [search, setSearch] = useState('')
  const found = useMemo(() => {
    const words = search.trim().split(/\s+/).map(nameKey).filter(Boolean)
    if (!words.length) return rows
    return rows.filter(({ card: c }) => {
      const text = nameKey([c.player, c.card_number, c.parallel, c.set_name].filter(Boolean).join(' '))
      return words.every((w) => text.includes(w))
    })
  }, [rows, search])
  const sure = found.filter((r) => !r.check)
  const unsure = found.filter((r) => r.check)
  const free = sure.filter((r) => !r.owned && !locked.has(r.key))
  const set = (keys: string[], on: boolean) => {
    const next = new Set(ticks)
    for (const key of keys) {
      if (on) next.add(key)
      else next.delete(key)
    }
    onTicks(next)
  }
  // One row changing leaves the others alone: a complete set has hundreds.
  const list = (shown: Row[]) => (
    <ul className={listGroup}>
      {shown.map((row) => (
        <PickRow
          key={row.key}
          row={row}
          rainbow={draft.kind === 'rainbow'}
          showSet={draft.sets.length > 1}
          ticked={ticks.has(row.key)}
          locked={locked.has(row.key)}
        />
      ))}
    </ul>
  )

  return (
    <div
      className="flex flex-col gap-4"
      onChange={(e) => {
        const box = e.target as unknown as HTMLInputElement
        if (box.type === 'checkbox') set([box.value], box.checked)
      }}
    >
      {rows.length > 12 && (
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Find a player or number…"
          aria-label="Find a card in this list"
          className={`${inputClass} rounded-full`}
        />
      )}
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => set(free.map((r) => r.key), true)} className={`${buttonSecondary} flex-1`}>
          Tick all
        </button>
        <button type="button" onClick={() => set(found.filter((r) => !locked.has(r.key)).map((r) => r.key), false)} className={`${buttonSecondary} flex-1`}>
          Untick all
        </button>
      </div>
      {unsure.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className={`${sectionTitle} px-1 text-amber-300`}>Check these ({unsure.length})</h2>
          <p className="px-1 text-sm text-ink-400">I’m not sure these belong. Tick the ones that do.</p>
          {list(unsure)}
        </section>
      )}
      {sure.length > 0 && (
        <section className="flex flex-col gap-2">
          {unsure.length > 0 && <h2 className={`${sectionTitle} px-1`}>The rest ({sure.length})</h2>}
          {list(sure)}
        </section>
      )}
      {found.length === 0 && <p className="px-1 text-sm text-ink-400">{rows.length ? 'No card matches.' : 'No cards in the list yet.'}</p>}
      <AddByHand draft={draft} onAdd={onAdd} />
    </div>
  )
}

type PickRowProps = { row: Row; rainbow: boolean; showSet: boolean; ticked: boolean; locked: boolean }

/** Its checkbox reports to the list, so ticking one card redraws only that card. */
const PickRow = memo(function PickRow({ row: { key, card, check, owned }, rainbow, showSet, ticked, locked }: PickRowProps) {
  const title = rainbow ? card.parallel || 'Base' : card.player
  const about = rainbow
    ? card.print_run && `Numbered to ${card.print_run}`
    : [`#${card.card_number}`, showSet && card.set_name, card.is_rookie && 'RC'].filter(Boolean).join(' · ')
  return (
    <li>
      <label className="flex min-h-14 cursor-pointer items-center gap-3.5 px-4 py-2.5 active:bg-ink-800">
        <input type="checkbox" value={key} checked={ticked} disabled={locked} onChange={noop} className="peer sr-only" />
        <span
          aria-hidden
          className={`grid size-7 shrink-0 place-items-center rounded-full peer-focus-visible:ring-2 peer-focus-visible:ring-accent-300 ${
            ticked ? 'bg-accent-400 text-ink-950' : 'ring-2 ring-ink-600 ring-inset'
          } ${locked ? 'opacity-50' : ''}`}
        >
          {ticked && <Icon name="check" size={16} strokeWidth={3} />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-ink-50">{title}</span>
          {about && <span className="block text-[13px] text-ink-400">{about}</span>}
          {check && <span className="block text-[13px] text-amber-300">{check}</span>}
          {owned && <span className="block text-[13px] text-accent-300">Already in your collection</span>}
          {locked && <span className="block text-[13px] text-ink-500">Photographed, so it stays</span>}
        </span>
      </label>
    </li>
  )
})
// The list's own onChange does the work.
const noop = () => {}

const NOTHING: Omit<Typed, 'set_name'> = { card_number: '', player: '', parallel: '', print_run: '' }

function AddByHand({ draft, onAdd }: { draft: Draft; onAdd: (typed: Typed) => boolean }) {
  const [typed, setTyped] = useState(NOTHING)
  const [set_name, setSet] = useState(draft.sets[0] ?? '')
  const rainbow = draft.kind === 'rainbow'
  const box = (field: keyof typeof NOTHING, label: string, numeric = false) => (
    <input
      value={typed[field]}
      onChange={(e) => setTyped({ ...typed, [field]: e.target.value })}
      aria-label={label}
      placeholder={label}
      inputMode={numeric ? 'numeric' : undefined}
      autoComplete="off"
      className={inputClass}
    />
  )
  const ready = rainbow ? typed.parallel.trim() : typed.card_number.trim() && typed.player.trim()
  return (
    <form
      className={`${panel} flex flex-col gap-3 p-4`}
      onSubmit={(e) => {
        e.preventDefault()
        if (ready && onAdd({ ...typed, set_name })) setTyped(NOTHING)
      }}
    >
      <p className="text-sm text-ink-400">{rainbow ? 'A parallel missing from the list?' : 'A card missing from the list?'}</p>
      {draft.sets.length > 1 && (
        <select value={set_name} onChange={(e) => setSet(e.target.value)} aria-label="Set" className={inputClass}>
          {draft.sets.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      )}
      <div className={`grid gap-2 ${rainbow ? 'grid-cols-[2fr_1fr]' : 'grid-cols-[1fr_2fr]'}`}>
        {rainbow ? box('parallel', 'Parallel') : box('card_number', 'Card #')}
        {rainbow ? box('print_run', 'Print run', true) : box('player', 'Player')}
      </div>
      <button type="submit" disabled={!ready} className={buttonSecondary}>
        Add to the list
      </button>
    </form>
  )
}
