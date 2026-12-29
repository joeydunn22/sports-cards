import { useState, type ChangeEvent } from 'react'
import { Icon } from '../../components/Icon'
import { buttonPrimary, buttonSecondary, panel } from '../../components/ui'
import type { Outline } from '../../lib/cardFinder'
import { findCards, loadImage } from '../../lib/photos'
import type { CapturedPhoto } from './captureState'
import { OutlineEditor } from './OutlineEditor'

type PhotoStepProps = {
  photos: CapturedPhoto[]
  onChange: (photos: CapturedPhoto[]) => void
}

/** Add photos for one side (fronts or backs) and check that every card was found. */
export function PhotoStep({ photos, onChange }: PhotoStepProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function addFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])]
    e.target.value = '' // let the same file be picked again
    if (files.length === 0) return
    setBusy(true)
    setError(null)
    const added: CapturedPhoto[] = []
    try {
      for (const file of files) {
        const img = await loadImage(file)
        const outlines = await findCards(img)
        added.push({
          id: crypto.randomUUID(),
          file,
          url: URL.createObjectURL(file),
          width: img.naturalWidth,
          height: img.naturalHeight,
          outlines,
        })
      }
    } catch {
      setError('Couldn’t open one of those photos. Try taking it again.')
    } finally {
      setBusy(false)
      onChange([...photos, ...added])
    }
  }

  function setOutlines(id: string, outlines: Outline[]) {
    onChange(photos.map((p) => (p.id === id ? { ...p, outlines } : p)))
  }

  function remove(id: string) {
    const photo = photos.find((p) => p.id === id)
    if (photo) URL.revokeObjectURL(photo.url)
    onChange(photos.filter((p) => p.id !== id))
  }

  // Card numbers run on across photos: photo 2 starts where photo 1 left off.
  const firstNumbers = photos.map((_, i) => photos.slice(0, i).reduce((n, p) => n + p.outlines.length, 0))
  return (
    <div className="flex flex-col gap-3">
      {photos.map((photo, i) => (
        <section key={photo.id} className={`${panel} relative overflow-hidden`}>
          <OutlineEditor
            url={photo.url}
            outlines={photo.outlines}
            first={firstNumbers[i]}
            onChange={(outlines) => setOutlines(photo.id, outlines)}
          />
          <button
            type="button"
            onClick={() => remove(photo.id)}
            className="min-h-11 w-full border-t border-ink-800 text-sm text-ink-400"
          >
            Remove photo
          </button>
        </section>
      ))}

      {error && <p className="rounded-xl bg-red-950/60 px-3 py-2 text-sm text-red-300">{error}</p>}

      <div className="grid grid-cols-2 gap-2">
        <label className={`${photos.length ? buttonSecondary : buttonPrimary} min-h-12 cursor-pointer`}>
          <Icon name="camera" size={18} /> {busy ? 'Finding cards…' : 'Take photo'}
          <input type="file" accept="image/*" capture="environment" onChange={addFiles} className="sr-only" disabled={busy} />
        </label>
        <label className={`${buttonSecondary} min-h-12 cursor-pointer`}>
          <Icon name="image" size={18} /> From library
          <input type="file" accept="image/*" multiple onChange={addFiles} className="sr-only" disabled={busy} />
        </label>
      </div>
    </div>
  )
}
