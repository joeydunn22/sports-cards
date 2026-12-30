import { useEffect, useState } from 'react'

type WholePhotoProps = { url: string | undefined; label: string; failed?: boolean }

/**
 * A photo shown only once all of it has arrived. Drawn while still downloading, a photo appears from the
 * top down, and iOS can leave it stuck at the first strip (seen on the off-screen back photo of a card).
 */
export function WholePhoto({ url, label, failed = false }: WholePhotoProps) {
  const [settled, setSettled] = useState<{ url: string; ok: boolean } | null>(null)

  useEffect(() => {
    if (!url) return
    let current = true
    const settle = (ok: boolean) => {
      if (current) setSettled({ url, ok })
    }
    const img = new Image()
    img.onload = () => settle(true)
    img.onerror = () => settle(false)
    img.src = url
    return () => {
      current = false
    }
  }, [url])

  // A result for an earlier photo (previous/next card) doesn't count for this one.
  const result = settled?.url === url ? settled : null
  if (url && result?.ok) {
    return <img key={url} src={url} alt={label} decoding="sync" className="size-full object-contain" />
  }
  return <span className="text-sm text-ink-500">{failed || result ? 'Couldn’t load' : 'Loading…'}</span>
}
