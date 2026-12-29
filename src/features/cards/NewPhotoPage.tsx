import { useEffect, useState, type ChangeEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Icon } from '../../components/Icon'
import { buttonPrimary, buttonSecondary, panel } from '../../components/ui'
import { useCards, useReplaceCardPhoto } from '../../hooks/useCards'
import { quadBox, type Outline } from '../../lib/cardFinder'
import { cropCard, findCards, loadImage, type Side } from '../../lib/photos'
import type { Card } from '../../types/card'
import { OutlineEditor } from '../scan/OutlineEditor'
import { cardTitle } from './cardText'

const size = ({ quad }: Outline) => {
  const { w, h } = quadBox(quad)
  return w * h
}

/** Takes a new photo of one side of a saved card: a retake, or a side it never had. The card's details stay as they are. */
export function NewPhotoPage() {
  const { id, side } = useParams()
  const { data, isPending } = useCards()
  const card = data?.find((c) => c.id === id)

  if (isPending) return <p className="p-6 text-ink-400">Loading…</p>
  if (!card || (side !== 'front' && side !== 'back')) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-8">
        <p className="text-ink-300">That card doesn’t exist (it may have been deleted).</p>
        <Link to="/" className={`${buttonSecondary} mt-4`}>
          Back
        </Link>
      </main>
    )
  }
  return <NewPhoto card={card} side={side} />
}

type Shot = { image: HTMLImageElement; url: string; outlines: Outline[] }

function NewPhoto({ card, side }: { card: Card; side: Side }) {
  const navigate = useNavigate()
  const replace = useReplaceCardPhoto()
  const [shot, setShot] = useState<Shot | null>(null)
  const [busy, setBusy] = useState<'finding' | 'saving' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const replacing = Boolean(side === 'front' ? card.front_image_path : card.back_image_path)
  const url = shot?.url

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
      // Something else may lie next to the card: the biggest is the one being photographed.
      const outlines = found.sort((a, b) => size(b) - size(a)).slice(0, 1)
      setShot({ image, url: URL.createObjectURL(file), outlines })
    } catch {
      setError('Couldn’t open that photo. Try taking it again.')
    } finally {
      setBusy(null)
    }
  }

  async function save() {
    if (!shot?.outlines.length) return
    setBusy('saving')
    setError(null)
    try {
      await replace.mutateAsync({ card, side, crop: await cropCard(shot.image, shot.outlines[0]) })
      navigate(`/cards/${card.id}`, { replace: true })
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
          <p className="truncate text-sm text-ink-400">{cardTitle(card)}</p>
        </div>
        <Link to={`/cards/${card.id}`} className="flex min-h-11 shrink-0 items-center px-2 text-sm font-medium text-accent-400">
          Cancel
        </Link>
      </header>

      {shot && (
        <section className={`${panel} mb-3 overflow-hidden`}>
          <OutlineEditor key={shot.url} url={shot.url} outlines={shot.outlines} single onChange={(outlines) => setShot({ ...shot, outlines })} />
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
