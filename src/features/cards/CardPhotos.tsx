import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Icon } from '../../components/Icon'
import { Lightbox } from '../../components/Lightbox'
import { SideArrows, SidePicker } from '../../components/SidePicker'
import { WholePhoto } from '../../components/WholePhoto'
import { usePhotoUrl } from '../../hooks/usePhotos'

type CardPhotosProps = {
  front: string | null
  back: string | null
  /** Saved cards only (scans in the inbox have none): adds an edit button to each photo. */
  cardId?: string
  /** Cards in the inbox: where a side's photo can be replaced or added. */
  retakeLink?: (side: string) => string
  /** Offer to photograph a missing side. Needs `cardId`. */
  addMissing?: boolean
  /** For checking a card's details: smaller on a phone, and both sides at once where there's room. */
  pair?: boolean
  /** Arrow keys flip the photo. Off where they already mean something else. */
  arrowKeys?: boolean
}

/** A card's photos, one at a time: swipe (or use the arrows) for the other side, tap for full screen. */
export function CardPhotos({ front, back, cardId, retakeLink, addMissing, pair = false, arrowKeys = true }: CardPhotosProps) {
  const scroller = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState(0)
  const [open, setOpen] = useState<number | null>(null)
  const all = [
    { side: 'front', label: 'Front', path: front },
    { side: 'back', label: 'Back', path: back },
  ]
  const photos = all.flatMap(({ path, ...rest }) => (path ? [{ ...rest, path }] : []))
  const missing = all.filter(({ path }) => !path)
  const both = photos.length > 1
  const together = pair && both

  /** Scrolling there is what updates `shown`, so a tap and a swipe can't disagree. */
  const goTo = (index: number, behavior: ScrollBehavior = 'smooth') => {
    const el = scroller.current
    el?.scrollTo({ left: index * el.clientWidth, behavior })
  }

  const keysOn = arrowKeys && both && open === null
  useEffect(() => {
    if (!keysOn) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select, [role="dialog"]')) return
      if (e.key === 'ArrowRight') goTo(1)
      if (e.key === 'ArrowLeft') goTo(0)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [keysOn])

  if (photos.length === 0 && !addMissing) return null

  return (
    <div className={pair ? 'mb-5' : 'mt-2'}>
      {photos.length > 0 && (
        <div className="relative -mx-4">
          <div
            ref={scroller}
            className={`flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
              together ? 'md:px-2' : ''
            }`}
            onScroll={(e) => {
              const el = e.currentTarget
              setShown(Math.round(el.scrollLeft / el.clientWidth))
            }}
          >
            {photos.map(({ side, label, path }, i) => (
              <div
                key={side}
                className={`relative flex w-full shrink-0 snap-center justify-center px-4 ${together ? 'md:w-1/2 md:px-2' : ''}`}
              >
                <BigPhoto path={path} label={label} pair={pair} onOpen={() => setOpen(i)} />
                {cardId && (
                  <Link
                    to={`/cards/${cardId}/photo/${side}`}
                    aria-label={`Edit ${side} photo`}
                    className="absolute right-6 bottom-2 flex min-h-11 items-center gap-1.5 rounded-full bg-ink-950/75 px-3 text-sm font-medium text-ink-100 backdrop-blur active:bg-ink-800"
                  >
                    <Icon name="edit" size={16} /> Photo
                  </Link>
                )}
                {retakeLink && (
                  <Link
                    to={retakeLink(side)}
                    aria-label={`Retake ${side} photo`}
                    className="absolute right-6 bottom-2 flex min-h-11 items-center gap-1.5 rounded-full bg-ink-950/75 px-3 text-sm font-medium text-ink-100 backdrop-blur active:bg-ink-800"
                  >
                    <Icon name="camera" size={16} /> Retake
                  </Link>
                )}
              </div>
            ))}
          </div>
          {both && <SideArrows count={photos.length} shown={shown} onPick={goTo} className={together ? 'md:hidden' : ''} />}
        </div>
      )}
      {both && (
        <SidePicker
          labels={photos.map((p) => p.label)}
          shown={shown}
          onPick={goTo}
          className={`mt-1 ${together ? 'md:hidden' : ''}`}
        />
      )}
      {missing.length > 0 && (
        <div className="mt-3 flex justify-center gap-2 text-sm">
          {missing.map(({ side }) =>
            retakeLink || (addMissing && cardId) ? (
              <Link
                key={side}
                to={retakeLink?.(side) ?? `/cards/${cardId}/photo/${side}/new`}
                className="flex min-h-11 items-center gap-1.5 rounded-full px-4 font-medium text-ink-400 active:bg-ink-800"
              >
                <Icon name="camera" size={16} /> Add {side} photo
              </Link>
            ) : (
              <span key={side} className="text-ink-500">
                No {side} photo
              </span>
            ),
          )}
        </div>
      )}
      {open !== null && (
        <Lightbox
          photos={photos}
          start={open}
          onClose={(last) => {
            setOpen(null)
            goTo(last, 'instant')
          }}
        />
      )}
    </div>
  )
}

function BigPhoto({ path, label, pair, onOpen }: { path: string; label: string; pair: boolean; onOpen: () => void }) {
  const { data: url, isError } = usePhotoUrl(path)
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`View ${label.toLowerCase()} full size`}
      className={`grid aspect-[5/7] w-full max-w-sm grid-rows-1 place-items-center overflow-hidden rounded-2xl bg-ink-900 shadow-[0_24px_50px_-18px_rgba(0,0,0,0.9)] ring-1 ring-white/[0.06] ${
        pair ? 'max-h-[45vh] md:max-h-[60vh]' : 'max-h-[60vh]'
      }`}
    >
      <WholePhoto url={url} label={label} failed={isError} />
    </button>
  )
}
