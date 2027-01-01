import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { inputClass } from '../../components/Field'
import { Icon } from '../../components/Icon'
import { PageHeader } from '../../components/PageHeader'
import { buttonGhost, buttonPrimary, buttonSecondary, panel } from '../../components/ui'
import { NO_CARDS, useCards } from '../../hooks/useCards'
import {
  NO_DESCRIPTIONS,
  useAddDescribed,
  useChangeDescribed,
  useDescriptions,
  useSetLists,
  useUndoDescribed,
} from '../../hooks/useDescriptions'
import { NO_KNOWN_SETS, useKnownSets } from '../../hooks/useKnownSets'
import { useSpeech } from '../../hooks/useSpeech'
import { useTeamRoster } from '../../hooks/useTeamRoster'
import type { Card, CardDescription } from '../../types/card'
import { isBaseball } from '../sets/setIndex'
import { DescribeCheck } from './DescribeCheck'
import {
  draftTitle,
  expandDraft,
  extraRow,
  hasChecklist,
  missing,
  parseDescription,
  rainbowSpot,
  rowKey,
  rowOf,
  startingTicks,
  storedDraft,
  type Draft,
  type DraftField,
  type Row,
} from './describeCards'
import { isWaiting } from './described'
import { DescribePick, type Typed } from './DescribePick'
import { buildSuggestions, getLastSport } from './suggestions'
import { standardTeam } from './teams'
import { UndoDescribed } from './UndoDescribed'

/** Many cards from a sentence, or the cards of one described before (/cards/describe/:id). */
export function DescribePage() {
  const { id } = useParams()
  const { data, isPending } = useCards()
  const descriptions = useDescriptions()
  const cards = data ?? NO_CARDS
  if (isPending || (id && descriptions.isPending)) return <p className="p-6 text-ink-400">Loading…</p>
  if (!id) return <NewDescriptions cards={cards} />
  const description = (descriptions.data ?? NO_DESCRIPTIONS).find((d) => d.id === id)
  if (!description) {
    return (
      <Page title="Change the cards" step="">
        <p className="text-ink-300">That description is gone. Its photographed cards are in your collection.</p>
      </Page>
    )
  }
  return (
    <Describe
      key={id}
      first={storedDraft(description.details, description.kind)}
      cards={cards}
      description={description}
      heading="Change the cards"
    />
  )
}

function Page({ title, step, children }: { title: string; step: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-4 px-4 pt-[env(safe-area-inset-top)] pb-32 md:pt-4">
      <div className="-mb-4">
        <PageHeader title={title} subtitle={step} backTo="/" backLabel="Collection" />
      </div>
      {children}
    </main>
  )
}

/** The buttons of each step, always in reach. */
function Bar({ children }: { children: React.ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-10 border-t border-white/[0.05] bg-ink-950/85 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-xl">
      <div className="mx-auto flex max-w-3xl gap-2">{children}</div>
    </div>
  )
}

function NewDescriptions({ cards }: { cards: Card[] }) {
  const [text, setText] = useState('')
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [at, setAt] = useState(0)
  const { data: known = NO_KNOWN_SETS } = useKnownSets()
  const speech = useSpeech({ onText: (heard) => setText((old) => [old.trim(), heard].filter(Boolean).join('\n')) })

  if (drafts[at]) {
    return (
      <Describe
        key={at}
        first={drafts[at]}
        cards={cards}
        heading={drafts.length > 1 ? `Description ${at + 1} of ${drafts.length}` : 'Add many cards'}
        onBack={() => {
          // Back to the sentences not handled yet, to word them differently.
          setText((old) => old.split('\n').filter((l) => l.trim()).slice(at).join('\n'))
          setDrafts([])
          setAt(0)
        }}
        onNext={() => {
          if (at + 1 === drafts.length) setText('')
          setAt(at + 1)
          window.scrollTo({ top: 0 })
        }}
        more={at + 1 < drafts.length}
      />
    )
  }

  function start() {
    const suggestions = buildSuggestions(cards)
    const context = {
      sets: [...new Set([...suggestions.set_name!, ...known.map((s) => s.set_name)])],
      players: suggestions.player!,
      sport: getLastSport() || 'Baseball',
    }
    setDrafts(text.split('\n').filter((line) => line.trim()).map((line) => parseDescription(line, context)))
    setAt(0)
  }

  return (
    <Page title="Add many cards" step="Nothing is added until you’ve checked it.">
      <section className={`${panel} flex flex-col gap-3 p-4`}>
        <label htmlFor="describe" className="text-[13px] font-medium text-ink-400">
          Describe the cards, one description per line
        </label>
        <textarea
          id="describe"
          rows={4}
          value={speech.listening ? [text.trim(), speech.heard].filter(Boolean).join('\n') : text}
          onChange={(e) => setText(e.target.value)}
          readOnly={speech.listening}
          placeholder={'2021 Topps MLB complete set\n2025 Yankees team set\n2014 Bowman Chrome Todd Frazier rainbow'}
          autoCorrect="off"
          spellCheck={false}
          className={`${inputClass} py-3`}
        />
        {speech.supported && (
          <button type="button" aria-pressed={speech.listening} onClick={speech.listening ? speech.stop : speech.start} className={buttonSecondary}>
            <Icon name={speech.listening ? 'stop' : 'mic'} size={18} /> {speech.listening ? 'Stop listening' : 'Say it'}
          </button>
        )}
        {speech.error && <p className="text-xs text-amber-300">{speech.error} The mic on your keyboard works too.</p>}
        <p className="text-[13px] text-ink-500">
          Complete sets and team sets work for baseball sets with a checklist. A rainbow lists every parallel, and you
          tick the ones you have.
        </p>
      </section>
      <button type="button" disabled={!text.trim() || speech.listening} onClick={start} className={buttonPrimary}>
        Next
      </button>
    </Page>
  )
}

/** Guesses that would look up the wrong thing: confirmed before any list is fetched. */
const SETTLE_FIRST: DraftField[] = ['kind', 'sets', 'player']
const STEPS = { check: 'Here’s what I understood. Change anything that’s off.', pick: 'Tick the cards you have.', last: 'One last look.', done: '' }
const count = (n: number, word = 'card') => `${n.toLocaleString()} ${n === 1 ? word : `${word}s`}`

type DescribeProps = {
  first: Draft
  cards: Card[]
  /** Set when changing the cards of an earlier description. */
  description?: CardDescription
  heading: string
  onBack?: () => void
  onNext?: () => void
  more?: boolean
}

/** One description, from what was understood to the cards added: check, pick, last look. */
function Describe({ first, cards, description, heading, onBack, onNext, more }: DescribeProps) {
  const navigate = useNavigate()
  const [draft, setDraft] = useState(first)
  const [step, setStep] = useState<keyof typeof STEPS>(description ? 'pick' : 'check')
  const [extras, setExtras] = useState<Row[]>([])
  // Null until something is ticked or unticked: the starting ticks follow the list as it loads.
  const [picked, setPicked] = useState<Set<string> | null>(null)
  const [added, setAdded] = useState<{ id: string; cards: number } | null>(null)
  const { data: known = NO_KNOWN_SETS } = useKnownSets()
  const add = useAddDescribed()
  const change = useChangeDescribed()
  const undo = useUndoDescribed()

  const unsettled = missing(draft).length > 0 || draft.guesses.some((g) => SETTLE_FIRST.includes(g))
  const queries = useSetLists(draft.year, draft.sets, draft.sport, !unsettled)
  const teamSet = draft.kind === 'team'
  const noRosters = teamSet && !isBaseball(draft.sport)
  const roster = useTeamRoster(draft.team, draft.year, teamSet && !unsettled && !noRosters)
  const loading = !unsettled && (queries.some((q) => q.isPending) || (teamSet && !noRosters && roster.isPending))
  const lists = queries.flatMap((q) => (q.data ? [q.data] : []))

  // This description's own cards, and the rest of the collection to compare with.
  const mine = useMemo(() => (description ? cards.filter((c) => c.description_id === description.id) : NO_CARDS), [cards, description])
  const others = useMemo(() => (description ? cards.filter((c) => c.description_id !== description.id) : cards), [cards, description])
  const loaded = queries.map((q) => q.dataUpdatedAt).join()
  const rows = useMemo(() => {
    const all = added ? [] : [...(unsettled ? [] : expandDraft(draft, lists, roster.data ?? null, others)), ...extras, ...mine.map(rowOf)]
    const byKey = new Map<string, Row>()
    for (const row of all) if (!byKey.has(row.key)) byKey.set(row.key, row)
    return [...byKey.values()]
    // `lists` is a new array on every render; `loaded` changes when what's in it does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, loaded, roster.data, others, extras, mine, unsettled, added])
  const locked = useMemo(() => new Set(mine.filter((c) => !isWaiting(c)).map(rowKey)), [mine])
  const starting = useMemo(
    () => new Set(description ? mine.map(rowKey) : startingTicks(draft.kind, rows)),
    [description, mine, draft.kind, rows],
  )
  const ticks = picked ?? starting
  const suggestions = useMemo(() => buildSuggestions(cards), [cards])
  const setNames = useMemo(
    () => [...new Set([...suggestions.set_name!, ...known.map((s) => s.set_name)])].sort((a, b) => a.localeCompare(b)),
    [suggestions, known],
  )

  const have = new Set(mine.map(rowKey))
  const toAdd = rows.filter((r) => ticks.has(r.key) && !have.has(r.key))
  const toRemove = mine.filter((c) => isWaiting(c) && !ticks.has(rowKey(c)))
  const left = rows.filter((r) => !ticks.has(r.key))
  const owned = left.filter((r) => r.owned).length
  const noList = draft.kind === 'rainbow' ? [] : lists.filter((l) => !hasChecklist(l))
  const needsCard = draft.kind === 'rainbow' && lists[0] != null && !rainbowSpot(draft, lists[0])?.card_number
  const saving = add.isPending || change.isPending
  const failed = add.error ?? change.error

  function go(to: keyof typeof STEPS) {
    setStep(to)
    window.scrollTo({ top: 0 })
  }

  function edit(next: Draft) {
    setDraft({ ...next, team: next.team === draft.team ? next.team : standardTeam(next.team, next) })
    // The list is another one now.
    setPicked(null)
    setExtras([])
  }

  function addByHand({ set_name, ...typed }: Typed): boolean {
    const ordered = [...lists].sort((a, b) => Number(b.set_name === set_name) - Number(a.set_name === set_name))
    const row = extraRow(draft, ordered, typed, others)
    if (!row) return false
    setPicked(new Set([...ticks, row.key]))
    if (!rows.some((r) => r.key === row.key)) setExtras((old) => [...old, row])
    return true
  }

  function save() {
    if (description) {
      change.mutate(
        { id: description.id, add: toAdd.map((r) => r.card), remove: toRemove.map((c) => c.id) },
        { onSuccess: () => navigate('/') },
      )
      return
    }
    add.mutate(
      { draft, title: draftTitle(draft), cards: toAdd.map((r) => r.card) },
      {
        onSuccess: (id) => {
          setAdded({ id, cards: toAdd.length })
          go('done')
        },
      },
    )
  }

  if (step === 'done' && added) {
    return (
      <Page title={undo.isSuccess ? 'Taken back' : 'Added'} step={draftTitle(draft)}>
        <section className={`${panel} flex flex-col gap-4 p-5`}>
          <p role="status" className="text-ink-200">
            {undo.isSuccess
              ? `${count(added.cards)} removed again.`
              : `${count(added.cards)} added, waiting for ${added.cards === 1 ? 'its photo' : 'their photos'}. Scan them whenever you like: each scan fills in the card described here.`}
          </p>
          {!undo.isSuccess && (
            <button type="button" disabled={undo.isPending} onClick={() => undo.mutate(added.id)} className={`${buttonSecondary} self-start`}>
              <Icon name="undo" size={18} /> {undo.isPending ? 'Undoing…' : 'Undo'}
            </button>
          )}
          {undo.error && <p className="text-sm text-red-300">Couldn’t undo it: {undo.error.message}</p>}
        </section>
        <div className="flex flex-col gap-2">
          <button type="button" onClick={onNext} className={buttonPrimary}>
            {more ? 'Next description' : 'Describe more'}
          </button>
          <Link to="/" className={buttonSecondary}>
            Go to the collection
          </Link>
        </div>
      </Page>
    )
  }

  const trouble = (
    <>
      {noRosters && <Note>Team sets need to know who played for the team, and I can only look that up for baseball.</Note>}
      {queries.map(
        (q, i) =>
          q.error && (
            <Note key={draft.sets[i]} retry={() => void q.refetch()}>
              Couldn’t load {draft.year} {draft.sets[i]}: {q.error.message}
            </Note>
          ),
      )}
      {noList.map((l) => {
        const query = queries.find((q) => q.data === l)
        return (
          <Note key={l.set_name} retry={query?.data?.problem ? () => void query.refetch() : undefined}>
            {query?.data?.problem
              ? `The checklist of ${draft.year} ${l.set_name} didn’t load: ${query.data.problem}`
              : `I have no full checklist for ${draft.year} ${l.set_name}, so I can’t list its cards. Is the year and set name right?`}
          </Note>
        )
      })}
      {draft.kind === 'rainbow' && lists.some((l) => l.parallels.length === 0) && (
        <Note>I know no parallels for this set yet. You can type the ones you have in the next step.</Note>
      )}
      {roster.error && (
        <Note retry={() => void roster.refetch()}>Couldn’t load the {draft.team} roster: {roster.error.message}</Note>
      )}
    </>
  )

  const skip = more && (
    <button type="button" onClick={onNext} className={`${buttonGhost} self-center`}>
      Skip this description
    </button>
  )

  if (step === 'check') {
    return (
      <Page title={heading} step={STEPS.check}>
        <DescribeCheck
          draft={draft}
          onChange={edit}
          lists={lists}
          options={{ sets: setNames, sports: suggestions.sport!, teams: suggestions.team!, players: suggestions.player! }}
        />
        {trouble}
        {!unsettled && (
          <p role="status" className="px-1 text-sm text-ink-300">
            {loading
              ? 'Looking up the cards…'
              : rows.length > 0 && `${draftTitle(draft)}: ${draft.kind === 'rainbow' ? count(rows.length, 'version') : count(rows.length, 'base card')}.`}
          </p>
        )}
        {teamSet && rows.length > 0 && (
          <p className="px-1 text-[13px] text-ink-500">
            Players come from MLB’s rosters, so a prospect who wasn’t with the big league team may be missing. You can add
            cards by hand in the next step.
          </p>
        )}
        {skip}
        <Bar>
          <button type="button" onClick={onBack} className={buttonGhost}>
            Not what I meant
          </button>
          {unsettled ? (
            <button
              type="button"
              disabled={missing(draft).length > 0}
              onClick={() => setDraft({ ...draft, guesses: [] })}
              className={`${buttonPrimary} flex-1`}
            >
              That’s right
            </button>
          ) : (
            <button
              type="button"
              disabled={loading || rows.length === 0 || needsCard}
              onClick={() => {
                setDraft({ ...draft, guesses: [] })
                go('pick')
              }}
              className={`${buttonPrimary} flex-1`}
            >
              Pick cards
            </button>
          )}
        </Bar>
      </Page>
    )
  }

  const title = description?.title ?? draftTitle(draft)
  const nothing = toAdd.length + toRemove.length === 0
  if (step === 'pick') {
    return (
      <Page title={heading} step={title}>
        {trouble}
        {loading && <p className="px-1 text-sm text-ink-400">Looking up the cards…</p>}
        <DescribePick draft={draft} rows={rows} ticks={ticks} locked={locked} onTicks={setPicked} onAdd={addByHand} />
        {skip}
        {description && (
          <div className="flex flex-wrap">
            <UndoDescribed id={description.id} waiting={mine.filter(isWaiting).length} onDone={() => navigate('/')} />
          </div>
        )}
        <Bar>
          {!description && (
            <button type="button" onClick={() => go('check')} className={buttonGhost}>
              Back
            </button>
          )}
          <button type="button" disabled={nothing} onClick={() => go('last')} className={`${buttonPrimary} flex-1 tabular-nums`}>
            {description
              ? nothing
                ? 'Nothing changed'
                : [toAdd.length && `Add ${toAdd.length}`, toRemove.length && `Remove ${toRemove.length}`].filter(Boolean).join(', ')
              : nothing
                ? 'Tick the cards you have'
                : `Next: ${count(toAdd.length)}`}
          </button>
        </Bar>
      </Page>
    )
  }

  const perSet = draft.sets.map((set) => [set, toAdd.filter((r) => r.card.set_name === set).length] as const)
  const doubtful = left.filter((r) => r.check).length
  return (
    <Page title={heading} step={STEPS.last}>
      <section className={`${panel} flex flex-col gap-3 p-5`}>
        <p className="text-lg font-semibold text-ink-50">{title}</p>
        <ul className="flex flex-col gap-1.5 text-[15px] text-ink-300">
          {toAdd.length > 0 && (
            <li className="font-semibold text-accent-300">
              Adds {count(toAdd.length)}
              {perSet.length > 1 && <span className="font-normal text-ink-400"> ({perSet.map(([s, n]) => `${n} ${s}`).join(', ')})</span>}
            </li>
          )}
          {toRemove.length > 0 && <li className="font-semibold text-red-300">Removes {count(toRemove.length)}</li>}
          {owned > 0 && <li>{count(owned)} already in your collection, not added again</li>}
          {left.length - owned > 0 && <li>{count(left.length - owned)} left out{doubtful > 0 && `, ${doubtful} of them from “Check these”`}</li>}
        </ul>
        {(toAdd.length <= 30 ? toAdd : []).length > 0 && (
          <p className="text-[13px] text-ink-500">
            {toAdd.map((r) => (draft.kind === 'rainbow' ? r.card.parallel || 'Base' : `${r.card.player} #${r.card.card_number}`)).join(' · ')}
          </p>
        )}
        {toRemove.length > 0 && toRemove.length <= 30 && (
          <p className="text-[13px] text-ink-500">
            Removed: {toRemove.map((c) => [c.player, `#${c.card_number}`, c.parallel].filter(Boolean).join(' ')).join(' · ')}
          </p>
        )}
      </section>
      {failed && <Note>Couldn’t save: {failed.message}</Note>}
      <Bar>
        <button type="button" disabled={saving} onClick={() => go('pick')} className={buttonGhost}>
          Back
        </button>
        <button type="button" disabled={saving || nothing} onClick={save} className={`${buttonPrimary} flex-1`}>
          {saving ? 'Saving…' : description ? 'Save the changes' : `Add ${count(toAdd.length)}`}
        </button>
      </Bar>
    </Page>
  )
}

function Note({ children, retry }: { children: React.ReactNode; retry?: () => void }) {
  return (
    <div className="rounded-2xl bg-amber-950/50 px-4 py-3 text-sm text-amber-200">
      <p>{children}</p>
      {retry && (
        <button type="button" onClick={retry} className="min-h-11 font-medium text-accent-400">
          Try again
        </button>
      )}
    </div>
  )
}
