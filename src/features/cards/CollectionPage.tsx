import type { SortingState } from '@tanstack/react-table'
import { useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { BackLink } from '../../components/BackLink'
import { inputClass } from '../../components/Field'
import { Icon } from '../../components/Icon'
import { PageHeader } from '../../components/PageHeader'
import { VersionTag } from '../../components/VersionTag'
import { WorkingNote } from '../../components/WorkingNote'
import { buttonPrimary, buttonSecondary } from '../../components/ui'
import { NO_CARDS, useCards } from '../../hooks/useCards'
import { NO_DESCRIPTIONS, useDescriptions } from '../../hooks/useDescriptions'
import { useGoBack } from '../../hooks/useGoBack'
import { usePageScroll } from '../../hooks/usePageScroll'
import { useSavedFilters } from '../../hooks/useSavedFilters'
import { useSessionState } from '../../hooks/useSessionState'
import { useStraightenPhotos } from '../../hooks/useStraightenPhotos'
import { searchCards } from './cardSearch'
import { CardList, CardTable } from './CardTable'
import {
  countActiveFilters,
  emptyFilters,
  filterCards,
  groupCards,
  groupKey,
  summarize,
  type CardFilters,
  type CardGroup,
  type GroupBy,
} from './collection'
import { groupCopies } from './copies'
import { describedSets, withoutWaiting } from './described'
import { DescribedSetHeader, DescribedSetList } from './DescribedSets'
import { FilterPanel } from './FilterPanel'
import { GroupList } from './GroupList'
import { QuickFilters } from './QuickFilters'
import { DEFAULT_SORTING, SORT_OPTIONS, useCardTable } from './useCardTable'

/** While searching, the list keeps the search's own order until another sort is picked. */
const BEST_MATCH: SortingState = []

const sortKey = (s: SortingState) => s.map((c) => `${c.id}:${c.desc}`).join(',')

type View = 'cards' | GroupBy

const VIEWS: [View, string, string][] = [
  ['cards', 'Cards', 'entry'],
  ['set', 'Sets', 'set'],
  ['player', 'Players', 'player'],
  ['team', 'Teams', 'team'],
]

/**
 * A set, player, team or described set that was opened from the list (router state). Each is a step of its own
 * in the phone's history, so the back button and the back swipe both return to the list it came from.
 */
type OpenList = {
  group?: { by: GroupBy; key: string; label: string }
  describedSet?: string
  /** What the list was filtered by when this was opened. From then on each has its own. */
  filters?: CardFilters
}

export function CollectionPage() {
  const { data } = useCards()
  const straightening = useStraightenPhotos('cards', data ?? NO_CARDS)
  const { key, state } = useLocation()
  const open = state as OpenList | null
  const inside = Boolean(open?.group || open?.describedSet)
  return <CollectionList key={inside ? key : 'all'} id={inside ? `:${key}` : ''} from={inside ? open! : {}} straightening={straightening} />
}

type CollectionListProps = {
  /** Keeps what's remembered for an opened set apart from the whole collection's. */
  id: string
  from: OpenList
  straightening: number
}

function CollectionList({ id, from, straightening }: CollectionListProps) {
  const { group } = from
  const navigate = useNavigate()
  const goBack = useGoBack()
  usePageScroll()
  const { data, isPending, error } = useCards()
  const allCards = data ?? NO_CARDS
  const { data: descriptions = NO_DESCRIPTIONS } = useDescriptions()
  // A described set that's open: everything below works on its cards only.
  const sets = useMemo(() => describedSets(allCards, descriptions), [allCards, descriptions])
  const open = sets.find((s) => s.description.id === from.describedSet)
  const openId = open?.description.id
  const cards = useMemo(
    () =>
      openId || group
        ? allCards.filter((c) => (!openId || c.description_id === openId) && (!group || groupKey(c, group.by) === group.key))
        : allCards,
    [allCards, openId, group],
  )
  const [filters, saveFilters] = useSessionState<CardFilters>(`sports-cards:filters${id}`, from.filters ?? emptyFilters)
  const [sorting, setSorting] = useSessionState<SortingState>('sports-cards:sorting', DEFAULT_SORTING)
  const [searchSorting, setSearchSorting] = useSessionState<SortingState>('sports-cards:search-sorting', BEST_MATCH)
  const [showFilters, setShowFilters] = useState(false)
  const [view, setView] = useSessionState<View>(`sports-cards:view${id}`, 'cards')
  const saved = useSavedFilters()

  const found = useMemo(() => searchCards(cards, filters.search), [cards, filters.search])
  const filtered = useMemo(() => filterCards(cards, filters, found), [cards, filters, found])
  const groups = useMemo(() => (view === 'cards' ? [] : groupCards(filtered, view, found)), [filtered, view, found])
  const summary = useMemo(() => summarize(cards), [cards])
  const activeSorting = found ? searchSorting : sorting
  const changeSorting = found ? setSearchSorting : setSorting
  const activeFilters = countActiveFilters(filters)
  // Plainly browsing, a described set is one entry; a search or filter finds every card in it.
  const plain = !open && !group && !filters.search.trim() && activeFilters === 0
  const listed = useMemo(() => (plain ? withoutWaiting(filtered, sets) : filtered), [plain, filtered, sets])
  // Copies of one card are a single entry with a count.
  const entries = useMemo(() => groupCopies(listed), [listed])
  const allEntries = useMemo(() => groupCopies(cards).length, [cards])
  const table = useCardTable(entries, activeSorting, changeSorting)
  const currentSort = sortKey(activeSorting)
  const sortOptions = found ? [{ label: 'Best match', sorting: BEST_MATCH }, ...SORT_OPTIONS] : SORT_OPTIONS

  function setFilters(next: CardFilters) {
    saveFilters(next)
    // Each new search starts at Best match again.
    if (!next.search.trim()) setSearchSorting(BEST_MATCH)
  }

  const headerActions = (
    <div className="flex items-center gap-3">
      <VersionTag />
      <Link to="/cards/new" className={`${buttonPrimary} max-md:hidden`}>
        <Icon name="plus" size={18} /> Add card
      </Link>
    </div>
  )

  if (isPending) return <CollectionSkeleton />
  if (error) {
    return (
      <main className="mx-auto max-w-6xl px-4 pt-6">
        <p className="rounded-xl bg-red-950/50 p-4 text-red-300">Couldn’t load cards: {error.message}</p>
      </main>
    )
  }

  const openList = (list: OpenList) => navigate('/', { state: list })
  const openGroup = ({ key, label }: CardGroup) =>
    openList({ describedSet: openId, group: { by: view as GroupBy, key, label }, filters })
  const noun = VIEWS.find(([v]) => v === view)![2]
  const shownCount = view === 'cards' ? entries.length : groups.length
  const countLine =
    view !== 'cards'
      ? `${groups.length.toLocaleString()} ${groups.length === 1 ? noun : `${noun}s`}`
      : filtered.length === cards.length
        ? `${(plain ? entries.length : allEntries).toLocaleString()} ${(plain ? entries.length : allEntries) === 1 ? 'entry' : 'entries'}`
        : `Showing ${entries.length} of ${allEntries}`

  const subtitle = [
    plural(summary.totalCards, 'card'),
    group?.by !== 'player' && plural(summary.players, 'player'),
    group?.by !== 'set' && plural(summary.sets, 'set'),
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <main className="mx-auto max-w-6xl px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-6 md:pt-8">
      {group && <BackLink to="/">{VIEWS.find(([v]) => v === group.by)![1]}</BackLink>}
      <PageHeader
        title={group?.label ?? 'Collection'}
        subtitle={<span className="tabular-nums">{subtitle}</span>}
        actions={headerActions}
      />
      {straightening > 0 && (
        <WorkingNote>
          Straightening photos: {straightening} {straightening === 1 ? 'card' : 'cards'} to go. Keep the app open.
        </WorkingNote>
      )}

      {open && !group && (
        <DescribedSetHeader
          set={open}
          onlyWaiting={filters.flags.includes('no_photo')}
          onOnlyWaiting={(on) => setFilters({ ...filters, flags: on ? [...filters.flags, 'no_photo'] : filters.flags.filter((f) => f !== 'no_photo') })}
          onClose={() => goBack('/')}
        />
      )}

      {allCards.length === 0 ? (
        <EmptyCollection />
      ) : (
        <>
          {/* Search stays in reach while scrolling a long list */}
          <div className="sticky top-[env(safe-area-inset-top)] z-10 -mx-4 mb-2 bg-ink-950/85 px-4 pt-2 pb-2 backdrop-blur-xl md:top-14">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Icon
                  name="search"
                  size={18}
                  className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-500"
                />
                <input
                  type="search"
                  value={filters.search}
                  onChange={(e) => setFilters({ ...filters, search: e.target.value })}
                  placeholder="Search player, set, team…"
                  aria-label="Search cards"
                  className={`${inputClass} rounded-full pl-10`}
                />
              </div>
              <button
                type="button"
                aria-expanded={showFilters}
                aria-label={`Filters${activeFilters ? ` (${activeFilters} active)` : ''}`}
                onClick={() => setShowFilters((v) => !v)}
                className={`relative grid min-h-11 w-11 shrink-0 place-items-center rounded-full transition-colors ${
                  activeFilters || showFilters
                    ? 'bg-accent-400 text-ink-950'
                    : 'bg-ink-900 text-ink-300 ring-1 ring-white/[0.06]'
                }`}
              >
                <Icon name="sliders" size={19} />
                {activeFilters > 0 && (
                  <span className="absolute -top-1 -right-1 grid size-5 place-items-center rounded-full bg-ink-50 text-[11px] font-bold text-ink-950 ring-2 ring-ink-950">
                    {activeFilters}
                  </span>
                )}
              </button>
            </div>
          </div>

          {showFilters && (
            <div className="mb-3">
              <FilterPanel cards={cards} filters={filters} onChange={setFilters} saved={saved} />
            </div>
          )}

          <QuickFilters filters={filters} saved={saved.list} onChange={setFilters} />

          {!group && (
            <div className="mb-3 grid grid-cols-4 rounded-full bg-ink-900 p-1 ring-1 ring-white/[0.04]" role="group" aria-label="View">
              {VIEWS.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={view === value}
                  onClick={() => setView(value)}
                  className={`min-h-10 rounded-full text-sm font-medium transition-colors ${
                    view === value ? 'bg-ink-700 text-ink-50' : 'text-ink-400 active:text-ink-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          <div className="mb-2 flex min-h-11 items-center justify-between gap-3 text-[13px] text-ink-500">
            <div className="flex items-center gap-1">
              <p className="tabular-nums">{countLine}</p>
              {activeFilters > 0 && shownCount > 0 && (
                <button
                  type="button"
                  onClick={() => setFilters({ ...emptyFilters, search: filters.search })}
                  className="min-h-11 px-2 font-medium text-accent-400"
                >
                  Clear filters
                </button>
              )}
            </div>
            <label className={`relative items-center md:hidden ${view === 'cards' ? 'flex' : 'hidden'}`}>
              <span className="sr-only">Sort by</span>
              <select
                value={currentSort}
                onChange={(e) => {
                  const option = sortOptions.find((o) => sortKey(o.sorting) === e.target.value)
                  if (option) changeSorting(option.sorting)
                }}
                className="min-h-11 appearance-none bg-transparent pr-5 pl-2 text-right font-medium text-ink-200"
              >
                {!sortOptions.some((o) => sortKey(o.sorting) === currentSort) && (
                  <option value={currentSort}>Custom</option>
                )}
                {sortOptions.map((o) => (
                  <option key={o.label} value={sortKey(o.sorting)}>
                    {o.label}
                  </option>
                ))}
              </select>
              <Icon name="chevron" size={14} className="pointer-events-none absolute right-0 text-ink-500" />
            </label>
          </div>

          {plain && view === 'cards' && <DescribedSetList sets={sets} onOpen={(describedSet) => openList({ describedSet })} />}

          {found?.close && shownCount > 0 && (
            <p className="mb-3 text-sm text-ink-300">No exact match. Showing the closest.</p>
          )}

          {shownCount === 0 && plain && view === 'cards' && sets.length > 0 ? null : shownCount === 0 ? (
            <div className="px-6 py-14 text-center">
              <p className="text-ink-300">No cards match.</p>
              {(activeFilters > 0 || filters.search.trim()) && (
                <button
                  type="button"
                  onClick={() => setFilters({ ...emptyFilters })}
                  className="mt-2 min-h-11 text-sm font-medium text-accent-400"
                >
                  Clear search and filters
                </button>
              )}
            </div>
          ) : view !== 'cards' ? (
            <GroupList groups={groups} by={view} onPick={openGroup} />
          ) : (
            <>
              <div className="md:hidden">
                <CardList table={table} />
              </div>
              <div className="hidden md:block">
                <CardTable table={table} />
              </div>
            </>
          )}
        </>
      )}
    </main>
  )
}

const plural = (n: number, word: string) => `${n.toLocaleString()} ${n === 1 ? word : `${word}s`}`

function EmptyCollection() {
  return (
    <div className="flex flex-col items-center gap-5 px-6 py-16 text-center">
      <span className="grid size-16 place-items-center rounded-3xl bg-accent-400/10 text-accent-400 ring-1 ring-accent-400/20">
        <Icon name="cards" size={28} />
      </span>
      <div>
        <p className="text-xl font-semibold tracking-tight">Start your collection</p>
        <p className="mt-1 text-sm text-ink-400">Scan a stack with your camera, or add one by hand.</p>
      </div>
      <div className="flex w-full max-w-xs flex-col gap-2">
        <Link to="/scan" className={buttonPrimary}>
          <Icon name="camera" size={18} /> Scan cards
        </Link>
        <Link to="/cards/new" className={buttonSecondary}>
          <Icon name="plus" size={18} /> Add a card
        </Link>
        <Link to="/more" className="min-h-11 content-center text-sm text-ink-400">
          or import a spreadsheet
        </Link>
      </div>
    </div>
  )
}

function CollectionSkeleton() {
  return (
    <main className="mx-auto max-w-6xl animate-pulse px-4 pt-[max(1.5rem,env(safe-area-inset-top))] md:pt-6" aria-busy>
      <span className="sr-only">Loading your collection…</span>
      <div className="mb-2 h-9 w-44 rounded-lg bg-ink-900" />
      <div className="mb-6 h-4 w-56 rounded bg-ink-900" />
      <div className="mb-4 h-11 rounded-full bg-ink-900" />
      <div className="h-96 rounded-2xl bg-ink-900" />
    </main>
  )
}
