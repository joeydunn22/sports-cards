import { useRef, useState, type MouseEvent } from 'react'
import { Icon } from '../../components/Icon'
import { buttonSecondary } from '../../components/ui'
import { findAtInBackground } from '../../lib/backgroundTouchUp'
import { containsPoint, orderOutlines, savedArea, type Outline } from '../../lib/cardFinder'
import type { Point, Quad } from '../../lib/photoEdit'
import { imagePixels } from '../../lib/photos'
import { CornerHandles } from '../cards/CornerHandles'
import { flawText } from './flaws'

/** Enough detail to find the card under a tap. */
const TAP_MAX_EDGE = 1000

type OutlineEditorProps = {
  url: string
  outlines: Outline[]
  /** Cards in the photos before this one: numbering carries on from there. */
  first?: number
  /** The number of each card, when it isn't just the next one: a back has the number of its front. */
  numbers?: number[]
  /** Only one card belongs in this photo: a tap elsewhere moves the outline there. */
  single?: boolean
  /** With `single`: every card found in the photo, so a tap picks the right one. */
  among?: Outline[]
  onChange: (outlines: Outline[]) => void
}

/**
 * A photo with every card found in it outlined and numbered. Tap a missed card to add it; tap an outline to
 * drag its corners or delete it.
 */
export function OutlineEditor({ url, outlines, first = 0, numbers, single = false, among, onChange }: OutlineEditorProps) {
  const imageRef = useRef<HTMLImageElement>(null)
  const [selected, setSelected] = useState<Outline | null>(null)
  const [finding, setFinding] = useState<Point | null>(null)
  const numberOf = (i: number) => numbers?.[i] ?? first + i + 1
  const flaws = flawText(outlines.map((o, i) => ({ flaw: o.flaw, number: numberOf(i) })))
  const at = selected ? outlines.indexOf(selected) : -1

  async function tap(e: MouseEvent) {
    const image = imageRef.current
    if (!image || finding) return
    const rect = image.getBoundingClientRect()
    const p = { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height }
    const hit = outlines.find((o) => containsPoint(o.quad, p)) ?? outlines.find((o) => containsPoint(savedArea(o), p))
    if (hit) return setSelected(hit === selected ? null : hit)
    // A tap beside a selected card is most likely meant to let go of it.
    if (at >= 0 && !single) return setSelected(null)
    const other = among?.find((o) => containsPoint(savedArea(o), p))
    if (single && other) {
      onChange([other])
      return setSelected(other)
    }
    setFinding(p)
    // Until it's found, the card outlined before mustn't be saved for the one tapped.
    if (single) onChange([])
    try {
      const others = (single ? (among ?? []) : outlines).map(({ quad }) => quad)
      const added = await findAtInBackground(imagePixels(image, TAP_MAX_EDGE), p, others)
      onChange(single ? [added] : orderOutlines([...outlines, added]))
      setSelected(added)
    } finally {
      setFinding(null)
    }
  }

  function drag(quad: Quad) {
    // Corners set by hand are the whole truth: the AI's copy is cut round them too.
    const moved = { quad, holder: quad, flaw: outlines[at].flaw }
    onChange(outlines.map((o, i) => (i === at ? moved : o)))
    setSelected(moved)
  }

  function remove() {
    onChange(outlines.filter((_, i) => i !== at))
    setSelected(null)
  }

  return (
    <div>
      <div className="relative select-none">
        <img ref={imageRef} src={url} alt="" className="block w-full" draggable={false} />
        <button type="button" aria-label="Tap a missed card to add it" onClick={tap} className="absolute inset-0 size-full cursor-pointer" />
        <svg className="pointer-events-none absolute inset-0 size-full" viewBox="0 0 1 1" preserveAspectRatio="none">
          {outlines.map((outline, i) => (
            <polygon
              key={i}
              points={savedArea(outline).map((p) => `${p.x},${p.y}`).join(' ')}
              className={i === at ? 'fill-accent-400/25 stroke-accent-300' : 'fill-accent-400/10 stroke-accent-400'}
              strokeWidth={i === at ? 3 : 2}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
        {outlines.map(({ quad, flaw }, i) => (
          <span
            key={i}
            className={`pointer-events-none absolute grid size-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full text-xs font-bold text-ink-950 ${flaw ? 'bg-amber-300' : 'bg-accent-500'}`}
            style={{ left: `${middle(quad).x * 100}%`, top: `${middle(quad).y * 100}%` }}
          >
            {numberOf(i)}
          </span>
        ))}
        {finding && (
          <span
            className="pointer-events-none absolute size-8 -translate-x-1/2 -translate-y-1/2 animate-spin rounded-full border-2 border-accent-400 border-t-transparent"
            style={{ left: `${finding.x * 100}%`, top: `${finding.y * 100}%` }}
          />
        )}
        {at >= 0 && (
          <CornerHandles
            photo={imageRef}
            quad={savedArea(outlines[at])}
            onChange={drag}
            onRelease={() => onChange(orderOutlines(outlines))}
          />
        )}
      </div>
      {flaws && !single && (
        <p className="px-3 pt-3 text-sm text-amber-200">
          {flaws} Take this photo again while the cards are out, or carry on as it is.
        </p>
      )}
      <div className="flex min-h-17 items-center gap-2 p-3 text-sm">
        {at >= 0 ? (
          <>
            <p className="flex-1 text-ink-300">{single ? 'Drag the corners to fit.' : `Card ${numberOf(at)}: drag its corners to fit.`}</p>
            <button type="button" onClick={remove} className={buttonSecondary}>
              <Icon name="trash" size={16} /> Delete
            </button>
            <button type="button" onClick={() => setSelected(null)} className={buttonSecondary}>
              Done
            </button>
          </>
        ) : single ? (
          <p className="text-ink-300">{finding ? 'Finding the card…' : outlines.length ? 'Tap the card to adjust its corners.' : 'No card found. Tap it to outline it.'}</p>
        ) : outlines.length ? (
          <p className="text-ink-300">
            <strong className="text-ink-50">
              {outlines.length} {outlines.length === 1 ? 'card' : 'cards'}.
            </strong>{' '}
            Missed one? Tap it. Tap an outline to fix or delete it.
          </p>
        ) : (
          <p className="text-ink-300">No cards found. Tap each card to outline it.</p>
        )}
      </div>
    </div>
  )
}

const middle = (quad: Quad): Point => ({
  x: quad.reduce((s, p) => s + p.x, 0) / 4,
  y: quad.reduce((s, p) => s + p.y, 0) / 4,
})
