import { useQuery } from '@tanstack/react-query'
import { IS_DEMO } from '../dev/demo'
import { cleanAccuracy, type ReadingRow } from '../features/scan/accuracy'
import { supabase } from '../lib/supabase'

export const SCAN_ACCURACY_KEY = ['scan-accuracy'] as const
type Row = Pick<ReadingRow, 'model' | 'first_wrong' | 'final_wrong'>

/** Enough to judge by, and within Supabase's cap on one response. */
const LATEST = 1000

/** How the AI's readings compared with what was saved, for the latest reviewed scans. */
export function useScanAccuracy() {
  return useQuery({
    queryKey: SCAN_ACCURACY_KEY,
    queryFn: async (): Promise<Row[]> => {
      if (IS_DEMO) {
        return [
          { model: 'claude-sonnet-5-6', first_wrong: ['set_name'], final_wrong: [] },
          { model: 'claude-sonnet-5-6', first_wrong: ['parallel'], final_wrong: ['parallel'] },
          { model: 'claude-sonnet-5-6', first_wrong: [], final_wrong: [] },
        ]
      }
      const { data, error } = await supabase
        .from('scan_readings')
        .select('model, first_wrong, final_wrong')
        .order('created_at', { ascending: false })
        .limit(LATEST)
      if (error) throw error
      return data
    },
  })
}

/** Whole readings are a few KB each, so fewer of them. */
const LATEST_WHOLE = 300

/** How often a card the AI had no doubt about was right, for the latest reviewed scans. */
export function useCleanAccuracy() {
  return useQuery({
    queryKey: [...SCAN_ACCURACY_KEY, 'clean'],
    queryFn: async () => {
      if (IS_DEMO) return { cards: 24, right: 23 }
      const { data, error } = await supabase
        .from('scan_readings')
        .select('extraction, final_wrong')
        .order('created_at', { ascending: false })
        .limit(LATEST_WHOLE)
      if (error) throw error
      return cleanAccuracy(data)
    },
  })
}
