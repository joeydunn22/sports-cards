import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Icon } from '../../components/Icon'
import { ToggleChip } from '../../components/ToggleChip'
import { buttonPrimary, buttonSecondary, panel } from '../../components/ui'
import { useCreateScans, useReadScans } from '../../hooks/useScans'
import { useWakeLock } from '../../hooks/useWakeLock'
import { photoFacts } from '../../lib/photoTime'
import { readRequest } from '../ai/requests'
import { useAiApproval } from '../ai/useAiApproval'
import { getAiModel } from './aiModel'
import { BulkSheet } from './BulkSheet'
import {
  guessShotOrder,
  pairShots,
  rememberUploaded,
  shotKey,
  sortShots,
  uploadedShots,
  type BulkPhoto,
  type Sheet,
  type ShotOrder,
} from './bulkPhotos'
import { cardSpots, initialOrder } from './captureState'
import { cropAll } from './cropCards'
import { checkOutlines } from './fillIn'
import { openPhoto, type Picked } from './openPhoto'
import { matchBacks, uprightTurns } from './photoMatch'
import { ActionBar, Shell } from './ScanShell'
import { lastStackSport, rememberStackSport, stackToSave, type Stack } from './stack'
import { StackPicker } from './StackPicker'

const SHOT_ORDERS: { id: ShotOrder; label: string }[] = [
  { id: 'alternate', label: 'Front, back, front, back' },
  { id: 'halves', label: 'All fronts, then all backs' },
  { id: 'fronts', label: 'Fronts only' },
]

const SORTED_BY = { time: 'sorted by time taken', name: 'sorted by photo number', picked: 'in the order picked' }

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/**
 * A whole session's photos picked from the library at once: put in the order they were shot, paired front with
 * back, checked on one screen, then cut and uploaded one pair at a time.
 */
export function BulkPage() {
  const navigate = useNavigate()
  const createScans = useCreateScans()
  const readScans = useReadScans()
  const ai = useAiApproval()
  const [stack, setStack] = useState<Stack>(() => ({ sport: lastStackSport(), year: '', set_name: '' }))
  const [picked, setPicked] = useState<BulkPhoto[]>([])
  const [shotOrder, setShotOrder] = useState<ShotOrder>('alternate')
  const [orderChosen, setOrderChosen] = useState(false)
  const [alone, setAlone] = useState<ReadonlySet<string>>(new Set())
  const [swapped, setSwapped] = useState<ReadonlySet<string>>(new Set())
  const [backOrders, setBackOrders] = useState<Record<string, number[]>>({})
  /** Quarter turns added by hand to the backs of a pair. */
  const [handTurns, setHandTurns] = useState<Record<string, number[]>>({})
  const [finding, setFinding] = useState<{ done: number; total: number } | null>(null)
  const [unreadable, setUnreadable] = useState(0)
  /** Picked again after an earlier upload: left out unless asked for. */
  const [repeats, setRepeats] = useState<File[]>([])
  const [phase, setPhase] = useState<'check' | 'uploading' | 'stopped' | 'done'>('check')
  const [error, setError] = useState<string | null>(null)
  /** Cards in the inbox per sheet, so a retry carries on where it stopped. */
  const [uploaded, setUploaded] = useState<Record<string, number>>({})
  const [aiOutcome, setAiOutcome] = useState<'waiting' | 'sent' | 'skipped'>('waiting')
  const left = useRef(false)

  const sorted = useMemo(() => sortShots(picked), [picked])
  const sheets = useMemo(() => pairShots(sorted.photos, shotOrder, alone, swapped), [sorted, shotOrder, alone, swapped])
  const total = sheets.reduce((n, s) => n + s.front.outlines.length, 0)
  const problems = sheets.filter((s) => s.issue).length
  const uploadedCards = Object.values(uploaded).reduce((a, b) => a + b, 0)
  const started = phase !== 'check'
  useWakeLock(finding !== null || phase === 'uploading')

  // Leaving the screen stops the work after the card in hand.
  useEffect(() => {
    left.current = false
    return () => void (left.current = true)
  }, [])

  // Warn before a reload or tab close throws away the work so far.
  const unsaved = finding !== null || (picked.length > 0 && phase !== 'done')
  useEffect(() => {
    if (!unsaved) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsaved])

  // Preview copies are freed when the screen is left.
  const urls = useRef<string[]>([])
  useEffect(() => () => urls.current.forEach((url) => URL.revokeObjectURL(url)), [])

  function makeUrl(blob: Blob) {
    const url = URL.createObjectURL(blob)
    urls.current.push(url)
    return url
  }

  function pick(e: ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])]
    e.target.value = '' // let the same photos be picked again
    if (files.length) void addFiles(files, false)
  }

  async function addFiles(files: File[], again: boolean) {
    setFinding({ done: 0, total: files.length })
    if (again) setRepeats([])
    const seen = new Set(picked.map((p) => shotKey(p, p.file.size)))
    const before = again ? new Set<string>() : uploadedShots()
    const fresh: Picked[] = []
    const repeated: File[] = []
    for (const file of files) {
      const shot = { file, name: file.name, ...(await photoFacts(file)) }
      const key = shotKey(shot, file.size)
      if (seen.has(key)) continue
      seen.add(key)
      if (before.has(key)) repeated.push(file)
      else fresh.push(shot)
    }
    const added: BulkPhoto[] = []
    let failed = 0
    // One photo at a time: each takes about 50 MB while it's open.
    for (const [i, shot] of fresh.entries()) {
      if (left.current) return
      setFinding({ done: i, total: fresh.length })
      try {
        added.push(await openPhoto(shot, makeUrl))
      } catch {
        failed++
      }
    }
    const { photos } = sortShots([...picked, ...added])
    const guess = orderChosen ? shotOrder : guessShotOrder(photos)
    const all = await checkOutlines(photos, pairShots(photos, guess, alone, swapped))
    if (left.current) return
    setShotOrder(guess)
    setPicked(all)
    setUnreadable(failed)
    if (repeated.length) setRepeats((old) => [...old, ...repeated])
    setFinding(null)
  }

  function changeStack(next: Stack) {
    if (next.sport !== stack.sport) rememberStackSport(next.sport)
    setStack(next)
  }

  /** As set by hand, else by where the cards lie. */
  function orderOf({ key, front, back }: Sheet<BulkPhoto>) {
    const cards = front.outlines.length
    if (backOrders[key]?.length === cards) return backOrders[key]
    return (back && matchBacks(front, back)?.order) ?? initialOrder(cards)
  }

  /** The other way the backs could go, for a pair that's a close call. */
  function otherOrderOf(sheet: Sheet<BulkPhoto>) {
    const match = sheet.back && matchBacks(sheet.front, sheet.back)
    if (!match?.other) return null
    return orderOf(sheet).every((b, i) => b === match.other![i]) ? match.order : match.other
  }

  function turnsOf(sheet: Sheet<BulkPhoto>): { front: number[]; back: number[] } {
    if (!sheet.back) return { front: [], back: [] }
    const turns = uprightTurns(sheet.front, sheet.back, orderOf(sheet))
    const byHand = handTurns[sheet.key]?.length === turns.back.length ? handTurns[sheet.key] : []
    return { front: turns.front, back: turns.back.map((t, i) => (t + (byHand[i] ?? 0)) % 4) }
  }

  function turnBack({ key, back }: Sheet<BulkPhoto>, at: number) {
    setHandTurns((old) => {
      const turns = back!.outlines.map((_, i) => (old[key]?.length === back!.outlines.length ? old[key][i] : 0))
      turns[at] = (turns[at] + 1) % 4
      return { ...old, [key]: turns }
    })
  }

  function toggleSwap(key: string) {
    const next = new Set(swapped)
    if (!next.delete(key)) next.add(key)
    setSwapped(next)
    setBackOrders((old) => ({ ...old, [key]: [] })) // back to the usual order
    setHandTurns((old) => ({ ...old, [key]: [] }))
  }

  async function upload() {
    setPhase('uploading')
    setError(null)
    try {
      for (const sheet of sheets) {
        const { key, front, back } = sheet
        const turns = turnsOf(sheet)
        const fronts = cardSpots([front], turns.front)
        const start = uploaded[key] ?? 0
        if (start >= fronts.length) continue
        const items = await cropAll(fronts, back ? cardSpots([back], turns.back) : [], orderOf(sheet), () => {})
        if (left.current) return
        await createScans.mutateAsync({
          items: items.slice(start),
          stack: stackToSave(stack),
          onProgress: (done) => setUploaded((old) => ({ ...old, [key]: start + done })),
        })
        rememberUploaded([front, back].flatMap((p) => (p ? [shotKey(p, p.file.size)] : [])))
        if (left.current) return
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
      setPhase('stopped')
      return
    }
    setPhase('done')
    const model = getAiModel()
    const ok = await ai.approve(readRequest(total, model, ai.estimate.read(total, model), ai.autoLookup))
    if (ok) readScans.mutate({ model })
    setAiOutcome(ok ? 'sent' : 'skipped')
  }

  function cancel() {
    if (unsaved) {
      const question = uploadedCards
        ? `Stop here? ${plural(uploadedCards, 'card')} already uploaded will stay in your inbox.`
        : 'Discard these photos? They stay in your photo library.'
      if (!window.confirm(question)) return
    }
    navigate('/scan')
  }

  function reset() {
    urls.current.forEach((url) => URL.revokeObjectURL(url))
    urls.current = []
    setPicked([])
    setOrderChosen(false)
    setAlone(new Set())
    setSwapped(new Set())
    setBackOrders({})
    setHandTurns({})
    setUnreadable(0)
    setRepeats([])
    setUploaded({})
    setAiOutcome('waiting')
    setStack({ ...stack, year: '', set_name: '' })
    readScans.reset()
    setPhase('check')
  }

  if (phase === 'done') {
    return (
      <Shell title="Upload photos" onCancel={() => navigate('/scan')}>
        {ai.dialog}
        <section className={`${panel} flex flex-col items-center gap-4 px-6 py-10 text-center`}>
          <span className="grid size-14 place-items-center rounded-full bg-accent-500/15 text-accent-400">
            <Icon name="check" size={30} />
          </span>
          <div>
            <p className="text-lg font-semibold">{plural(total, 'card')} added to your inbox</p>
            <p className="mt-1 text-sm text-ink-400">
              {readScans.isError
                ? 'They couldn’t be sent to the AI yet; you can send them from the inbox.'
                : aiOutcome === 'sent'
                  ? 'The AI is reading them now. You can close the app; they’ll be waiting in your inbox.'
                  : 'They haven’t been sent to the AI. Send them from the inbox when you’re ready.'}
            </p>
          </div>
          <div className="flex w-full max-w-xs flex-col gap-2">
            <Link to="/scan" className={buttonPrimary}>
              <Icon name="inbox" size={18} /> Go to inbox
            </Link>
            <button type="button" onClick={reset} className={buttonSecondary}>
              <Icon name="image" size={18} /> Upload another stack
            </button>
          </div>
        </section>
      </Shell>
    )
  }

  let next = 0
  return (
    <Shell title="Upload photos" onCancel={cancel}>
      {ai.dialog}
      {!started && <StackPicker stack={stack} onChange={changeStack} />}

      {picked.length === 0 && !finding && (
        <section className={`${panel} mb-3 p-4`}>
          <p className="font-semibold">Pick all of one stack’s photos at once</p>
          <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5 text-sm text-ink-300">
            <li>Take them with your normal camera: the fronts, then flip each card over where it lies and take the backs.</li>
            <li>Pick them in any order. They’re sorted by the time each was taken, and it doesn’t matter which way you held the phone.</li>
            <li>Stacks of different sports: upload one stack at a time, or choose Mixed.</li>
          </ul>
        </section>
      )}

      {finding && (
        <section className={`${panel} mb-3 p-4`} role="status">
          <p className="font-semibold">
            Finding cards… photo {Math.min(finding.done + 1, finding.total)} of {finding.total}
          </p>
          <Bar share={finding.total ? finding.done / finding.total : 0} />
          <p className="mt-2 text-sm text-ink-400">Keep this screen open.</p>
        </section>
      )}

      {!finding && repeats.length > 0 && !started && (
        <div className="mb-3 flex flex-col items-start gap-2 rounded-xl bg-ink-900 p-3 text-sm text-ink-300">
          <p>{plural(repeats.length, 'photo')} left out: already uploaded from this phone.</p>
          <button type="button" onClick={() => void addFiles(repeats, true)} className={buttonSecondary}>
            Add anyway
          </button>
        </div>
      )}
      {unreadable > 0 && (
        <p className="mb-3 rounded-xl bg-red-950/60 px-3 py-2 text-sm text-red-300">
          {plural(unreadable, 'photo')} couldn’t be opened and {unreadable === 1 ? 'is' : 'are'} missing below. Pick{' '}
          {unreadable === 1 ? 'it' : 'them'} again.
        </p>
      )}

      {picked.length > 0 && !finding && !started && (
        <>
          <div role="group" aria-label="How did you shoot them?" className="mb-3 flex flex-wrap gap-2">
            <p className="w-full font-semibold">How did you shoot them?</p>
            {SHOT_ORDERS.map(({ id, label }) => (
              <ToggleChip
                key={id}
                label={label}
                pressed={shotOrder === id}
                onToggle={() => {
                  setShotOrder(id)
                  setOrderChosen(true)
                }}
              />
            ))}
          </div>
          {sorted.by === 'picked' && (
            <p className="mb-3 rounded-xl bg-amber-950/60 px-3 py-2 text-sm text-amber-200">
              These photos don’t say when they were taken, so they’re in the order you picked them. Check the pairs.
            </p>
          )}
          <p className="mb-3 text-sm text-ink-400">
            {plural(picked.length, 'photo')}, {plural(total, 'card')}. Check that each front is next to its own back.
          </p>
        </>
      )}

      {started && (
        <section className={`${panel} mb-3 p-4`} role="status">
          <p className="font-semibold">
            {uploadedCards} of {plural(total, 'card')} uploaded
          </p>
          <Bar share={total ? uploadedCards / total : 0} />
          <p className="mt-2 text-sm text-ink-400">
            {error ? `Upload stopped: ${error}. Tap Try again to carry on where it stopped.` : 'Keep this screen open until it’s done.'}
          </p>
        </section>
      )}

      {picked.length > 0 && !finding && (
        <p className="mb-2 text-xs text-ink-500">
          v{__BUILD__.version ?? 'dev'} · {SORTED_BY[sorted.by]}
        </p>
      )}
      <div className="flex flex-col gap-3">
        {!finding &&
          sheets.map((sheet) => {
            const cards = sheet.front.outlines.length
            const first = next
            next += cards
            return (
              <BulkSheet
                key={sheet.key}
                sheet={sheet}
                first={first}
                order={orderOf(sheet)}
                turns={turnsOf(sheet)}
                onTurnBack={(at) => turnBack(sheet, at)}
                otherOrder={otherOrderOf(sheet)}
                locked={started}
                done={cards > 0 && uploaded[sheet.key] === cards}
                onOutlines={(id, outlines) => setPicked((old) => old.map((p) => (p.id === id ? { ...p, outlines } : p)))}
                onOrder={(order) => setBackOrders((old) => ({ ...old, [sheet.key]: order }))}
                onRemove={(id) => setPicked((old) => old.filter((p) => p.id !== id))}
                onSwap={() => toggleSwap(sheet.key)}
                onNoBack={() => setAlone(new Set([...alone, sheet.front.id]))}
              />
            )
          })}
      </div>

      {!started && !finding && (
        <label className={`${picked.length ? buttonSecondary : buttonPrimary} mt-3 min-h-14 w-full cursor-pointer`}>
          <Icon name="image" size={20} /> {picked.length ? 'Add more photos' : 'Choose photos'}
          <input type="file" accept="image/*" multiple onChange={pick} className="sr-only" />
        </label>
      )}

      {picked.length > 0 && !finding && (
        <ActionBar>
          <button
            type="button"
            disabled={phase === 'uploading' || problems > 0 || total === 0}
            onClick={() => void upload()}
            className={`${buttonPrimary} min-h-12 flex-1`}
          >
            {phase === 'uploading'
              ? `Uploading… ${Math.round((uploadedCards / total) * 100)}%`
              : phase === 'stopped'
                ? 'Try again'
                : problems > 0
                  ? `${plural(problems, 'pair')} to fix first`
                  : `Upload ${plural(total, 'card')}`}
          </button>
        </ActionBar>
      )}
    </Shell>
  )
}

function Bar({ share }: { share: number }) {
  return (
    <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-ink-800">
      <div className="h-full rounded-full bg-accent-400 transition-[width]" style={{ width: `${share * 100}%` }} />
    </div>
  )
}
