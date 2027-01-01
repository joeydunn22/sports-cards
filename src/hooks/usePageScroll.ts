import { useLayoutEffect } from 'react'
import { NavigationType, useLocation, useNavigationType } from 'react-router'

/** Where each visited page was scrolled to, by history entry. */
const positions = new Map<string, number>()

/** A page opened anew starts at the top; one returned to is where it was left. */
export function usePageScroll() {
  const { key } = useLocation()
  const type = useNavigationType()
  useLayoutEffect(() => {
    const top = positions.get(key) ?? (type === NavigationType.Push ? 0 : null)
    if (top !== null) window.scrollTo({ top, behavior: 'instant' })
    const remember = () => positions.set(key, window.scrollY)
    window.addEventListener('scroll', remember, { passive: true })
    return () => window.removeEventListener('scroll', remember)
  }, [key, type])
}
