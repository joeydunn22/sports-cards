import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { IS_DEMO } from '../dev/demo'
import { needsSquaring, photoPath, squarePhoto, thumbPath, type Side } from '../lib/photos'
import { supabase } from '../lib/supabase'
import { CARDS_KEY } from './useCards'
import { currentUserId, downloadPhoto, removePhotos, uploadPhoto } from './usePhotos'
import { SCANS_KEY } from './useScans'

const STRAIGHTEN_KEY = ['straighten-photos']
const QUERY_KEYS = { cards: CARDS_KEY, card_scans: SCANS_KEY }

type Table = keyof typeof QUERY_KEYS
type WithPhotos = { id: string; front_image_path: string | null; back_image_path: string | null }
const SIDES: Side[] = ['front', 'back']
const pathOf = (row: WithPhotos, side: Side) => (side === 'front' ? row.front_image_path : row.back_image_path)

/** The cards with a photo that was made again whole but never straightened. */
export const straightenQueue = <T extends WithPhotos>(rows: T[]): T[] =>
  rows.filter((row) => SIDES.some((side) => needsSquaring(pathOf(row, side))))

/**
 * Straightens those photos by itself while the screen is open, one at a time. A photo replaced meanwhile is left
 * alone, and the old files stay. Returns how many cards are left while it's working.
 */
export function useStraightenPhotos(table: Table, rows: WithPhotos[]): number {
  const queryClient = useQueryClient()
  const key = QUERY_KEYS[table]
  const working = useIsMutating({ mutationKey: STRAIGHTEN_KEY }) > 0
  const queue = straightenQueue(rows)
  const { mutate, isIdle } = useMutation({
    mutationKey: STRAIGHTEN_KEY,
    mutationFn: async (ids: string[]) => {
      for (const id of ids) {
        for (const side of SIDES) {
          // As it is now: it may have been replaced or deleted since.
          const row = queryClient.getQueryData<WithPhotos[]>(key)?.find((r) => r.id === id)
          const old = row ? pathOf(row, side) : null
          if (!needsSquaring(old)) continue
          try {
            const change = await straighten(table, id, side, old)
            if (change) queryClient.setQueryData<WithPhotos[]>(key, (all) => all?.map((r) => (r.id === id ? { ...r, ...change } : r)))
          } catch (error) {
            console.error('photo not straightened', error) // it keeps the photo it has, until the next visit
          }
        }
      }
    },
  })
  const waiting = queue.length > 0 && !IS_DEMO
  useEffect(() => {
    if (waiting && isIdle && queryClient.isMutating({ mutationKey: STRAIGHTEN_KEY }) === 0) mutate(queue.map((r) => r.id))
  }, [waiting, isIdle, mutate, queue, queryClient])
  return working ? queue.length : 0
}

async function straighten(table: Table, id: string, side: Side, old: string) {
  const crop = await squarePhoto(await downloadPhoto(old), old)
  const path = photoPath(await currentUserId(), crypto.randomUUID(), side, crop.photo.ext, crop)
  await Promise.all([uploadPhoto(path, crop.photo), uploadPhoto(thumbPath(path), crop.thumb)])
  const change = side === 'front' ? { front_image_path: path } : { back_image_path: path }
  const { data, error } = await supabase.from(table).update(change).eq('id', id).eq(`${side}_image_path`, old).select('id')
  if (error) throw error
  if (data.length > 0) return change
  await removePhotos([path]).catch(() => {})
  return null
}
