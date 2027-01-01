import { useMutation, useQueries, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { demoDescribed, IS_DEMO } from '../dev/demo'
import type { Draft, SetList } from '../features/cards/describeCards'
import { isBaseball, setKey } from '../features/sets/setIndex'
import type { Json } from '../lib/database.types'
import { supabase } from '../lib/supabase'
import type { Card, CardDescription, CardInput } from '../types/card'
import { CARDS_KEY } from './useCards'
import { useEnsureCardpedia } from './useCardpedia'
import { loadChecklist } from './useChecklist'
import { loadSetParallels } from './useSetParallels'

const DESCRIPTIONS_KEY = ['card-descriptions'] as const
export const NO_DESCRIPTIONS: CardDescription[] = []
const CHUNK = 500

/** Every description cards were added from, newest first. */
export function useDescriptions() {
  return useQuery({
    queryKey: DESCRIPTIONS_KEY,
    queryFn: async (): Promise<CardDescription[]> => {
      if (IS_DEMO) return NO_DESCRIPTIONS
      const { data, error } = await supabase
        .from('card_descriptions')
        .select('*')
        .order('created_at', { ascending: false })
      if (error) throw error
      return data
    },
    staleTime: 60_000,
  })
}

/** The checklist and parallels of each set described; a baseball set not seen before is looked up first (free). */
export function useSetLists(year: string, sets: string[], sport: string, enabled: boolean) {
  const queryClient = useQueryClient()
  const ensure = useEnsureCardpedia()
  return useQueries({
    queries: sets.map((set_name) => ({
      queryKey: ['described-set', setKey({ year, set_name }), sport],
      enabled,
      staleTime: 60_000,
      queryFn: async (): Promise<SetList & { problem: string | null }> => {
        const set = { year, set_name }
        const found = isBaseball(sport) ? await ensure(set) : null
        const [parallels, spots] = await Promise.all([loadSetParallels(queryClient, set), loadChecklist(queryClient, set)])
        return { set_name, spots, parallels, problem: found?.status === 'failed' ? found.error : null }
      },
    })),
  })
}

async function insertCards(rows: CardInput[]) {
  for (let i = 0; i < rows.length; i += CHUNK) {
    const { error } = await supabase.from('cards').insert(rows.slice(i, i + CHUNK))
    if (error) throw error
  }
}

/** Only cards never photographed or sold: the rest hold work of the collector's own. */
const waitingCards = (id: string) =>
  supabase
    .from('cards')
    .delete()
    .eq('description_id', id)
    .is('front_image_path', null)
    .is('back_image_path', null)
    .is('sold_date', null)
    .is('sold_price', null)

const refresh = (queryClient: QueryClient) =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: CARDS_KEY }),
    queryClient.invalidateQueries({ queryKey: DESCRIPTIONS_KEY }),
  ])

/** Demo mode keeps everything in the cache, for this visit. */
function demoChange(queryClient: QueryClient, change: (cards: Card[]) => Card[], descriptions?: (d: CardDescription[]) => CardDescription[]) {
  queryClient.setQueryData<Card[]>(CARDS_KEY, (old) => change(old ?? []))
  if (descriptions) queryClient.setQueryData<CardDescription[]>(DESCRIPTIONS_KEY, (old) => descriptions(old ?? []))
}

export type NewDescription = { draft: Draft; title: string; cards: CardInput[] }

/** Adds every card of a description, without photos. All or none: a failure partway takes the batch back out. */
export function useAddDescribed() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ draft, title, cards }: NewDescription): Promise<string> => {
      const { guesses: _, ...details } = draft
      const row = { kind: draft.kind!, title, details: details as unknown as NonNullable<Json> }
      if (IS_DEMO) {
        const id = crypto.randomUUID()
        const added = { ...row, id, user_id: 'demo', created_at: new Date().toISOString() } as CardDescription
        demoChange(queryClient, (old) => [...cards.map((c) => demoDescribed(c, id)), ...old], (old) => [added, ...old])
        return id
      }
      const { data, error } = await supabase.from('card_descriptions').insert(row).select('id').single()
      if (error) throw error
      try {
        await insertCards(cards.map((c) => ({ ...c, description_id: data.id })))
      } catch (err) {
        await waitingCards(data.id)
        await supabase.from('card_descriptions').delete().eq('id', data.id)
        throw err
      }
      return data.id
    },
    onSettled: () => (IS_DEMO ? undefined : refresh(queryClient)),
  })
}

/** Ticks changed on a description: adds cards, and removes ones that still have no photo. */
export function useChangeDescribed() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, add, remove }: { id: string; add: CardInput[]; remove: string[] }) => {
      if (IS_DEMO) {
        return demoChange(queryClient, (old) => [...add.map((c) => demoDescribed(c, id)), ...old.filter((c) => !remove.includes(c.id))])
      }
      // Added first, so a failure never leaves fewer cards than before. In chunks: the ids go in the address.
      await insertCards(add.map((c) => ({ ...c, description_id: id })))
      for (let i = 0; i < remove.length; i += 100) {
        const { error } = await waitingCards(id).in('id', remove.slice(i, i + 100))
        if (error) throw error
      }
    },
    onSettled: () => (IS_DEMO ? undefined : refresh(queryClient)),
  })
}

/** Takes a description back: its cards without a photo go; photographed ones stay as ordinary cards. */
export function useUndoDescribed() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      if (IS_DEMO) {
        const gone = (c: Card) => c.description_id === id && !c.front_image_path
        return demoChange(
          queryClient,
          (old) => old.filter((c) => !gone(c)).map((c) => (c.description_id === id ? { ...c, description_id: null } : c)),
          (old) => old.filter((d) => d.id !== id),
        )
      }
      const { error } = await waitingCards(id)
      if (error) throw error
      const done = await supabase.from('card_descriptions').delete().eq('id', id)
      if (done.error) throw done.error
    },
    onSettled: () => (IS_DEMO ? undefined : refresh(queryClient)),
  })
}
