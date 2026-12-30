import { Icon } from './Icon'

type SidePickerProps = { labels: string[]; shown: number; onPick: (index: number) => void; className?: string }

/** Which photo is showing (Front | Back); a tap goes to the other. */
export function SidePicker({ labels, shown, onPick, className = '' }: SidePickerProps) {
  return (
    <div className={`flex justify-center ${className}`}>
      {labels.map((label, i) => (
        <button
          key={label}
          type="button"
          aria-pressed={i === shown}
          onClick={() => onPick(i)}
          className={`flex min-h-11 flex-col items-center justify-center gap-1.5 px-4 text-[13px] font-semibold ${
            i === shown ? 'text-ink-50' : 'text-ink-500 hover:text-ink-200'
          }`}
        >
          {label}
          <span className={`h-1 w-6 rounded-full ${i === shown ? 'bg-ink-100' : 'bg-ink-700'}`} />
        </button>
      ))}
    </div>
  )
}

type SideArrowsProps = { count: number; shown: number; onPick: (index: number) => void; className?: string }

/** Arrows over the photo, for a mouse. A touch screen swipes instead, so they stay out of the way there. */
export function SideArrows({ count, shown, onPick, className = '' }: SideArrowsProps) {
  const arrow =
    'absolute top-1/2 z-10 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-ink-800/90 text-ink-100 hover:bg-ink-700 [@media(hover:none)]:hidden'
  return (
    <>
      {shown > 0 && (
        <button type="button" aria-label="Previous photo" onClick={() => onPick(shown - 1)} className={`${arrow} left-3 ${className}`}>
          <Icon name="back" size={22} />
        </button>
      )}
      {shown < count - 1 && (
        <button type="button" aria-label="Next photo" onClick={() => onPick(shown + 1)} className={`${arrow} right-3 ${className}`}>
          <Icon name="back" size={22} className="rotate-180" />
        </button>
      )}
    </>
  )
}
