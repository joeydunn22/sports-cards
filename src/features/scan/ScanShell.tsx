import type { ReactNode } from 'react'

/** The frame of the photo screens: a title with Cancel, and buttons fixed at the bottom. */
export function Shell({ title, onCancel, children }: { title: string; onCancel: () => void; children: ReactNode }) {
  return (
    <main className="mx-auto max-w-3xl px-4 pt-[env(safe-area-inset-top)] pb-28 md:pt-4">
      <header className="mb-4 flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        <button type="button" onClick={onCancel} className="min-h-11 px-2 text-sm font-medium text-accent-400">
          Cancel
        </button>
      </header>
      {children}
    </main>
  )
}

export function ActionBar({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-10 border-t border-ink-800 bg-ink-950/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
      <div className="mx-auto flex max-w-3xl gap-3">{children}</div>
    </div>
  )
}
