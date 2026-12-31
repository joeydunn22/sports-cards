import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { IS_DEMO } from '../dev/demo'
import { findLeftovers, type StoredFile } from '../features/backup/backupPlan'
import { PHOTO_BUCKET } from '../lib/photos'
import { supabase } from '../lib/supabase'
import { currentUserId } from './usePhotos'

const STORAGE_KEY = ['storage-files'] as const
const PAGE = 1000

/** Every photo file in my storage folder. */
async function listFiles(): Promise<StoredFile[]> {
  if (IS_DEMO) return DEMO_FILES
  const folder = await currentUserId()
  const files: StoredFile[] = []
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await supabase.storage
      .from(PHOTO_BUCKET)
      .list(folder, { limit: PAGE, offset, sortBy: { column: 'name', order: 'asc' } })
    if (error) throw error
    for (const f of data) {
      // A subfolder has no id; there are none today, and they're not ours to judge.
      if (f.id) files.push({ path: `${folder}/${f.name}`, size: Number(f.metadata?.size) || 0, created_at: f.created_at ?? new Date().toISOString() })
    }
    if (data.length < PAGE) return files
  }
}

/** Every photo path the database points at, read now rather than from the app's cache. */
async function usedPaths(): Promise<string[]> {
  if (IS_DEMO) return [DEMO_FILES[0].path]
  const paths: (string | null)[] = []
  // The inbox first: a card saved meanwhile leaves it for the collection, which is then read after.
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('card_scans')
      .select('front_image_path, back_image_path, front_raw_path, back_raw_path')
      .order('id')
      .range(from, from + PAGE - 1)
    if (error) throw error
    paths.push(...data.flatMap((s) => Object.values(s)))
    if (data.length < PAGE) break
  }
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('cards')
      .select('front_image_path, back_image_path')
      .order('id')
      .range(from, from + PAGE - 1)
    if (error) throw error
    paths.push(...data.flatMap((c) => Object.values(c)))
    if (data.length < PAGE) break
  }
  return paths.filter((p): p is string => Boolean(p))
}

const storageQuery = {
  queryKey: STORAGE_KEY,
  queryFn: async () => {
    const files = await listFiles()
    return { files, leftovers: findLeftovers(files, await usedPaths()) }
  },
}

/** The space photos take, and the files nothing uses any more. */
export function useStorage() {
  return useQuery({ ...storageQuery, staleTime: 60_000 })
}

/** Deletes leftover files, checking each against the database once more first. Resolves with how many went. */
export function useRemoveLeftovers() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (shown: StoredFile[]) => {
      const still = findLeftovers(shown, await usedPaths()).map((f) => f.path)
      if (IS_DEMO) return still.length
      let removed = 0
      for (let i = 0; i < still.length; i += 100) {
        const { data, error } = await supabase.storage.from(PHOTO_BUCKET).remove(still.slice(i, i + 100))
        if (error) throw error
        removed += data.length
      }
      return removed
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: STORAGE_KEY }),
  })
}

const old = '2026-10-04T00:00:00Z'
const DEMO_FILES: StoredFile[] = [
  { path: 'demo/d1-front.webp', size: 360_000, created_at: old },
  { path: 'demo/old-front.webp', size: 340_000, created_at: old },
  { path: 'demo/old-front-thumb.webp', size: 40_000, created_at: old },
]
