import { useIsMutating } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router'
import { canUpdateNow } from '../lib/autoUpdate'
import { fetchUpdate, useAppVersion } from './useAppVersion'

const TRIED_KEY = 'sports-cards:updated-to'
/** How often to look again for a good moment while a new version waits. */
const RETRY_MS = 5_000

const isTyping = () => document.activeElement?.matches('input, textarea, select, [contenteditable="true"]') ?? false
const isDialogOpen = () => document.querySelector('[role="dialog"], [role="alertdialog"], dialog[open]') !== null

function lastTried(): string | null {
  try {
    return sessionStorage.getItem(TRIED_KEY)
  } catch {
    return null
  }
}

/** Remembers the reload; false when it can't, as nothing would then stop the app reloading over and over. */
function rememberTry(version: string): boolean {
  try {
    sessionStorage.setItem(TRIED_KEY, version)
    return true
  } catch {
    return false
  }
}

/**
 * Moves the app onto a new version by itself, at a moment when nothing is lost by reloading (see autoUpdate.ts).
 * The Update button (VersionTag) stays for when that doesn't work out.
 */
export function useAutoUpdate() {
  const { latest, outdated } = useAppVersion()
  const { pathname } = useLocation()
  const saving = useIsMutating() > 0
  const version = String(latest?.version)
  const fetching = useRef(false)

  useEffect(() => {
    if (!outdated) return
    let stopped = false
    const goodMoment = () =>
      !stopped &&
      canUpdateNow({ outdated, pathname, saving, typing: isTyping(), dialogOpen: isDialogOpen(), alreadyTried: lastTried() === version })

    async function attempt() {
      if (fetching.current || !goodMoment()) return
      fetching.current = true
      try {
        const ready = await fetchUpdate()
        // Fetching takes a moment: a card may have been opened since.
        if (ready && goodMoment() && rememberTry(version)) window.location.reload()
      } catch {
        // Offline, or the new version isn't fully out yet: the next round tries again.
      } finally {
        fetching.current = false
      }
    }

    void attempt()
    const timer = setInterval(attempt, RETRY_MS)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [outdated, pathname, saving, version])
}
