import type { Database } from '../lib/database.types'

export type Card = Database['public']['Tables']['cards']['Row']
export type CardInput = Database['public']['Tables']['cards']['Insert']
export type CardScan = Database['public']['Tables']['card_scans']['Row']
export type CardDescription = Database['public']['Tables']['card_descriptions']['Row']
