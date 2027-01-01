import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { useGoBack } from '../hooks/useGoBack'
import { Icon } from './Icon'

/** The chevron at the top of a page. Goes back to the page as it was left, rather than opening it again. */
export function BackLink({ to, state, children }: { to: string; state?: unknown; children: ReactNode }) {
  const goBack = useGoBack()
  return (
    <Link
      to={to}
      state={state}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return // a new tab or window
        e.preventDefault()
        goBack(to, { state })
      }}
      className="-ml-2 flex min-h-11 items-center gap-0.5 self-start pr-2 text-[15px] font-medium text-accent-400 active:text-accent-300"
    >
      <Icon name="back" size={20} /> {children}
    </Link>
  )
}
