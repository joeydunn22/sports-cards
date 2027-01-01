import type { ReactNode } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { CountBadge } from '../../components/CountBadge'
import { Icon } from '../../components/Icon'
import { buttonSecondary, panel, sectionTitle } from '../../components/ui'
import { NO_CARDS, useCards } from '../../hooks/useCards'
import { formatSerial } from '../../lib/format'
import type { Card } from '../../types/card'
import { CardBadges } from './CardBadges'
import { CardPhotos } from './CardPhotos'
import { isSold } from './collection'
import { copiesOf, countCopies } from './copies'
import { CopyPicker } from './CopyPicker'
import { SellPanel } from '../sell/SellPanel'
import { ValuePanel } from '../value/ValuePanel'
import { teamColors } from './teamColors'
import { TeamRule, TeamWash } from './TeamWash'

/** Router state from a list of cards: its order, for next/previous here, and whether it's about their value. */
export type CardOrder = { order?: string[]; value?: boolean }

/** One card, view first: big photos, every field that's filled in, and Edit for changes. */
export function CardDetailPage() {
  const { id } = useParams()
  const location = useLocation()
  const { data, isPending } = useCards()
  const cards = data ?? NO_CARDS
  const card = cards.find((c) => c.id === id)
  const from = location.state as CardOrder | null
  const order = from?.order
  const fromValue = Boolean(from?.value)

  if (isPending) return <p className="p-6 text-ink-400">Loading…</p>
  if (!card) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-8">
        <p className="text-ink-300">That card doesn’t exist (it may have been deleted).</p>
        <Link to="/" className={`${buttonSecondary} mt-4`}>
          Back to collection
        </Link>
      </main>
    )
  }

  const copies = copiesOf(card, cards)
  // The collection lists one copy for all of them, so any copy sits at that one's place.
  const exact = order?.indexOf(card.id) ?? -1
  const at = exact >= 0 ? exact : (order?.findIndex((o) => copies.some((c) => c.id === o)) ?? -1)

  const colors = teamColors(card.team, card)
  const version = [card.insert_name, card.parallel, card.variation].filter(Boolean).join(' · ')
  const step = (by: number) => (order && at >= 0 ? order[at + by] : undefined)
  const prev = step(-1)
  const next = step(1)

  return (
    <main className="relative isolate mx-auto max-w-3xl px-4 pt-[env(safe-area-inset-top)] pb-10 md:pt-4">
      <TeamWash colors={colors} />
      <div className="flex min-h-11 items-center justify-between">
        <Link
          to={fromValue ? '/value' : '/'}
          className="-ml-2 flex min-h-11 items-center gap-0.5 pr-2 text-[15px] font-medium text-accent-400 active:text-accent-300"
        >
          <Icon name="back" size={20} /> {fromValue ? 'Value' : 'Collection'}
        </Link>
        <div className="flex items-center gap-1">
          {order && at >= 0 && (
            <>
              <StepLink to={prev} state={location.state} label="Previous card" flip />
              <span className="px-1 text-[13px] text-ink-500 tabular-nums">
                {at + 1} / {order.length}
              </span>
              <StepLink to={next} state={location.state} label="Next card" />
            </>
          )}
          <Link
            to={`/cards/${card.id}/edit`}
            state={location.state}
            className="ml-1 flex min-h-11 items-center gap-1.5 rounded-full bg-ink-800/80 px-4 text-sm font-medium text-ink-100 backdrop-blur active:bg-ink-700"
          >
            <Icon name="edit" size={16} /> Edit
          </Link>
        </div>
      </div>

      <CardPhotos key={card.id} front={card.front_image_path} back={card.back_image_path} cardId={card.id} addMissing />
      <CopyPicker card={card} copies={copies} />

      <header className="mt-5 mb-5 flex flex-col gap-1">
        {card.team && (
          <p
            className={`text-[12px] font-semibold tracking-[0.08em] uppercase ${colors ? '' : 'text-ink-500'}`}
            style={{ color: colors?.onDark }}
          >
            {card.team}
          </p>
        )}
        <h1 className="flex items-center gap-3 text-[32px] leading-tight font-bold tracking-tight text-ink-50">
          {card.player}
          <CountBadge count={countCopies(copies)} />
        </h1>
        <p className="text-[15px] text-ink-400">
          {card.year} {card.set_name} <span className="text-ink-500">#{card.card_number}</span>
          {version && <span className="block text-ink-300">{version}</span>}
        </p>
        <div className="mt-1 empty:hidden">
          <CardBadges card={card} />
        </div>
      </header>

      <TeamRule colors={colors} />
      <Details key={card.id} card={card} copies={countCopies(copies)} openValue={fromValue} />
    </main>
  )
}

function StepLink({ to, state, label, flip }: { to?: string; state: unknown; label: string; flip?: boolean }) {
  const icon = <Icon name="back" size={20} className={flip ? '' : 'rotate-180'} />
  if (!to) {
    return (
      <span aria-hidden className="grid size-11 place-items-center text-ink-700">
        {icon}
      </span>
    )
  }
  return (
    <Link
      to={`/cards/${to}`}
      state={state}
      replace
      aria-label={label}
      className="grid size-11 place-items-center rounded-full text-ink-200 active:bg-ink-800"
    >
      {icon}
    </Link>
  )
}

const day = (d: string) =>
  new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })

/** Every field that has a value; empty ones are left out. Money sits in its own collapsed section. */
function Details({ card, copies, openValue }: { card: Card; copies: number; openValue: boolean }) {
  const grade = card.is_graded ? [card.grade_company, card.grade].filter(Boolean).join(' ') || 'Yes' : null
  const identity: [string, ReactNode][] = [
    ['Year', card.year],
    ['Set', card.set_name],
    ['Card #', card.card_number],
    ['Insert', card.insert_name || 'Base'],
    ['Parallel', card.parallel || 'Base'],
    ['Variation', card.variation],
    ['Numbered', formatSerial(card.serial_number, card.print_run) || null],
    ['Team', card.team],
    ['Sport', card.sport],
    ['Graded', grade],
    ['Cert #', card.is_graded ? card.cert_number : null],
    ['Condition', card.raw_condition],
    ['Quantity', copies > 1 ? copies : null],
    ['Added', day(card.created_at)],
  ]

  return (
    <div className="flex flex-col gap-4">
      {isSold(card) && (
        <p className="rounded-xl bg-amber-950/60 px-3 py-2 text-sm text-amber-200">Sold: not counted in the collection.</p>
      )}
      <section className={`${panel} p-4`}>
        <h2 className={`${sectionTitle} mb-3`}>Card</h2>
        <FieldList rows={identity} />
      </section>
      {card.description_id && (
        <Link to={`/cards/describe/${card.description_id}`} className={`${panel} flex min-h-14 items-center gap-3 px-4 py-3 active:bg-ink-800`}>
          <span className="min-w-0 flex-1">
            <span className="block font-medium">Added from a description</span>
            <span className="block text-[13px] text-ink-400">Change its cards, or undo it</span>
          </span>
          <Icon name="back" size={16} className="rotate-180 text-ink-600" />
        </Link>
      )}
      <ValuePanel card={card} open={openValue} />
      {!isSold(card) && <SellPanel card={card} others={copies - card.quantity} />}
    </div>
  )
}

function FieldList({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
      {rows
        .filter(([, v]) => v != null && v !== '')
        .map(([label, v]) => (
          <div key={label} className="min-w-0">
            <dt className="text-[11px] font-semibold tracking-[0.06em] text-ink-500 uppercase">{label}</dt>
            <dd className="text-[15px] break-words text-ink-100">{v}</dd>
          </div>
        ))}
    </dl>
  )
}
