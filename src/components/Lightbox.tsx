import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { usePhotoUrl } from '../hooks/usePhotos'
import { Icon } from './Icon'
import { SideArrows, SidePicker } from './SidePicker'
import { ZoomImage } from './ZoomImage'

/** How far (px) a photo has to be dragged sideways to go to the other one. */
const SWIPE = 60

export type SidePhoto = { path: string; label: string }

/** `onClose` gets the photo that was showing, so the page behind can show the same one. */
type LightboxProps = { photos: SidePhoto[]; start: number; onClose: (shown: number) => void }

/**
 * Full-screen photos: swipe (or drag, the arrows, the arrow keys) between front and back, pinch or double-tap
 * to zoom; the close button (or Escape) goes back. Rendered on the body, because a swiped card's transform
 * would otherwise confine it to that card.
 */
export function Lightbox({ photos, start, onClose }: LightboxProps) {
  const [shown, setShown] = useState(start)
  const [drag, setDrag] = useState(0)
  const last = photos.length - 1

  const live = useRef({ shown, onClose })
  useEffect(() => {
    live.current = { shown, onClose }
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') live.current.onClose(live.current.shown)
      if (e.key === 'ArrowRight') setShown((i) => Math.min(last, i + 1))
      if (e.key === 'ArrowLeft') setShown((i) => Math.max(0, i - 1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [last])

  function dragBy(dx: number) {
    // Nothing further that way: the photo gives a little, then holds.
    const atEnd = (dx > 0 && shown === 0) || (dx < 0 && shown === last)
    setDrag(atEnd ? dx / 4 : dx)
  }
  function drop(dx: number) {
    setDrag(0)
    if (dx < -SWIPE) setShown(Math.min(last, shown + 1))
    if (dx > SWIPE) setShown(Math.max(0, shown - 1))
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal
      aria-label="Photo"
      className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-black/95 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
    >
      <div
        className={`flex min-h-0 flex-1 ${drag === 0 ? 'transition-transform duration-200' : ''}`}
        style={{ transform: `translateX(calc(${-100 * shown}% + ${drag}px))` }}
      >
        {photos.map((photo, i) => (
          <div key={photo.path} aria-hidden={i !== shown} className="size-full shrink-0 p-2">
            <Slide photo={photo} active={i === shown} onDrag={dragBy} onDrop={drop} />
          </div>
        ))}
      </div>
      {last > 0 && (
        <>
          <SideArrows count={photos.length} shown={shown} onPick={setShown} />
          <SidePicker labels={photos.map((p) => p.label)} shown={shown} onPick={setShown} className="py-1" />
        </>
      )}
      <button
        type="button"
        onClick={() => onClose(shown)}
        aria-label="Close"
        className="absolute top-[max(0.75rem,env(safe-area-inset-top))] right-3 grid size-11 place-items-center rounded-full bg-ink-800/90 text-ink-100"
      >
        <Icon name="close" size={22} />
      </button>
    </div>,
    document.body,
  )
}

type SlideProps = { photo: SidePhoto; active: boolean; onDrag: (dx: number) => void; onDrop: (dx: number) => void }

function Slide({ photo, active, onDrag, onDrop }: SlideProps) {
  const { data: url } = usePhotoUrl(photo.path)
  return url ? <ZoomImage src={url} alt={photo.label} active={active} onDrag={onDrag} onDrop={onDrop} /> : null
}
