/**
 * Hands a file to the person: the share sheet on a phone (Save to Files, iCloud Drive), a download elsewhere.
 * False when they closed the share sheet without saving. Has to be called right from a tap.
 */
export async function saveFile(file: File): Promise<boolean> {
  const phone = window.matchMedia('(pointer: coarse)').matches
  if (phone && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return true
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return false
      // Sharing isn't possible after all: download it instead.
    }
  }
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  link.click()
  // A big file needs its address a while longer.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return true
}
