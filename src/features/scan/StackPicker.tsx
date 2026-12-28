import { useMemo, useState } from 'react'
import { Field, inputClass } from '../../components/Field'
import { ToggleChip } from '../../components/ToggleChip'
import { panel } from '../../components/ui'
import { NO_CARDS, useCards } from '../../hooks/useCards'
import { distinctValues } from '../cards/collection'
import { sportChoices, type Stack } from './stack'

type StackPickerProps = { stack: Stack; onChange: (stack: Stack) => void }

/** What's in this stack: one tap for the sport, and optionally the year or set when every card shares it. */
export function StackPicker({ stack, onChange }: StackPickerProps) {
  const { data: cards = NO_CARDS } = useCards()
  const choices = useMemo(() => sportChoices(distinctValues(cards, 'sport')), [cards])
  const sets = useMemo(() => distinctValues(cards, 'set_name'), [cards])
  const [open, setOpen] = useState(Boolean(stack.year || stack.set_name))
  return (
    <section className={`${panel} mb-3 flex flex-col gap-3 p-4`}>
      <div role="group" aria-label="What’s in this stack?" className="flex flex-wrap gap-2">
        <p className="w-full font-semibold">What’s in this stack?</p>
        {choices.map(({ sport, label }) => (
          <ToggleChip
            key={label}
            label={label}
            pressed={stack.sport === sport}
            onToggle={() => onChange({ ...stack, sport })}
          />
        ))}
      </div>
      {open ? (
        <div className="grid grid-cols-[6rem_1fr] gap-3">
          <Field label="Year" htmlFor="stack-year">
            <input
              id="stack-year"
              className={inputClass}
              value={stack.year}
              autoComplete="off"
              placeholder="2023"
              onChange={(e) => onChange({ ...stack, year: e.target.value })}
            />
          </Field>
          <Field label="Set" htmlFor="stack-set">
            <input
              id="stack-set"
              className={inputClass}
              value={stack.set_name}
              autoComplete="off"
              list="stack-sets"
              placeholder="Topps Chrome"
              onChange={(e) => onChange({ ...stack, set_name: e.target.value })}
            />
          </Field>
          <datalist id="stack-sets">
            {sets.map((set) => (
              <option key={set} value={set} />
            ))}
          </datalist>
          <p className="col-span-2 text-xs text-ink-500">Fill in only what every card in the stack shares.</p>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="min-h-11 self-start text-sm font-medium text-accent-400"
        >
          All from one year or set?
        </button>
      )}
    </section>
  )
}
