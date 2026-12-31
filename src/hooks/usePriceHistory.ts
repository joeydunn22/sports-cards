import { useQuery } from '@tanstack/react-query'
import { IS_DEMO } from '../dev/demo'
import { supabase } from '../lib/supabase'

export type PricePoint = { id: string; value: number; created_at: string }

/** A card's past values, newest first (public.price_history, written by the database when the value changes). */
export function usePriceHistory(cardId: string, value: number | null) {
  return useQuery({
    // The current value is part of the key, so a new one shows up in the list.
    queryKey: ['price-history', cardId, value],
    enabled: value != null,
    queryFn: async (): Promise<PricePoint[]> => {
      if (IS_DEMO) return []
      const { data, error } = await supabase
        .from('price_history')
        .select('id, value, created_at')
        .eq('card_id', cardId)
        .order('created_at', { ascending: false })
        .limit(20)
      if (error) throw error
      return data
    },
  })
}
