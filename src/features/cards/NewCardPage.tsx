import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router'
import { Icon } from '../../components/Icon'
import { PageHeader } from '../../components/PageHeader'
import { panel } from '../../components/ui'
import { NO_CARDS, useCards, useCreateCard } from '../../hooks/useCards'
import { NO_KNOWN_SETS, useKnownSets } from '../../hooks/useKnownSets'
import { flashSaved, recordSave } from '../../lib/feedback'
import { useAiApproval } from '../ai/useAiApproval'
import { useParallelLookup } from '../sets/useParallelLookup'
import { useSetHelp } from '../sets/useSetHelp'
import { CardForm } from './CardForm'
import { emptyCardForm, toCardInput, type CardFormValues } from './cardSchema'
import { buildSuggestions, getLastSport, rememberSport } from './suggestions'

export function NewCardPage() {
  const { data } = useCards()
  const cards = data ?? NO_CARDS
  // The set's checklist (saved cards, Cardpedia, earlier searches) joins these when the form fills in.
  const setHelp = useSetHelp()
  const ai = useAiApproval()
  const parallelLookup = useParallelLookup(ai)
  const createCard = useCreateCard()
  const navigate = useNavigate()
  const suggestions = useMemo(() => buildSuggestions(cards), [cards])
  // Sets on the Sets page, so the voice box knows a set before any card from it is saved.
  const { data: known = NO_KNOWN_SETS } = useKnownSets()
  const knownSets = useMemo(() => known.map((s) => s.set_name), [known])
  const initialValues = useMemo(() => ({ ...emptyCardForm, sport: getLastSport() }), [])

  async function handleSubmit(values: CardFormValues, { addAnother }: { addAnother: boolean }) {
    const input = toCardInput(values)
    await createCard.mutateAsync(input)
    recordSave()
    flashSaved()
    rememberSport(input.sport)
    if (!addAnother) navigate('/')
  }

  return (
    <main className="mx-auto max-w-3xl px-4 pt-[env(safe-area-inset-top)] md:pt-4">
      <PageHeader title="Add card" backTo="/" backLabel="Collection" />
      <Link to="/cards/describe" className={`${panel} mb-5 flex min-h-14 items-center gap-3 px-4 py-3 active:bg-ink-800`}>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-ink-50">Add many cards</span>
          <span className="block text-[13px] text-ink-400">A complete set, a team set or a rainbow, from one sentence</span>
        </span>
        <Icon name="back" size={16} className="rotate-180 text-ink-600" />
      </Link>
      <CardForm
        mode="new"
        initialValues={initialValues}
        suggestions={suggestions}
        duplicates={{ cards, askOnSave: true }}
        autofillFrom={cards}
        setHelp={setHelp}
        knownSets={knownSets}
        lookUpParallels={parallelLookup}
        onSubmit={handleSubmit}
      />
      {ai.dialog}
    </main>
  )
}
