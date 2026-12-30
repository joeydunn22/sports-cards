import { useEffect } from 'react'

/** Keeps the screen on while `active`: a phone that locks itself stops the app mid-upload. */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let ended = false
    const request = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const next = await navigator.wakeLock.request('screen')
        if (ended) void next.release()
        else lock = next
      } catch {
        // Low battery mode, for one, refuses it; the work goes on as long as the screen stays on.
      }
    }
    // The lock is dropped whenever the app is left; take it again on coming back.
    document.addEventListener('visibilitychange', request)
    void request()
    return () => {
      ended = true
      document.removeEventListener('visibilitychange', request)
      void lock?.release()
    }
  }, [active])
}
