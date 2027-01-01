import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Icon } from '../../components/Icon'
import { PageHeader } from '../../components/PageHeader'
import { buttonPrimary, buttonSecondary, panel } from '../../components/ui'
import { NO_CARDS, useCards } from '../../hooks/useCards'
import { NO_SCANS, useConfirmScan, useScanPolling, useScans } from '../../hooks/useScans'
import { useSessionState } from '../../hooks/useSessionState'
import { flashSaved, recordSave } from '../../lib/feedback'
import { formatSerial } from '../../lib/format'
import { CardThumb } from '../cards/CardThumb'
import { toCardInput, type CardFormValues } from '../cards/cardSchema'
import { buildSuggestions } from '../cards/suggestions'
import { sortForReview } from './extraction'
import { sheetItems, type SheetItem } from './rapidReview'
import { reviewValues } from './scanDefaults'

/** Cards per sheet: few enough to really look at each one. */
const PER_SHEET = 12
/** Cards saved at the same time. */
const AT_ONCE = 3

/**
 * Review sheet: the cards the AI had no doubt about, a dozen at a time. Untick what looks off, save the rest
 * together. Only cards on screen are ever saved; an unticked one stays in the inbox for the quick review.
 */
export function ReviewSheetPage() {
  const { data: scansData, isPending } = useScans()
  const { data: cardsData, isPending: cardsPending } = useCards()
  const scans = scansData ?? NO_SCANS
  const cards = cardsData ?? NO_CARDS
  const teams = useMemo(() => buildSuggestions(cards).team, [cards])
  const confirmScan = useConfirmScan()
  useScanPolling(scans)
  const [unticked, setUnticked] = useSessionState<string[]>('sports-cards:sheet-unticked', [])
  // Left out of an earlier sheet: they no longer take up room here.
  const [aside, setAside] = useSessionState<string[]>('sports-cards:sheet-aside', [])
  const [progress, setProgress] = useState<{ items: SheetItem[]; done: number } | null>(null)
  const [error, setError] = useState<string | null>(null)

  const items = useMemo(
    () => sheetItems(sortForReview(scans).filter((s) => !aside.includes(s.id)), cards, (s) => reviewValues(s, teams)),
    [scans, cards, teams, aside],
  )
  // While saving, the sheet stays as it was instead of filling up under the finger.
  const sheet = progress?.items ?? items.slice(0, PER_SHEET)
  const picked = sheet.filter(({ scan }) => !unticked.includes(scan.id))

  const toggle = (id: string) =>
    setUnticked((ids) => (ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]))

  async function saveAll() {
    setError(null)
    setProgress({ items: sheet, done: 0 })
    const queue = [...picked]
    const failed: string[] = []
    async function work() {
      for (let item = queue.shift(); item; item = queue.shift()) {
        try {
          await confirmScan.mutateAsync({ scan: item.scan, input: toCardInput(item.values), fills: item.fills })
          recordSave()
        } catch (err) {
          failed.push(`${item.values.player} (${err instanceof Error ? err.message : 'unknown error'})`)
        }
        setProgress((p) => p && { ...p, done: p.done + 1 })
      }
    }
    await Promise.all(Array.from({ length: AT_ONCE }, work))
    setAside((ids) => [...ids, ...sheet.filter((i) => !picked.includes(i)).map((i) => i.scan.id)])
    setProgress(null)
    if (failed.length) setError(`Couldn’t save ${failed.join(', ')}. Still in the inbox.`)
    if (failed.length < picked.length) flashSaved()
    window.scrollTo({ top: 0 })
  }

  if (isPending || cardsPending) return <p className="p-6 text-ink-400">Loading…</p>

  return (
    <main className="mx-auto max-w-3xl px-4 pt-[env(safe-area-inset-top)] pb-32 md:pt-4">
      <PageHeader
        title="Review sheet"
        subtitle={items.length > 0 ? `${items.length} clean ${items.length === 1 ? 'card' : 'cards'}` : undefined}
        backTo="/scan"
        backLabel="Inbox"
      />
      {error && <p className="mb-3 rounded-xl bg-red-950/60 px-3 py-2 text-sm text-red-300">{error}</p>}
      {sheet.length === 0 ? (
        <div className={`${panel} flex flex-col items-center gap-3 px-6 py-10 text-center`}>
          <p className="text-lg font-semibold">No clean cards left</p>
          <p className="text-sm text-ink-400">Cards with a question, and extra copies, are in the quick review.</p>
          <Link to="/scan" className={buttonPrimary}>
            Back to inbox
          </Link>
          {aside.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setAside([])
                setUnticked([])
              }}
              className={buttonSecondary}
            >
              Bring back the ones I left out
            </button>
          )}
        </div>
      ) : (
        <>
          <p className="mb-3 text-sm text-ink-400">
            The AI had no doubts about these. Compare each with its photo, and untick any that look wrong.
          </p>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {sheet.map(({ scan, values, fills }) => (
              <li key={scan.id}>
                <SheetCard
                  id={scan.id}
                  photo={scan.front_image_path}
                  values={values}
                  fills={fills != null}
                  ticked={!unticked.includes(scan.id)}
                  disabled={progress != null}
                  onToggle={() => toggle(scan.id)}
                />
              </li>
            ))}
          </ul>
          <div className="fixed inset-x-0 bottom-0 z-10 border-t border-white/[0.05] bg-ink-950/85 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-xl">
            <button
              type="button"
              disabled={progress != null || picked.length === 0}
              onClick={() => void saveAll()}
              className={`${buttonPrimary} mx-auto flex min-h-12 w-full max-w-3xl`}
            >
              <Icon name="check" size={20} />
              {progress
                ? `Saving ${progress.done} of ${picked.length}…`
                : `Save ${picked.length} ${picked.length === 1 ? 'card' : 'cards'}`}
            </button>
          </div>
        </>
      )}
    </main>
  )
}

type SheetCardProps = {
  id: string
  photo: string
  values: CardFormValues
  /** Completes a card described earlier. */
  fills: boolean
  ticked: boolean
  disabled: boolean
  onToggle: () => void
}

/** One card: its photo and everything it will be saved with. The photo opens the full form, the tick leaves it out. */
function SheetCard({ id, photo, values: v, fills, ticked, disabled, onToggle }: SheetCardProps) {
  const serial = formatSerial(v.serial_number ? Number(v.serial_number) : null, v.print_run ? Number(v.print_run) : null)
  const flags = [
    v.is_rookie && 'RC',
    v.is_first_bowman && '1st Bowman',
    v.is_auto && 'Auto',
    v.is_relic && 'Relic',
    v.is_graded && ([v.grade_company, v.grade].filter(Boolean).join(' ') || 'Graded'),
  ].filter(Boolean)
  return (
    <div className={`${panel} relative flex h-full flex-col gap-2 p-2.5 ${ticked ? '' : 'opacity-50'}`}>
      <Link to={`/scan/${id}?from=sheet`} aria-label={`Open ${v.player}`} className={disabled ? 'pointer-events-none' : ''}>
        <CardThumb path={photo} className="w-full" />
      </Link>
      <button
        type="button"
        role="checkbox"
        aria-checked={ticked}
        aria-label={`Save ${v.player}`}
        disabled={disabled}
        onClick={onToggle}
        className="absolute top-1 right-1 grid size-12 place-items-center"
      >
        <span
          className={`grid size-7 place-items-center rounded-full shadow-lg ${
            ticked ? 'bg-accent-400 text-ink-950' : 'bg-ink-950/80 ring-2 ring-ink-300 ring-inset'
          }`}
        >
          {ticked && <Icon name="check" size={16} strokeWidth={3} />}
        </span>
      </button>
      <div className="min-w-0 text-[13px] leading-snug text-ink-300">
        <p className="text-[15px] font-semibold text-ink-50">{v.player}</p>
        <p>
          {v.year} {v.set_name} #{v.card_number}
        </p>
        {v.insert_name && <p>{v.insert_name}</p>}
        <p className={v.parallel || serial ? 'font-medium text-accent-300' : 'text-ink-400'}>
          {[v.parallel || 'Base', serial].filter(Boolean).join(' ')}
        </p>
        {v.variation && <p className="font-medium text-accent-300">{v.variation}</p>}
        {fills && <p className="text-accent-400">Fills in a card you described</p>}
        <p className="text-ink-500">{[...flags, v.team || v.sport].filter(Boolean).join(' · ')}</p>
      </div>
    </div>
  )
}
