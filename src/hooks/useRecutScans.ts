import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { IS_DEMO } from '../dev/demo'
import { imagePixels, isWholePhoto, loadImage, photoPath, releaseImage, thumbPath, WHOLE_SINCE, wholePhoto } from '../lib/photos'
import { savedBackTurn } from '../lib/printRun'
import { supabase } from '../lib/supabase'
import type { CardScan } from '../types/card'
import { currentUserId, downloadPhoto, removePhotos, uploadPhoto } from './usePhotos'
import { SCANS_KEY } from './useScans'

const RECUT_KEY = ['recut-scans']

/** Cards in the inbox whose photos were cut to the card alone, and whose unedited copies are still there. */
export function recutQueue(scans: CardScan[]): CardScan[] {
  return scans.filter((s) => s.front_raw_path && Date.parse(s.created_at) < WHOLE_SINCE && !isWholePhoto(s.front_image_path))
}

/**
 * Makes those cards' photos again from the unedited copies, by itself while the inbox is open. One card at a time,
 * so a card reviewed meanwhile just keeps the photo it had. Returns how many are left while it's working.
 */
export function useRecutScans(scans: CardScan[]): number {
  const queryClient = useQueryClient()
  const working = useIsMutating({ mutationKey: RECUT_KEY }) > 0
  const queue = recutQueue(scans)
  const { mutate, isIdle } = useMutation({
    mutationKey: RECUT_KEY,
    mutationFn: async (todo: CardScan[]) => {
      for (const { id } of todo) {
        // As it is now: it may have been reviewed or deleted since.
        const scan = queryClient.getQueryData<CardScan[]>(SCANS_KEY)?.find((s) => s.id === id)
        if (!scan) continue
        try {
          const updated = await recut(scan)
          if (updated) queryClient.setQueryData<CardScan[]>(SCANS_KEY, (old) => old?.map((s) => (s.id === id ? { ...s, ...updated } : s)))
        } catch (error) {
          console.error('photo not made again', error) // the card keeps the photos it has
        }
      }
    },
  })
  const waiting = queue.length > 0 && !IS_DEMO
  useEffect(() => {
    if (waiting && isIdle && queryClient.isMutating({ mutationKey: RECUT_KEY }) === 0) mutate(queue)
  }, [waiting, isIdle, mutate, queue, queryClient])
  return working ? queue.length : 0
}

async function recut(scan: CardScan): Promise<Pick<CardScan, 'front_image_path' | 'back_image_path'> | null> {
  const userId = await currentUserId()
  const photoId = crypto.randomUUID()
  const front = await wholePhoto(await downloadPhoto(scan.front_raw_path!), 0)
  const back =
    scan.back_raw_path && scan.back_image_path
      ? await wholePhoto(await downloadPhoto(scan.back_raw_path), await backTurn(scan.back_image_path))
      : null
  const front_image_path = photoPath(userId, photoId, 'front', front.photo.ext, front)
  const back_image_path = back ? photoPath(userId, photoId, 'back', back.photo.ext, back) : scan.back_image_path
  await Promise.all([
    uploadPhoto(front_image_path, front.photo),
    uploadPhoto(thumbPath(front_image_path), front.thumb),
    ...(back ? [uploadPhoto(back_image_path!, back.photo), uploadPhoto(thumbPath(back_image_path!), back.thumb)] : []),
  ])
  const { data, error } = await supabase
    .from('card_scans')
    .update({ front_image_path, back_image_path })
    .eq('id', scan.id)
    .eq('front_image_path', scan.front_image_path)
    .select('front_image_path, back_image_path')
  if (error) throw error
  if (data.length === 0) {
    await removePhotos([front_image_path, back ? back_image_path : null]).catch(() => {})
    return null
  }
  // The old files stay: a card being saved this moment may still point at them.
  return data[0]
}

async function backTurn(path: string): Promise<number> {
  const img = await loadImage(await downloadPhoto(path))
  const turn = savedBackTurn(imagePixels(img))
  releaseImage(img)
  return turn
}
