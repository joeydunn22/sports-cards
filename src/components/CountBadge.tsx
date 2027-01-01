/** The gold square that says how many copies of a card there are; nothing for a single one. */
export function CountBadge({ count, className = '' }: { count: number; className?: string }) {
  if (count < 2) return null
  return (
    <span
      role="img"
      aria-label={`${count} copies`}
      className={`inline-grid h-7 min-w-7 shrink-0 place-items-center rounded-md bg-gold px-1.5 text-[15px] leading-none font-bold tracking-normal text-ink-950 tabular-nums ${className}`}
    >
      {count}
    </span>
  )
}
