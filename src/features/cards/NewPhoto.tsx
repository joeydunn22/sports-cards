import { useEffect, useState, type ChangeEvent } from 'react'
import { Icon } from '../../components/Icon'
import { buttonPrimary, buttonSecondary, panel } from '../../components/ui'
import { useGoBack } from '../../hooks/useGoBack'
import type { Box, Pixels } from '../../lib/cardDetect'
import { quadBox, savedArea, type Outline } from '../../lib/cardFinder'
import type { Quad } from '../../lib/photoEdit'
import { closeUp, findCards, loadImage, type Side } from '../../lib/photos'
import { OutlineEditor } from '../scan/OutlineEditor'
import { CornerEditor } from './CornerEditor'

const size = ({ quad }: Outline) => {
  const { w, h } = quadBox(quad)
  return w * h
}

type Shot = { image: HTMLImageElement; url: string; found: Outline[]; outlines: Outline[] }

/** A card close up: the part of the photo it shows. */
type Close = { box: Box; pixels: Pixels }

const intoBox = (quad: Quad, { x, y, w, h }: Box) => quad.map((p) => ({ x: (p.x - x) / w, y: (p.y - y) / h })) as Quad
const outOfBox = (quad: Quad, { x, y, w, h }: Box) => quad.map((p) => ({ x: x + p.x * w, y: y + p.y * h })) as Quad

type NewPhotoProps = {
  side: Side
  title: string
  /** The card already has a photo of this side. */
  replacing: boolean
  /** Where to go when done or cancelled. */
  backTo: string
  onSave: (image: HTMLImageElement, outline: Outline) => Promise<unknown>
}

/** Takes or picks a photo and the one card in it: a photo of a whole stack works too, with a tap on the card. */
export function NewPhoto({ side, title, replacing, backTo, onSave }: NewPhotoProps) {
  const goBack = useGoBack()
  const [shot, setShot] = useState<Shot | null>(null)
  const [close, setClose] = useState<Close | null>(null)
  const [busy, setBusy] = useState<'finding' | 'saving' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const url = shot?.url
  const outline = shot?.outlines[0]

  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url)
  }, [url])

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = '' // let the same file be picked again
    if (!file) return
    setBusy('finding')
    setError(null)
    try {
      const image = await loadImage(file)
      const found = await findCards(image)
      // Something else may lie next to the card: the biggest is most likely the one being photographed.
      const outlines = [...found].sort((a, b) => size(b) - size(a)).slice(0, 1)
      setClose(null)
      setShot({ image, url: URL.createObjectURL(file), found, outlines })
    } catch {
      setError('Couldn’t open that photo. Try taking it again.')
    } finally {
      setBusy(null)
    }
  }

  /** Corners set by hand are the whole truth: nothing is added round them. */
  function fitCorners(corners: Quad) {
    if (!shot || !outline || !close) return
    const quad = outOfBox(corners, close.box)
    setShot({ ...shot, outlines: [{ quad, holder: quad, flaw: outline.flaw }] })
  }

  async function save() {
    if (!shot?.outlines.length) return
    setBusy('saving')
    setError(null)
    try {
      await onSave(shot.image, shot.outlines[0])
      goBack(backTo, { replace: true })
    } catch (e) {
      setError(`Couldn’t save: ${e instanceof Error ? e.message : String(e)}`)
      setBusy(null)
    }
  }

  return (
    <main className="mx-auto max-w-3xl px-4 pt-[env(safe-area-inset-top)] pb-28 md:pt-4">
      <header className="mb-3 flex items-start justify-between gap-3 pt-2">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight">New {side} photo</h1>
          <p className="truncate text-sm text-ink-400">{title}</p>
        </div>
        <button type="button" onClick={() => goBack(backTo)} className="min-h-11 shrink-0 px-2 text-sm font-medium text-accent-400">
          Cancel
        </button>
      </header>

      {shot && (
        <section className={`${panel} mb-3 overflow-hidden`}>
          {close && outline ? (
            <>
              <p className="px-4 pt-3 text-sm text-ink-300">Drag each corner to where the photo should end. It’s cut exactly there.</p>
              <CornerEditor pixels={close.pixels} quad={intoBox(savedArea(outline), close.box)} onChange={fitCorners} />
            </>
          ) : (
            <>
              {shot.found.length !== 1 && <p className="px-4 pt-3 text-sm text-ink-300">Tap the card you want.</p>}
              <OutlineEditor key={shot.url} url={shot.url} outlines={shot.outlines} among={shot.found} single onChange={(outlines) => setShot({ ...shot, outlines })} />
            </>
          )}
          {outline && (
            <div className="px-3 pb-3">
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => setClose(close ? null : closeUp(shot.image, outline))}
                className={`${buttonSecondary} min-h-11 w-full`}
              >
                {close ? 'Back to the whole photo' : 'Fit the corners close up'}
              </button>
            </div>
          )}
        </section>
      )}
      {error && <p className="mb-3 rounded-xl bg-red-950/60 px-3 py-2 text-sm text-red-300">{error}</p>}
      <div className="grid grid-cols-2 gap-2">
        <label className={`${shot ? buttonSecondary : buttonPrimary} min-h-12 cursor-pointer`}>
          <Icon name="camera" size={18} /> {busy === 'finding' ? 'Finding card…' : shot ? 'Take again' : 'Take photo'}
          <input type="file" accept="image/*" capture="environment" onChange={pick} className="sr-only" disabled={busy !== null} />
        </label>
        <label className={`${buttonSecondary} min-h-12 cursor-pointer`}>
          <Icon name="image" size={18} /> From library
          <input type="file" accept="image/*" onChange={pick} className="sr-only" disabled={busy !== null} />
        </label>
      </div>

      {shot && (
        <div className="fixed inset-x-0 bottom-0 z-10 border-t border-ink-800 bg-ink-950/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
          <button
            type="button"
            disabled={busy !== null || shot.outlines.length === 0}
            onClick={save}
            className={`${buttonPrimary} mx-auto flex min-h-12 w-full max-w-3xl`}
          >
            {busy === 'saving' ? 'Saving…' : replacing ? `Replace ${side} photo` : `Add ${side} photo`}
          </button>
        </div>
      )}
    </main>
  )
}
