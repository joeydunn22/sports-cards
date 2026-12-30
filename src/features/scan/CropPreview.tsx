import type { Box } from '../../lib/cardDetect'

type CropPreviewProps = { url: string; box: Box; width: number; height: number; turn?: number; className?: string }

/** Shows just one card's area of a photo, using CSS instead of re-encoding the image. `turn`: quarter turns clockwise. */
export function CropPreview({ url, box, width, height, turn = 0, className = '' }: CropPreviewProps) {
  const w = box.w * width
  const h = box.h * height
  const onSide = turn % 2 === 1
  return (
    <div
      className={`relative overflow-hidden rounded-md bg-ink-800 ${className}`}
      style={{ aspectRatio: onSide ? `${h} / ${w}` : `${w} / ${h}` }}
    >
      <div
        className="absolute top-1/2 left-1/2 overflow-hidden"
        style={{
          width: onSide ? `${(w / h) * 100}%` : '100%',
          height: onSide ? `${(h / w) * 100}%` : '100%',
          transform: `translate(-50%, -50%) rotate(${turn * 90}deg)`,
        }}
      >
        <img
          src={url}
          alt=""
          className="absolute max-w-none"
          style={{
            width: `${100 / box.w}%`,
            height: `${100 / box.h}%`,
            left: `${(-box.x / box.w) * 100}%`,
            top: `${(-box.y / box.h) * 100}%`,
          }}
        />
      </div>
    </div>
  )
}
