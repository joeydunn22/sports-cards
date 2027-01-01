import { useCallback, useLayoutEffect } from 'react'
import { NavigationType, useLocation, useNavigate, useNavigationType } from 'react-router'
import { recordStep, stepsBack, type Trail } from '../lib/trail'

const KEY = 'sports-cards:trail'

/** React Router numbers the entries it adds to the browser's history. */
const currentIdx = (): number | null => (window.history.state as { idx?: number } | null)?.idx ?? null

function readTrail(): Trail {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? '[]') as Trail
  } catch {
    return []
  }
}

/** Keeps the trail of visited pages. Used once, in Layout. */
export function useRecordTrail() {
  const { key, pathname, search } = useLocation()
  const type = useNavigationType()
  useLayoutEffect(() => {
    const idx = currentIdx()
    if (idx === null) return
    try {
      sessionStorage.setItem(KEY, JSON.stringify(recordStep(readTrail(), idx, pathname + search, type === NavigationType.Push)))
    } catch {
      // Storage unavailable: going back opens the page anew instead.
    }
  }, [key, pathname, search, type])
}

/** Goes back to the last visit of a page, as it was left; opens it when it isn't behind this one. */
export function useGoBack() {
  const navigate = useNavigate()
  return useCallback(
    (to: string, otherwise?: { replace?: boolean; state?: unknown }) => {
      const idx = currentIdx()
      const steps = idx === null ? null : stepsBack(readTrail(), idx, to)
      if (steps === null) navigate(to, otherwise)
      else navigate(steps)
    },
    [navigate],
  )
}
