import type { ReactNode } from 'react'
import { inputClass } from '../../components/Field'
import { ToggleChip } from '../../components/ToggleChip'
import { panel } from '../../components/ui'
import { NO_PARALLELS, useSetParallels } from '../../hooks/useSetParallels'
import { formatSerial } from '../../lib/format'
import type { CardScan } from '../../types/card'
import { ParallelPicker } from '../cards/ParallelPicker'
import { toCardInput, type CardFormValues } from '../cards/cardSchema'
import { cardTitle } from '../cards/cardText'
import { cardNumbering, parallelOptions } from '../cards/parallels'
import { asExtraction, fieldNotes, readUnnumbered, type FieldNotes } from './extraction'

type Field = keyof CardFormValues
type TextField = { [K in Field]: CardFormValues[K] extends string ? K : never }[Field]

const FLAG_NAMES = [
  ['is_rookie', 'RC'],
  ['is_first_bowman', '1st Bowman'],
  ['is_auto', 'Auto'],
  ['is_relic', 'Relic'],
] as const
/** Blank, these can be typed right here instead of opening the form. */
const REQUIRED: Field[] = ['player', 'year', 'set_name', 'card_number', 'sport']

type DeckReadoutProps = {
  scan: CardScan
  values: CardFormValues
  /** The fields already answered here; they stay open so an answer can be changed. */
  answered: Partial<CardFormValues>
  onAnswer: (change: Partial<CardFormValues>) => void
}

/**
 * Every field the card will be saved with. Those the AI flagged are amber and can be settled in place:
 * the parallel from the set's own list, yes/no flags with a tap, the rest by typing.
 */
export function DeckReadout({ scan, values: v, answered, onAnswer }: DeckReadoutProps) {
  const extraction = asExtraction(scan.extraction)
  const notes: FieldNotes = extraction ? fieldNotes(extraction) : {}
  const open = (...fields: Field[]) => fields.some((f) => notes[f] || f in answered || (REQUIRED.includes(f) && !v[f]))
  const done = (...fields: Field[]) => fields.some((f) => f in answered)

  const { data: list = NO_PARALLELS } = useSetParallels(open('parallel') ? { year: v.year, set_name: v.set_name } : null)
  const serial = formatSerial(v.serial_number ? Number(v.serial_number) : null, v.print_run ? Number(v.print_run) : null)
  const flags = FLAG_NAMES.filter(([name]) => v[name]).map(([, label]) => label)
  const flagFields = FLAG_NAMES.map(([name]) => name)
  const flagNote = flagFields.map((name) => notes[name]).find(Boolean)

  const input = (field: TextField, label: string, numeric = false) => (
    <input
      aria-label={label}
      value={v[field]}
      onChange={(e) => onAnswer({ [field]: numeric ? e.target.value.replace(/\D/g, '') : e.target.value })}
      inputMode={numeric ? 'numeric' : undefined}
      autoCorrect="off"
      spellCheck={false}
      autoCapitalize="words"
      className={inputClass}
    />
  )
  const text = (field: TextField, label: string, blank = '') =>
    open(field) ? (
      <Open key={field} label={label} note={notes[field]} done={done(field)}>
        {input(field, label)}
      </Open>
    ) : (
      <Row key={field} label={label} value={v[field] || blank} />
    )

  return (
    <section className={`${panel} -mt-2 p-4`}>
      <p className="text-[13px] text-ink-500">{cardTitle(toCardInput(v))}</p>
      <h2 className="mt-0.5 text-2xl font-bold tracking-tight text-ink-50">{v.player || 'No player'}</h2>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5">
        {open('player') && text('player', 'Player')}
        {text('year', 'Year')}
        {text('set_name', 'Set')}
        {text('card_number', 'Card #')}
        {text('insert_name', 'Insert', 'Base')}
        {open('parallel') ? (
          <Open label="Parallel" note={notes.parallel} done={done('parallel')}>
            {input('parallel', 'Parallel')}
            <ParallelPicker
              options={parallelOptions(list, v)}
              base={!v.parallel.trim()}
              numbering={cardNumbering(v.print_run, extraction != null && readUnnumbered(extraction))}
              onPick={(option) =>
                onAnswer({
                  parallel: option?.parallel ?? '',
                  ...(option?.print_run != null ? { print_run: String(option.print_run) } : {}),
                })
              }
            />
          </Open>
        ) : (
          <Row label="Parallel" value={v.parallel || 'Base'} />
        )}
        {(v.variation || open('variation')) && text('variation', 'Variation')}
        {notes.serial_number || notes.print_run || 'serial_number' in answered ? (
          <Open
            label="Numbered"
            note={notes.serial_number ?? notes.print_run}
            done={done('serial_number', 'print_run')}
          >
            <div className="flex items-center gap-2">
              {input('serial_number', 'Serial number', true)}
              <span className="text-ink-500">/</span>
              {input('print_run', 'Print run', true)}
            </div>
          </Open>
        ) : (
          <Row label="Numbered" value={serial || 'No'} />
        )}
        {text('team', 'Team')}
        {text('sport', 'Sport')}
        {open(...flagFields) ? (
          <Open label="Flags" note={flagNote} done={done(...flagFields)}>
            <div className="flex flex-wrap gap-2">
              {FLAG_NAMES.map(([name, label]) => (
                <ToggleChip key={name} label={label} pressed={v[name]} onToggle={() => onAnswer({ [name]: !v[name] })} />
              ))}
            </div>
          </Open>
        ) : (
          <Row label="Flags" value={flags.join(' · ') || 'None'} />
        )}
        {open('is_graded') ? (
          <Open label="Graded" note={notes.is_graded} done={done('is_graded')}>
            <ToggleChip label="Graded" pressed={v.is_graded} onToggle={() => onAnswer({ is_graded: !v.is_graded })} />
          </Open>
        ) : (
          v.is_graded && <Row label="Graded" value="Yes" />
        )}
        {v.is_graded && (
          <>
            {text('grade_company', 'Grading company')}
            {text('grade', 'Grade')}
            {text('cert_number', 'Cert #')}
          </>
        )}
        {Number(v.quantity) > 1 && <Row label="Quantity" value={v.quantity} />}
      </dl>
      {extraction?.notes && <p className="mt-3 text-sm text-ink-400">{extraction.notes}</p>}
      {extraction?.back?.kind === 'unchecked' && <p className="mt-3 text-sm text-ink-400">{extraction.back.note}</p>}
    </section>
  )
}

const labelClass = 'text-[11px] font-semibold tracking-[0.06em] text-ink-500 uppercase'

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className={labelClass}>{label}</dt>
      <dd className={`text-[15px] break-words ${value ? 'text-ink-100' : 'text-ink-600'}`}>{value || 'Blank'}</dd>
    </div>
  )
}

/** A field to settle: amber until it's answered. */
function Open({ label, note, done, children }: { label: string; note?: string; done: boolean; children: ReactNode }) {
  return (
    <div className={`-mx-2 col-span-2 rounded-xl px-2 py-2 ${done ? 'bg-accent-400/[0.07]' : 'bg-amber-950/50'}`}>
      <dt className={labelClass}>{label}</dt>
      <dd className="mt-1 flex flex-col gap-2">{children}</dd>
      {!done && <p className="mt-1 text-xs text-amber-300">{note ?? 'Blank. Fill it in from the card.'}</p>}
    </div>
  )
}
