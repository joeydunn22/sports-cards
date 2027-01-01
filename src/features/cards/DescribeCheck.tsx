import { useState, type ReactNode } from 'react'
import { inputClass } from '../../components/Field'
import { ToggleChip } from '../../components/ToggleChip'
import { panel } from '../../components/ui'
import { hasChecklist, KINDS, missing, playerSpots, rainbowSpot, type Draft, type DraftField, type SetList } from './describeCards'

/** The products a team's cards usually come in; others are typed. */
const TEAM_PRODUCTS = ['Topps', 'Topps Update', 'Topps Chrome', 'Bowman']

type DescribeCheckProps = {
  draft: Draft
  onChange: (draft: Draft) => void
  /** Known names, for each box. */
  options: { sets: string[]; sports: string[]; teams: string[]; players: string[] }
  lists: SetList[]
}

/** What the sentence was understood as: every part can be changed, and guesses and gaps stand out. */
export function DescribeCheck({ draft, onChange, options, lists }: DescribeCheckProps) {
  const gaps = missing(draft)
  // Changing a part settles it.
  const change = (field: DraftField, values: Partial<Draft>) =>
    onChange({ ...draft, spot: null, ...values, guesses: draft.guesses.filter((g) => g !== field) })
  // A baseball checklist that loaded settles the sport.
  const sportKnown = lists.some(hasChecklist)
  const note = (field: DraftField) =>
    gaps.includes(field) ? 'You didn’t say. Fill it in.' : draft.guesses.includes(field) ? 'My guess. Is it right?' : null

  return (
    <div className={`${panel} flex flex-col gap-4 p-4`}>
      <Part label="What is it?" note={note('kind')}>
        <div className="flex flex-wrap gap-2">
          {KINDS.map(([kind, label]) => (
            <ToggleChip key={kind} label={label} pressed={draft.kind === kind} onToggle={() => change('kind', { kind })} />
          ))}
        </div>
      </Part>
      <div className="grid grid-cols-2 gap-3">
        <TextPart label="Year" value={draft.year} note={note('year')} onCommit={(year) => change('year', { year })} />
        <TextPart
          label="Sport"
          value={draft.sport}
          note={sportKnown ? null : note('sport')}
          options={options.sports}
          onCommit={(sport) => change('sport', { sport })}
        />
      </div>
      {draft.kind === 'team' ? (
        <>
          <TextPart label="Team" value={draft.team} note={note('team')} options={options.teams} onCommit={(team) => change('team', { team })} />
          <Products draft={draft} note={note('sets') && gaps.includes('sets') ? 'Which ones? Tap one or more.' : note('sets')} options={options.sets} onChange={(sets) => change('sets', { sets })} />
        </>
      ) : (
        <TextPart
          label="Set"
          value={draft.sets.join(', ')}
          note={note('sets')}
          options={options.sets}
          onCommit={(set) => change('sets', { sets: set ? [set] : [] })}
        />
      )}
      {draft.kind === 'rainbow' && (
        <>
          <TextPart label="Player" value={draft.player} note={note('player')} options={options.players} onCommit={(player) => change('player', { player })} />
          {lists[0] && !gaps.length && <WhichCard draft={draft} list={lists[0]} onChange={onChange} />}
        </>
      )}
    </div>
  )
}

function Part({ label, note, children }: { label: string; note?: string | null; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-[13px] font-medium text-ink-400">{label}</p>
      {children}
      {note && <p className="text-xs text-amber-300">{note}</p>}
    </div>
  )
}

type TextPartProps = { label: string; value: string; note?: string | null; options?: string[]; onCommit: (value: string) => void }

/** A text box that counts once it's left, so a half-typed set is never looked up. */
function TextPart({ label, value, note, options = [], onCommit }: TextPartProps) {
  const [edit, setEdit] = useState<string | null>(null)
  const id = `describe-${label.toLowerCase().replace(/\W+/g, '-')}`
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-[13px] font-medium text-ink-400">
        {label}
      </label>
      <input
        id={id}
        list={options.length ? `${id}-list` : undefined}
        value={edit ?? value}
        onChange={(e) => setEdit(e.target.value)}
        onBlur={() => {
          if (edit != null && edit.trim() !== value) onCommit(edit.trim())
          setEdit(null)
        }}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="done"
        className={`${inputClass} ${note ? 'ring-amber-300/50' : ''}`}
      />
      {options.length > 0 && (
        <datalist id={`${id}-list`}>
          {options.map((o) => (
            <option key={o} value={o} />
          ))}
        </datalist>
      )}
      {note && <p className="text-xs text-amber-300">{note}</p>}
    </div>
  )
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** A team set's products: one or more. */
function Products({ draft, note, options, onChange }: { draft: Draft; note: string | null; options: string[]; onChange: (sets: string[]) => void }) {
  const chips = [...TEAM_PRODUCTS, ...draft.sets.filter((s) => !TEAM_PRODUCTS.some((p) => same(p, s)))]
  const has = (set: string) => draft.sets.some((s) => same(s, set))
  return (
    <>
      <Part label="From which products?" note={note}>
        <div className="flex flex-wrap gap-2">
          {chips.map((set) => (
            <ToggleChip
              key={set}
              label={set}
              pressed={has(set)}
              onToggle={() => onChange(has(set) ? draft.sets.filter((s) => !same(s, set)) : [...draft.sets, set])}
            />
          ))}
        </div>
      </Part>
      <TextPart label="Another product" value="" options={options} onCommit={(set) => set && !has(set) && onChange([...draft.sets, set])} />
    </>
  )
}

/** Which of the player's cards the rainbow is of: the checklist's, or one typed in. */
function WhichCard({ draft, list, onChange }: { draft: Draft; list: SetList; onChange: (draft: Draft) => void }) {
  const spots = playerSpots(list, draft.player)
  const picked = rainbowSpot(draft, list)
  const [typing, setTyping] = useState(false)
  const pick = (insert_name: string, card_number: string) => onChange({ ...draft, spot: { insert_name, card_number } })
  const unlisted = picked && !spots.includes(picked)
  return (
    <>
      {spots.length > 0 && (
        <Part label="Which card?" note={!picked ? 'Tap the one you mean.' : null}>
          <div className="flex flex-wrap gap-2">
            {spots.map((s) => (
              <ToggleChip
                key={`${s.insert_name}|${s.card_number}`}
                label={`${s.insert_name || 'Base'} #${s.card_number}`}
                pressed={s === picked}
                onToggle={() => pick(s.insert_name ?? '', s.card_number)}
              />
            ))}
            <ToggleChip label="Another card" pressed={Boolean(unlisted)} onToggle={() => setTyping((v) => !v)} />
          </div>
        </Part>
      )}
      {(spots.length === 0 || typing || unlisted) && (
        <div className="grid grid-cols-2 gap-3">
          <TextPart
            label="Card #"
            value={draft.spot?.card_number ?? ''}
            note={spots.length === 0 && !draft.spot?.card_number ? `${draft.player} isn’t on the checklist I have. Type the card number.` : null}
            onCommit={(n) => pick(draft.spot?.insert_name ?? '', n.replace(/^#\s*/, ''))}
          />
          <TextPart label="Insert (blank = base)" value={draft.spot?.insert_name ?? ''} onCommit={(i) => pick(i, draft.spot?.card_number ?? '')} />
        </div>
      )}
    </>
  )
}
