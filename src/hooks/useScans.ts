import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { demoCard, demoScans, IS_DEMO } from '../dev/demo'
import { readingRow } from '../features/scan/accuracy'
import { asExtraction } from '../features/scan/extraction'
import { fillIn } from '../features/cards/described'
import { isWholePhoto, photoPath, photosDone, rawPhotoPath, thumbPath, UPRIGHT_SINCE, type CardCrop, type EncodedImage, type Side } from '../lib/photos'
import { supabase } from '../lib/supabase'
import type { Json } from '../lib/database.types'
import type { Card, CardInput, CardScan } from '../types/card'
import { AI_USAGE_KEY } from './useAiSpend'
import { CARDS_KEY } from './useCards'
import { currentUserId, removePhotos, uploadPhoto } from './usePhotos'
import { SCAN_ACCURACY_KEY } from './useScanAccuracy'

export const SCANS_KEY = ['scans'] as const
export const NO_SCANS: CardScan[] = []

/** Cards waiting in the scan inbox, oldest first (the order they were photographed). */
export function useScans() {
  return useQuery({
    queryKey: SCANS_KEY,
    queryFn: async () => {
      if (IS_DEMO) return demoScans
      const { data, error } = await supabase
        .from('card_scans')
        .select('*')
        .order('created_at')
        .order('id')
      if (error) throw error
      return data
    },
  })
}

/** How often to ask whether the AI has finished a batch. */
const POLL_MS = 20_000

export async function callScanFunction<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>('scan-cards', { body })
  if (error) {
    // The function returns { error } with a readable message; surface it instead of the generic one.
    const detail = await (error.context as Response | undefined)?.json?.().catch(() => null)
    throw new Error(detail?.error ?? error.message)
  }
  return data as T
}

/** A new hour on the sign-in: the function collects the results with it after the app is closed. */
async function renewSignIn() {
  await supabase.auth.refreshSession().catch(() => null) // The one there is still works, for less long.
}

/** Sends cards waiting in the inbox to the AI (all pending ones, or just `ids`). */
export function useReadScans() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ model, ids }: { model: string; ids?: string[] }) => {
      await renewSignIn()
      return callScanFunction<{ submitted: number }>({ action: 'submit', model, ids })
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: SCANS_KEY }),
  })
}

/** Puts cards back in the queue (e.g. to read again with another model), then sends them. */
export function useRereadScans() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ model, ids }: { model: string; ids: string[] }) => {
      const { error } = await supabase
        .from('card_scans')
        .update({ status: 'pending', error: null, batch_id: null })
        .in('id', ids)
      if (error) throw error
      await renewSignIn()
      return callScanFunction<{ submitted: number }>({ action: 'submit', model, ids })
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: SCANS_KEY }),
  })
}

/** Runs the checklist search on cards already read (once per card), e.g. when the collector wants a second look. */
export function useLookupScans() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (ids: string[]) => {
      await renewSignIn()
      return callScanFunction<{ submitted: number }>({ action: 'lookup', ids })
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: SCANS_KEY }),
  })
}

/** While any card is being read or looked up, check for results every so often and refresh the inbox. */
export function useScanPolling(scans: CardScan[]) {
  const queryClient = useQueryClient()
  const out = scans.filter((s) => s.status === 'processing' || s.status === 'looking_up').length
  const poll = useQuery({
    queryKey: ['scan-poll'],
    enabled: out > 0 && !IS_DEMO,
    refetchInterval: POLL_MS,
    refetchOnWindowFocus: true,
    queryFn: () => callScanFunction<{ updated: number; processing: number }>({ action: 'poll' }),
  })
  // Fewer cards out than shown here: the background check collected them.
  const changed = poll.data && (poll.data.updated > 0 || poll.data.processing !== out)
  useEffect(() => {
    if (changed) {
      void queryClient.invalidateQueries({ queryKey: SCANS_KEY })
      void queryClient.invalidateQueries({ queryKey: AI_USAGE_KEY })
    }
  }, [poll.dataUpdatedAt, changed, queryClient])
  return poll
}

/** A card's photo to keep, plus the unedited copy for the AI. */
export type ScanCrop = CardCrop & { raw: EncodedImage }
export type ScanUpload = { front: ScanCrop; back: ScanCrop | null }

type NewScans = {
  items: ScanUpload[]
  /** What the collector said about the stack (see features/scan/stack.ts). */
  stack: Record<string, string> | null
  onProgress?: (done: number) => void
}

/** Uploads each card's photos and adds it to the inbox. Cards are saved one by one, so a failure keeps earlier ones. */
export function useCreateScans() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ items, stack, onProgress }: NewScans) => {
      if (IS_DEMO) return onProgress?.(items.length)
      const userId = await currentUserId()
      for (const [index, item] of items.entries()) {
        const id = crypto.randomUUID()
        const front = photoPath(userId, id, 'front', item.front.photo.ext, item.front)
        const back = item.back ? photoPath(userId, id, 'back', item.back.photo.ext, item.back) : null
        const frontRaw = rawPhotoPath(userId, id, 'front', item.front.raw.ext)
        const backRaw = item.back ? rawPhotoPath(userId, id, 'back', item.back.raw.ext) : null
        await Promise.all([
          uploadPhoto(front, item.front.photo),
          uploadPhoto(frontRaw, item.front.raw),
          uploadPhoto(thumbPath(front), item.front.thumb),
          ...(item.back && back && backRaw
            ? [
                uploadPhoto(back, item.back.photo),
                uploadPhoto(backRaw, item.back.raw),
                uploadPhoto(thumbPath(back), item.back.thumb),
              ]
            : []),
        ])
        const { error } = await supabase
          .from('card_scans')
          .insert({ id, front_image_path: front, back_image_path: back, front_raw_path: frontRaw, back_raw_path: backRaw, stack })
        if (error) throw error
        onProgress?.(index + 1)
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: SCANS_KEY }),
  })
}

type ScanPhotoReplacement = { scan: CardScan; side: Side; crop: ScanCrop }

/** Replaces one side's photos of a card in the inbox, the AI's copy included. What was read stays as it is. */
export function useReplaceScanPhoto() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ scan, side, crop }: ScanPhotoReplacement): Promise<CardScan> => {
      if (IS_DEMO) return scan
      const userId = await currentUserId()
      const id = crypto.randomUUID()
      const path = photoPath(userId, id, side, crop.photo.ext, crop)
      const raw = rawPhotoPath(userId, id, side, crop.raw.ext)
      await Promise.all([uploadPhoto(path, crop.photo), uploadPhoto(thumbPath(path), crop.thumb), uploadPhoto(raw, crop.raw)])
      const { data, error } = await supabase
        .from('card_scans')
        .update(side === 'front' ? { front_image_path: path, front_raw_path: raw } : { back_image_path: path, back_raw_path: raw })
        .eq('id', scan.id)
        .select()
        .single()
      if (error) {
        await removePhotos([path, raw]).catch(() => {})
        throw error
      }
      // While the AI is out with this card it may still open the old ones.
      const reading = data.status === 'processing' || data.status === 'looking_up'
      const old = side === 'front' ? [scan.front_image_path, scan.front_raw_path] : [scan.back_image_path, scan.back_raw_path]
      if (!reading) await removePhotos(old).catch(() => {})
      return data
    },
    onSuccess: (scan) =>
      queryClient.setQueryData<CardScan[]>(SCANS_KEY, (old) => old?.map((s) => (s.id === scan.id ? scan : s))),
  })
}

export function useDeleteScan() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (scan: CardScan) => {
      const { error } = await supabase.from('card_scans').delete().eq('id', scan.id)
      if (error) throw error
      await removePhotos([scan.front_image_path, scan.back_image_path, scan.front_raw_path, scan.back_raw_path])
    },
    onMutate: (scan) => {
      queryClient.setQueryData<CardScan[]>(SCANS_KEY, (old) => old?.filter((s) => s.id !== scan.id))
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: SCANS_KEY }),
  })
}

/**
 * After a scan is saved: keeps the AI's reading next to what was saved (for the accuracy panel) and drops the
 * unedited photos. The card is already safe, so neither may make the save look failed.
 */
async function closeScan(scan: CardScan, input: CardInput, cardId: string) {
  const row = readingRow(asExtraction(scan.extraction), input)
  if (row) {
    const { error } = await supabase
      .from('scan_readings')
      .insert({ ...row, extraction: row.extraction as Json, saved: row.saved as Json, card_id: cardId })
    if (error) console.error('scan_readings insert failed', error)
  }
  await removePhotos([scan.front_raw_path, scan.back_raw_path]).catch(() => {})
}

/**
 * A scan's photos for its card; photos touched up when they were taken mark the card's photos checked, unless the
 * back may still need turning.
 */
function scanPhotos({ front_image_path, back_image_path, created_at }: CardScan) {
  const upright = !back_image_path || isWholePhoto(back_image_path) || Date.parse(created_at) >= UPRIGHT_SINCE
  const photos_checked_at = upright && photosDone(front_image_path, back_image_path) ? new Date().toISOString() : null
  return { front_image_path, back_image_path, photos_checked_at }
}

/**
 * Completes a card described earlier with the scan's photos and reviewed details. Null when it's no longer
 * waiting (filled in from another device, say): the scan is then saved as a card of its own.
 */
async function fillDescribed(card: Card, scan: CardScan, input: CardInput): Promise<Card | null> {
  const filled = { ...fillIn(card, input), ...scanPhotos(scan) }
  const still = (change: CardInput | { quantity: number }) =>
    supabase
      .from('cards')
      .update(change)
      .eq('id', card.id)
      .eq('quantity', card.quantity)
      .is('front_image_path', null)
      .is('back_image_path', null)
      .select()
      .maybeSingle()
  if (card.quantity === 1) {
    const { data, error } = await still(filled)
    if (error) throw error
    return data
  }
  // One of several copies: it gets a row of its own, and the rest keep waiting.
  const added = await supabase.from('cards').insert({ ...filled, quantity: 1, description_id: card.description_id }).select().single()
  if (added.error) throw added.error
  const { data, error } = await still({ quantity: card.quantity - 1 })
  if (error || !data) {
    await supabase.from('cards').delete().eq('id', added.data.id)
    if (error) throw error
    return null
  }
  return added.data
}

/** Turns a reviewed scan into a card, or completes the described card it `fills`. The photos stay where they are and now belong to the card. */
export function useConfirmScan() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ scan, input, fills }: { scan: CardScan; input: CardInput; fills?: Card | null }) => {
      // Demo mode: the card joins the list for this visit only.
      if (IS_DEMO) {
        return fills ? { ...demoCard(fillIn(fills, input), scan), id: fills.id, description_id: fills.description_id } : demoCard(input, scan)
      }
      let card = fills ? await fillDescribed(fills, scan, input) : null
      if (!card) {
        const { data, error } = await supabase
          .from('cards')
          .insert({ ...input, ...scanPhotos(scan) })
          .select()
          .single()
        if (error) throw error
        card = data
      }
      const { error: deleteError } = await supabase.from('card_scans').delete().eq('id', scan.id)
      if (deleteError) throw deleteError
      void closeScan(scan, input, card.id).then(() => queryClient.invalidateQueries({ queryKey: SCAN_ACCURACY_KEY }))
      return card
    },
    onSuccess: (card, { scan, fills }) => {
      queryClient.setQueryData<Card[]>(CARDS_KEY, (old) => old && [card, ...old.filter((c) => c.id !== card.id)])
      // One of several described copies was split off: load the count that's left.
      if (fills && fills.id !== card.id) void queryClient.invalidateQueries({ queryKey: CARDS_KEY })
      queryClient.setQueryData<CardScan[]>(SCANS_KEY, (old) => old?.filter((s) => s.id !== scan.id))
    },
  })
}
