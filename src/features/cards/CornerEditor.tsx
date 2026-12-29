import { useEffect, useRef } from 'react'
import type { Pixels } from '../../lib/cardDetect'
import type { Quad } from '../../lib/photoEdit'
import { drawPixels } from '../../lib/photos'
import { CornerHandles } from './CornerHandles'
import { PhotoFrame } from './PhotoFrame'

type CornerEditorProps = { pixels: Pixels; quad: Quad; onChange: (quad: Quad) => void }

/** The photo with the card's outline and a draggable handle on each corner. */
export function CornerEditor({ pixels, quad, onChange }: CornerEditorProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (canvasRef.current) drawPixels(pixels, canvasRef.current)
  }, [pixels])

  return (
    <div className="relative p-5 select-none">
      <PhotoFrame pixels={pixels}>
        <canvas ref={canvasRef} className="block size-full rounded-md" />
        <svg className="pointer-events-none absolute inset-0 size-full" viewBox="0 0 1 1" preserveAspectRatio="none">
          <polygon
            points={quad.map((p) => `${p.x},${p.y}`).join(' ')}
            className="fill-accent-400/10 stroke-accent-400"
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <CornerHandles photo={canvasRef} quad={quad} onChange={onChange} />
      </PhotoFrame>
    </div>
  )
}
