import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { Icon } from '../../components/Icon'
import { PageHeader } from '../../components/PageHeader'
import { buttonPrimary, buttonSecondary, panel } from '../../components/ui'
import { NO_CARDS, useCards } from '../../hooks/useCards'
import { useSessionState } from '../../hooks/useSessionState'
import { NO_SCANS, useConfirmScan, useScanPolling, useScans } from '../../hooks/useScans'
import { flashSaved, recordSave, savedThisSession } from '../../lib/feedback'
import type { CardScan } from '../../types/card'
import { CardPhotos } from '../cards/CardPhotos'
import { toCardInput, type CardFormValues } from '../cards/cardSchema'
import { findDescribed, otherParallels } from '../cards/described'
import { DescribedNotice } from '../cards/DescribedNotice'
import { buildSuggestions, rememberSport } from '../cards/suggestions'
import { DeckReadout } from './DeckReadout'
import { inboxSection, sortForReview } from './extraction'
import { quickSaveBlocker } from './rapidReview'
import { DECK_EDITS_KEY, rememberScanValues, reviewValues, type DeckEdits } from './scanDefaults'

/** How far (px) a card has to be dragged sideways to count as a swipe. */
const SWIPE = 110

/**
 * Rapid review: the inbox's ready cards one at a time, every field on show and the doubtful ones answered in place. Swipe right (or Save) to
 * save it as read, left (or Fix) to open the full form; on the photos a swipe flips front and back instead. Cards the deck can't save safely (a required
 * field still blank, a card already owned) only offer the form.
 */
export function RapidReviewPage() {
  const navigate = useNavigate()
  const { data: scansData, isPending } = useScans()
  const { data: cardsData } = useCards()
  const cards = cardsData ?? NO_CARDS
  const scans = scansData ?? NO_SCANS
  const suggestions = useMemo(() => buildSuggestions(cards), [cards])
  const confirmScan = useConfirmScan()
  useScanPolling(scans)
  // Skips last the session, so coming back from the form doesn't put them first again.
  const [skipped, setSkipped] = useSessionState<string[]>('sports-cards:deck-skipped', [])
  // Saves run in the background; the deck moves on at once.
  const [saving, setSaving] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [savedCount, setSavedCount] = useState(savedThisSession)

  const ready = useMemo(() => sortForReview(scans).filter((s) => inboxSection(s) === 'ready'), [scans])
  const queue = ready.filter((s) => !skipped.includes(s.id) && !saving.includes(s.id))
  const scan = queue[0]
  // Answers given on the card itself; the full form picks them up too.
  const [edits, setEdits] = useSessionState<DeckEdits>(DECK_EDITS_KEY, {})
  const answered = scan ? edits[scan.id] : undefined
  const values = useMemo(
    () => (scan ? { ...reviewValues(scan, suggestions.team), ...answered } : null),
    [scan, suggestions.team, answered],
  )
  // A card described earlier that this one completes, unless I say it's another copy.
  const [separate, setSeparate] = useSessionState<string[]>('sports-cards:deck-separate', [])
  const another = scan ? separate.includes(scan.id) : false
  const input = values && toCardInput(values)
  const fills = input && findDescribed(input, cards)
  const others = input && !fills ? otherParallels(input, cards) : []
  const blocker = values ? quickSaveBlocker(values, cards, another && fills != null) : null

  function save(scan: CardScan, values: CardFormValues) {
    setError(null)
    setSaving((ids) => [...ids, scan.id])
    rememberScanValues(values)
    rememberSport(values.sport)
    setSavedCount(recordSave())
    flashSaved()
    confirmScan.mutate(
      { scan, input: toCardInput(values), fills: separate.includes(scan.id) ? null : findDescribed(toCardInput(values), cards) },
      {
        onError: (err) => {
          setError(`Couldn’t save ${values.player || 'a card'}: ${err.message}. It’s back in the deck.`)
          setSaving((ids) => ids.filter((id) => id !== scan.id))
        },
      },
    )
  }

  const fix = (scan: CardScan) => navigate(`/scan/${scan.id}?from=deck`)
  const skip = (scan: CardScan) => setSkipped((ids) => [...ids, scan.id])

  // Desktop: arrow keys swipe.
  const keys = useRef({ save, fix, scan, values, blocker })
  useEffect(() => {
    keys.current = { save, fix, scan, values, blocker }
  })
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const { scan, values, blocker, save, fix } = keys.current
      if (!scan || !values || (e.target as HTMLElement).tagName === 'INPUT') return
      // Full-screen photos: the arrow keys flip those instead.
      if (document.querySelector('[role="dialog"]')) return
      if (e.key === 'ArrowRight' && !blocker) save(scan, values)
      if (e.key === 'ArrowLeft') fix(scan)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (isPending) return <p className="p-6 text-ink-400">Loading…</p>

  // Saved cards leave the inbox, so the count is what's left rather than a position.
  const subtitle = (
    <span className="tabular-nums">
      {scan ? `${queue.length} ready ${queue.length === 1 ? 'card' : 'cards'} left` : 'Ready cards'}
      {savedCount > 0 && ` · ${savedCount} saved this session`}
    </span>
  )

  return (
    <main className="mx-auto max-w-xl px-4 pt-[env(safe-area-inset-top)] pb-36 md:pt-4">
      <PageHeader title="Quick review" subtitle={subtitle} backTo="/scan" backLabel="Inbox" />
      {error && <p className="mb-3 rounded-xl bg-red-950/60 px-3 py-2 text-sm text-red-300">{error}</p>}

      {!scan || !values ? (
        <DeckDone
          skipped={ready.filter((s) => skipped.includes(s.id)).length}
          onRetrySkipped={() => setSkipped([])}
        />
      ) : (
        <>
          <SwipeCard
            key={scan.id}
            photos={<CardPhotos front={scan.front_image_path} back={scan.back_image_path} pair arrowKeys={false} />}
            onSave={blocker ? undefined : () => save(scan, values)}
            onFix={() => fix(scan)}
          >
            <DeckReadout
              scan={scan}
              values={values}
              answered={answered ?? {}}
              onAnswer={(change) => setEdits((all) => ({ ...all, [scan.id]: { ...all[scan.id], ...change } }))}
            />
          </SwipeCard>
          <div className="mt-3">
            <DescribedNotice
              fills={fills}
              separate={another}
              onSeparate={(on) => setSeparate((ids) => (on ? [...ids, scan.id] : ids.filter((id) => id !== scan.id)))}
              others={others}
              onPick={(card) =>
                setEdits((all) => ({
                  ...all,
                  [scan.id]: { ...all[scan.id], parallel: card.parallel ?? '', print_run: card.print_run ? String(card.print_run) : '' },
                }))
              }
            />
          </div>

          <div className="fixed inset-x-0 bottom-0 z-10 border-t border-white/[0.05] bg-ink-950/85 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-xl">
            <div className="mx-auto flex max-w-xl flex-col gap-2">
              {blocker && <p className="text-center text-sm text-amber-300">{blocker}: check it in the form.</p>}
              <div className="flex gap-3">
                <button type="button" onClick={() => skip(scan)} className={`${buttonSecondary} min-h-12 px-4`}>
                  Skip
                </button>
                <button
                  type="button"
                  onClick={() => fix(scan)}
                  className={`${blocker ? buttonPrimary : buttonSecondary} min-h-12 flex-1`}
                >
                  <Icon name="edit" size={18} /> {blocker ? 'Open to check' : 'Fix'}
                </button>
                {!blocker && (
                  <button type="button" onClick={() => save(scan, values)} className={`${buttonPrimary} min-h-12 flex-[2]`}>
                    <Icon name="check" size={20} /> Save
                  </button>
                )}
              </div>
              <p className="text-center text-xs text-ink-500 max-md:hidden">← fix · save →</p>
            </div>
          </div>
        </>
      )}
    </main>
  )
}

type SwipeCardProps = { photos: ReactNode; children: ReactNode; onSave?: () => void; onFix: () => void }

/**
 * The card follows a sideways drag on its details and tilts; let go past the threshold to save (right) or
 * fix (left). The photos move along but don't start a drag: swiping there flips them, and must never save.
 */
function SwipeCard({ photos, children, onSave, onFix }: SwipeCardProps) {
  const [dx, setDx] = useState(0)
  const start = useRef<{ x: number; y: number; id: number; dragging: boolean } | null>(null)

  function down(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType === 'mouse') return
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId, dragging: false }
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const s = start.current
    if (!s || s.id !== e.pointerId) return
    const x = e.clientX - s.x
    if (!s.dragging) {
      // Mostly sideways: it's a swipe (taps and vertical scrolls are left alone).
      if (Math.abs(x) < 12 || Math.abs(x) < Math.abs(e.clientY - s.y) * 1.5) return
      s.dragging = true
      e.currentTarget.setPointerCapture(e.pointerId)
    }
    setDx(onSave || x < 0 ? x : Math.min(x, 40))
  }
  function up() {
    const dragging = start.current?.dragging
    start.current = null
    if (!dragging) return
    if (dx > SWIPE && onSave) onSave()
    else if (dx < -SWIPE) onFix()
    setDx(0)
  }

  const hint = dx > 40 && onSave ? 'save' : dx < -40 ? 'fix' : null
  return (
    <div
      className={`relative ${dx === 0 ? 'transition-transform duration-200' : ''}`}
      style={{ transform: `translateX(${dx}px) rotate(${dx / 30}deg)` }}
    >
      {hint && (
        <span
          className={`pointer-events-none absolute top-3 z-10 rounded-full px-4 py-2 text-sm font-bold tracking-wide uppercase ${
            hint === 'save' ? 'left-3 bg-accent-400 text-ink-950' : 'right-3 bg-ink-100 text-ink-950'
          }`}
          style={{ opacity: Math.min(1, (Math.abs(dx) - 40) / (SWIPE - 40)) }}
        >
          {hint === 'save' ? 'Save' : 'Fix'}
        </span>
      )}
      {photos}
      <div onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} className="touch-pan-y">
        {children}
      </div>
    </div>
  )
}

function DeckDone({ skipped, onRetrySkipped }: { skipped: number; onRetrySkipped: () => void }) {
  return (
    <div className={`${panel} flex flex-col items-center gap-3 px-6 py-10 text-center`}>
      <span className="grid size-14 place-items-center rounded-full bg-accent-400/15 text-accent-400">
        <Icon name="check" size={28} />
      </span>
      <p className="text-lg font-semibold">No ready cards left</p>
      <p className="text-sm text-ink-400">
        {skipped > 0
          ? `You skipped ${skipped} ${skipped === 1 ? 'card' : 'cards'}.`
          : 'Cards that need you are still in the inbox.'}
      </p>
      <div className="flex w-full max-w-xs flex-col gap-2">
        {skipped > 0 && (
          <button type="button" onClick={onRetrySkipped} className={buttonPrimary}>
            Review skipped cards
          </button>
        )}
        <Link to="/scan" className={skipped > 0 ? buttonSecondary : buttonPrimary}>
          Back to inbox
        </Link>
      </div>
    </div>
  )
}
