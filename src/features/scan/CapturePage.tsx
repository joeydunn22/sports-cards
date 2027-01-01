import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Icon } from '../../components/Icon'
import { buttonPrimary, buttonSecondary, panel } from '../../components/ui'
import { useCreateScans, useReadScans, type ScanUpload } from '../../hooks/useScans'
import { readRequest } from '../ai/requests'
import { useAiApproval } from '../ai/useAiApproval'
import { getAiModel } from './aiModel'
import { orderAcross, turnsAcross, type BulkPhoto } from './bulkPhotos'
import { cardSpots, swap } from './captureState'
import { cropAll } from './cropCards'
import { checkOutlines } from './fillIn'
import { PairGrid } from './PairGrid'
import { PhotoStep } from './PhotoStep'
import { ActionBar, Shell } from './ScanShell'
import { lastStackSport, rememberStackSport, stackToSave, type Stack } from './stack'
import { StackPicker } from './StackPicker'

type Step = 'fronts' | 'backs' | 'pairs'

const TIPS = [
  'Any number of cards, in any layout, with about a finger’s width between them.',
  'A plain dark cloth works best; carpet is fine too.',
  'Use soft, even light from the side. No flash, and no lamp straight overhead.',
  'Hold the phone flat above the cards with every card fully in the frame.',
]

export function CapturePage() {
  const navigate = useNavigate()
  const createScans = useCreateScans()
  const readScans = useReadScans()
  const ai = useAiApproval()
  const [skippedAi, setSkippedAi] = useState(false)
  const [stack, setStack] = useState<Stack>(() => ({ sport: lastStackSport(), year: '', set_name: '' }))
  const [step, setStep] = useState<Step>('fronts')
  const [fronts, setFronts] = useState<BulkPhoto[]>([])
  const [backs, setBacks] = useState<BulkPhoto[]>([])
  const [order, setOrder] = useState<number[]>([])
  const [selected, setSelected] = useState<number | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  // Kept across retries: the cut-out cards, and how many of them are already in the inbox.
  const crops = useRef<ScanUpload[] | null>(null)
  const [uploaded, setUploaded] = useState(0)

  /** Quarter turns added by hand, by the back's place among all backs. */
  const [handTurns, setHandTurns] = useState<number[]>([])

  const turns = useMemo(() => turnsAcross(fronts, backs), [fronts, backs])
  const frontSpots = useMemo(() => cardSpots(fronts, turns.front), [fronts, turns])
  const backSpots = useMemo(
    () => cardSpots(backs).map((spot, i) => ({ ...spot, turn: ((turns.back[i] ?? 0) + (handTurns[i] ?? 0)) % 4 })),
    [backs, turns, handTurns],
  )
  const countsMatch = backSpots.length === frontSpots.length
  const hasWork = fronts.length > 0 || backs.length > 0

  // Warn before a reload or tab close throws away photos that haven't been uploaded.
  useEffect(() => {
    if (!hasWork || createScans.isSuccess) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [hasWork, createScans.isSuccess])

  function changeStack(next: Stack) {
    if (next.sport !== stack.sport) rememberStackSport(next.sport)
    setStack(next)
  }

  function cancel() {
    if (hasWork && !window.confirm('Discard these photos?')) return
    navigate('/scan')
  }

  /** With a back photo for every front photo, cards missed in one are outlined from the other. */
  async function changeBacks(next: BulkPhoto[]) {
    setBacks(next)
    if (next.length <= backs.length || next.length !== fronts.length) return
    const all = await checkOutlines([...fronts, ...next], fronts.map((front, i) => ({ front, back: next[i] })))
    setFronts((now) => (now === fronts ? all.slice(0, fronts.length) : now))
    setBacks((now) => (now === next ? all.slice(fronts.length) : now))
  }

  function goToPairs(withBacks: boolean) {
    if (!withBacks) setBacks([])
    setHandTurns([])
    setOrder(orderAcross(fronts, withBacks ? backs : []))
    setSelected(null)
    crops.current = null
    setStep('pairs')
  }

  function tapBack(index: number) {
    if (uploaded > 0) return // pairs are locked once some cards are in the inbox
    if (selected === null) return setSelected(index)
    if (selected !== index) setOrder(swap(order, selected, index))
    setSelected(null)
    crops.current = null
  }

  function turnBack(at: number) {
    if (uploaded > 0) return
    setHandTurns(backSpots.map((_, i) => (handTurns[i] ?? 0) + (i === at ? 1 : 0)))
    crops.current = null
  }

  async function upload() {
    // Progress: the first half is cutting cards out and touching them up, the second half is uploading them.
    const items =
      crops.current ??
      (await cropAll(frontSpots, backs.length ? backSpots : [], order, (done, total) =>
        setProgress({ done, total: total * 2 }),
      ))
    crops.current = items
    const total = items.length * 2
    const start = uploaded
    setProgress({ done: items.length + start, total })
    await createScans.mutateAsync({
      items: items.slice(start),
      stack: stackToSave(stack),
      onProgress: (done) => {
        setUploaded(start + done)
        setProgress({ done: items.length + start + done, total })
      },
    })
    // Hand the new cards to the AI (once approved); if this fails or is declined, the inbox has a button for it.
    const model = getAiModel()
    const ok = await ai.approve(readRequest(items.length, model, ai.estimate.read(items.length, model), ai.autoLookup))
    if (ok) readScans.mutate({ model })
    else setSkippedAi(true)
  }

  function reset() {
    for (const photo of [...fronts, ...backs]) for (const url of [photo.url, photo.thumbUrl]) URL.revokeObjectURL(url)
    setFronts([])
    setBacks([])
    setOrder([])
    setProgress(null)
    setStack({ ...stack, year: '', set_name: '' })
    setStep('fronts')
    crops.current = null
    setUploaded(0)
    createScans.reset()
    readScans.reset()
    setSkippedAi(false)
  }

  if (createScans.isSuccess) {
    return (
      <Shell title="Scan cards" onCancel={() => navigate('/scan')}>
        {ai.dialog}
        <section className={`${panel} flex flex-col items-center gap-4 px-6 py-10 text-center`}>
          <span className="grid size-14 place-items-center rounded-full bg-accent-500/15 text-accent-400">
            <Icon name="check" size={30} />
          </span>
          <div>
            <p className="text-lg font-semibold">
              {frontSpots.length} {frontSpots.length === 1 ? 'card' : 'cards'} added to your inbox
            </p>
            <p className="mt-1 text-sm text-ink-400">
              {skippedAi
                ? 'They haven’t been sent to the AI. Send them from the inbox when you’re ready.'
                : readScans.isError
                ? 'They couldn’t be sent to the AI yet; you can send them from the inbox.'
                : 'The AI is reading them now. You can close the app; they’ll be waiting in your inbox.'}
            </p>
          </div>
          <div className="flex w-full max-w-xs flex-col gap-2">
            <Link to="/scan" className={buttonPrimary}>
              <Icon name="inbox" size={18} /> Go to inbox
            </Link>
            <button type="button" onClick={reset} className={buttonSecondary}>
              <Icon name="camera" size={18} /> Scan more
            </button>
          </div>
        </section>
      </Shell>
    )
  }

  return (
    <Shell title="Scan cards" onCancel={cancel}>
      {ai.dialog}
      <ol className="mb-4 grid grid-cols-3 gap-2 text-center text-xs font-medium" aria-label="Steps">
        {(['fronts', 'backs', 'pairs'] as const).map((s, i) => (
          <li
            key={s}
            aria-current={step === s ? 'step' : undefined}
            className={`rounded-full py-2 ${step === s ? 'bg-accent-500 text-ink-950' : 'bg-ink-900 text-ink-400'}`}
          >
            {i + 1}. {s === 'fronts' ? 'Fronts' : s === 'backs' ? 'Backs' : 'Check'}
          </li>
        ))}
      </ol>

      {step === 'fronts' && (
        <>
          <StackPicker stack={stack} onChange={changeStack} />
          {fronts.length === 0 && (
            <section className={`${panel} mb-3 p-4`}>
              <p className="font-semibold">Photograph the fronts</p>
              <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5 text-sm text-ink-300">
                {TIPS.map((tip) => (
                  <li key={tip}>{tip}</li>
                ))}
              </ul>
            </section>
          )}
          <PhotoStep photos={fronts} onChange={setFronts} />
          <ActionBar>
            <button
              type="button"
              disabled={frontSpots.length === 0}
              onClick={() => setStep('backs')}
              className={`${buttonPrimary} min-h-12 flex-1`}
            >
              Next: backs ({frontSpots.length} {frontSpots.length === 1 ? 'card' : 'cards'})
            </button>
          </ActionBar>
        </>
      )}

      {step === 'backs' && (
        <>
          {backs.length === 0 && (
            <section className={`${panel} mb-3 p-4`}>
              <p className="font-semibold">Now flip each card over where it lies</p>
              <p className="mt-1 text-sm text-ink-300">
                Keep the same layout and take the photos in the same order. It doesn’t matter which way you hold the phone.
                The back is where the year and card number usually are.
              </p>
            </section>
          )}
          <PhotoStep photos={backs} onChange={(next) => void changeBacks(next)} />
          {backs.length > 0 && !countsMatch && (
            <p className="mt-3 rounded-xl bg-amber-950/60 px-3 py-2 text-sm text-amber-200">
              {backSpots.length} backs for {frontSpots.length} fronts. Add or delete outlines until they match.
            </p>
          )}
          <ActionBar>
            <button type="button" onClick={() => goToPairs(false)} className={`${buttonSecondary} min-h-12 flex-1`}>
              Skip backs
            </button>
            <button
              type="button"
              disabled={backs.length === 0 || !countsMatch}
              onClick={() => goToPairs(true)}
              className={`${buttonPrimary} min-h-12 flex-[2]`}
            >
              Next: check pairs
            </button>
          </ActionBar>
        </>
      )}

      {step === 'pairs' && (
        <>
          {progress === null && <StackPicker stack={stack} onChange={changeStack} />}
          <p className="mb-3 text-sm text-ink-400">
            {backs.length
              ? 'Each row is one card. If a back is with the wrong front, tap it, then tap the one to swap with. The arrow turns a back.'
              : 'Fronts only. You can add back photos later from each card.'}
          </p>
          <PairGrid fronts={frontSpots} backs={backs.length ? backSpots : []} order={order} selected={selected} onTapBack={tapBack} onTurnBack={turnBack} />
          {createScans.isError && (
            <p className="mt-3 rounded-xl bg-red-950/60 px-3 py-2 text-sm text-red-300">
              Upload stopped: {createScans.error.message}. Cards already uploaded are in your inbox; tap Upload to
              retry the rest.
            </p>
          )}
          <ActionBar>
            <button
              type="button"
              disabled={(progress !== null && !createScans.isError) || uploaded > 0}
              onClick={() => setStep(backs.length ? 'backs' : 'fronts')}
              className={`${buttonSecondary} min-h-12 flex-1`}
            >
              Back
            </button>
            <button
              type="button"
              disabled={progress !== null && !createScans.isError}
              onClick={() => {
                createScans.reset()
                upload().catch(() => setProgress(null))
              }}
              className={`${buttonPrimary} min-h-12 flex-[2]`}
            >
              {progress && !createScans.isError
                ? `${progress.done < progress.total / 2 ? 'Fixing photos' : 'Uploading'}… ${Math.round((progress.done / progress.total) * 100)}%`
                : `Upload ${frontSpots.length} ${frontSpots.length === 1 ? 'card' : 'cards'}`}
            </button>
          </ActionBar>
        </>
      )}
    </Shell>
  )
}
