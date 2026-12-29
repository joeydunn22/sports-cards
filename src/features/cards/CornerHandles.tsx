import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'
import type { Point, Quad } from '../../lib/photoEdit'

const CORNERS = ['Top-left', 'Top-right', 'Bottom-right', 'Bottom-left']
const LOUPE_SIZE = 112
const LOUPE_ZOOM = 3

const clamp = (v: number) => Math.min(Math.max(v, 0), 1)

type CornerHandlesProps = {
  /** The photo under the handles: they lie over exactly its area. */
  photo: RefObject<HTMLCanvasElement | HTMLImageElement | null>
  quad: Quad
  onChange: (quad: Quad) => void
  /** The finger let go of a corner. */
  onRelease?: () => void
}

/** Four draggable corners over a photo, with a magnifier while dragging since a finger hides the corner. */
export function CornerHandles({ photo, quad, onChange, onRelease }: CornerHandlesProps) {
  const loupeRef = useRef<HTMLCanvasElement>(null)
  // Offset between the finger and the corner, so a handle doesn't jump when grabbed off-centre.
  const drag = useRef<{ index: number; dx: number; dy: number } | null>(null)
  const [active, setActive] = useState<number | null>(null)

  useEffect(() => {
    const src = photo.current
    const ctx = loupeRef.current?.getContext('2d')
    if (active === null || !src || !ctx) return
    const [width, height] = src instanceof HTMLImageElement ? [src.naturalWidth, src.naturalHeight] : [src.width, src.height]
    const side = ((LOUPE_SIZE / LOUPE_ZOOM) * width) / src.getBoundingClientRect().width
    const { x, y } = quad[active]
    ctx.fillStyle = '#0c0c0b'
    ctx.fillRect(0, 0, LOUPE_SIZE, LOUPE_SIZE)
    ctx.drawImage(src, x * width - side / 2, y * height - side / 2, side, side, 0, 0, LOUPE_SIZE, LOUPE_SIZE)
    ctx.strokeStyle = getComputedStyle(loupeRef.current!).borderTopColor
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(LOUPE_SIZE / 2, 0)
    ctx.lineTo(LOUPE_SIZE / 2, LOUPE_SIZE)
    ctx.moveTo(0, LOUPE_SIZE / 2)
    ctx.lineTo(LOUPE_SIZE, LOUPE_SIZE / 2)
    ctx.stroke()
  }, [active, quad, photo])

  function pointer(e: PointerEvent): Point {
    const rect = photo.current!.getBoundingClientRect()
    return { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height }
  }

  function grab(index: number, e: PointerEvent<HTMLButtonElement>) {
    e.currentTarget.setPointerCapture(e.pointerId)
    const p = pointer(e)
    drag.current = { index, dx: quad[index].x - p.x, dy: quad[index].y - p.y }
    setActive(index)
  }

  function move(e: PointerEvent) {
    if (!drag.current) return
    const { index, dx, dy } = drag.current
    const p = pointer(e)
    const next = [...quad] as Quad
    next[index] = { x: clamp(p.x + dx), y: clamp(p.y + dy) }
    onChange(next)
  }

  function release() {
    if (!drag.current) return
    drag.current = null
    setActive(null)
    onRelease?.()
  }

  return (
    <>
      {quad.map((p, i) => (
        <button
          key={CORNERS[i]}
          type="button"
          aria-label={`${CORNERS[i]} corner`}
          onPointerDown={(e) => grab(i, e)}
          onPointerMove={move}
          onPointerUp={release}
          onPointerCancel={release}
          className="absolute size-11 -translate-x-1/2 -translate-y-1/2 touch-none"
          style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
        >
          <span className="absolute inset-3 rounded-full border-2 border-accent-400 bg-accent-400/30" />
        </button>
      ))}
      {active !== null && (
        <canvas
          ref={loupeRef}
          width={LOUPE_SIZE}
          height={LOUPE_SIZE}
          aria-hidden
          className={`pointer-events-none absolute top-0 z-10 ${quad[active].x < 0.5 ? 'right-0' : 'left-0'} rounded-full border-2 border-accent-400 shadow-lg shadow-black/60`}
          style={{ width: LOUPE_SIZE, height: LOUPE_SIZE }}
        />
      )}
    </>
  )
}
