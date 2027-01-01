import type { ReactNode } from 'react'

/** A line about work the app is doing by itself. */
export function WorkingNote({ children }: { children: ReactNode }) {
  return (
    <p className="my-2 flex items-center gap-2 rounded-xl bg-accent-950/60 px-3 py-2 text-sm text-accent-200">
      <span className="size-2 shrink-0 animate-pulse rounded-full bg-accent-400" />
      <span>{children}</span>
    </p>
  )
}
