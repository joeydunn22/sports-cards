export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      ai_usage: {
        Row: {
          cards: number
          created_at: string
          dollars: number
          id: string
          input_tokens: number | null
          kind: string
          model: string
          output_tokens: number | null
          searches: number
          user_id: string
        }
        Insert: {
          cards?: number
          created_at?: string
          dollars: number
          id?: string
          input_tokens?: number | null
          kind: string
          model: string
          output_tokens?: number | null
          searches?: number
          user_id?: string
        }
        Update: {
          cards?: number
          created_at?: string
          dollars?: number
          id?: string
          input_tokens?: number | null
          kind?: string
          model?: string
          output_tokens?: number | null
          searches?: number
          user_id?: string
        }
        Relationships: []
      }
      app_settings: {
        Row: {
          auto_lookup: boolean
          confirm_ai_runs: boolean
          credit_dollars: number | null
          credit_set_at: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          auto_lookup?: boolean
          confirm_ai_runs?: boolean
          credit_dollars?: number | null
          credit_set_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          auto_lookup?: boolean
          confirm_ai_runs?: boolean
          credit_dollars?: number | null
          credit_set_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      card_descriptions: {
        Row: {
          created_at: string
          details: NonNullable<Json>
          id: string
          kind: string
          title: string
          user_id: string
        }
        Insert: {
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          kind: string
          title: string
          user_id?: string
        }
        Update: {
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          kind?: string
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      card_scans: {
        Row: {
          back_image_path: string | null
          back_raw_path: string | null
          batch_id: string | null
          created_at: string
          error: string | null
          extraction: Json | null
          front_image_path: string
          front_raw_path: string | null
          id: string
          stack: Json | null
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          back_image_path?: string | null
          back_raw_path?: string | null
          batch_id?: string | null
          created_at?: string
          error?: string | null
          extraction?: Json | null
          front_image_path: string
          front_raw_path?: string | null
          id?: string
          stack?: Json | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          back_image_path?: string | null
          back_raw_path?: string | null
          batch_id?: string | null
          created_at?: string
          error?: string | null
          extraction?: Json | null
          front_image_path?: string
          front_raw_path?: string | null
          id?: string
          stack?: Json | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      cardpedia_imports: {
        Row: {
          cards: number
          created_at: string
          error: string | null
          id: string
          page: string | null
          parallels: number
          set_key: string | null
          set_name: string
          status: string
          updated_at: string
          user_id: string
          year: string
        }
        Insert: {
          cards?: number
          created_at?: string
          error?: string | null
          id?: string
          page?: string | null
          parallels?: number
          set_key?: string | null
          set_name: string
          status: string
          updated_at?: string
          user_id?: string
          year: string
        }
        Update: {
          cards?: number
          created_at?: string
          error?: string | null
          id?: string
          page?: string | null
          parallels?: number
          set_key?: string | null
          set_name?: string
          status?: string
          updated_at?: string
          user_id?: string
          year?: string
        }
        Relationships: []
      }
      cards: {
        Row: {
          back_image_path: string | null
          card_number: string
          cert_number: string | null
          created_at: string
          description_id: string | null
          estimated_value: number | null
          front_image_path: string | null
          grade: string | null
          grade_company: string | null
          id: string
          insert_name: string | null
          is_auto: boolean
          is_first_bowman: boolean
          is_graded: boolean
          is_relic: boolean
          is_rookie: boolean
          parallel: string | null
          variation: string | null
          photos_checked_at: string | null
          player: string
          print_run: number | null
          purchase_date: string | null
          purchase_price: number | null
          quantity: number
          raw_condition: string | null
          serial_number: number | null
          set_name: string
          sold_date: string | null
          sold_price: number | null
          sport: string
          team: string | null
          updated_at: string
          user_id: string
          year: string
        }
        Insert: {
          back_image_path?: string | null
          card_number: string
          cert_number?: string | null
          created_at?: string
          description_id?: string | null
          estimated_value?: number | null
          front_image_path?: string | null
          grade?: string | null
          grade_company?: string | null
          id?: string
          insert_name?: string | null
          is_auto?: boolean
          is_first_bowman?: boolean
          is_graded?: boolean
          is_relic?: boolean
          is_rookie?: boolean
          parallel?: string | null
          variation?: string | null
          photos_checked_at?: string | null
          player: string
          print_run?: number | null
          purchase_date?: string | null
          purchase_price?: number | null
          quantity?: number
          raw_condition?: string | null
          serial_number?: number | null
          set_name: string
          sold_date?: string | null
          sold_price?: number | null
          sport: string
          team?: string | null
          updated_at?: string
          user_id?: string
          year: string
        }
        Update: {
          back_image_path?: string | null
          card_number?: string
          cert_number?: string | null
          created_at?: string
          description_id?: string | null
          estimated_value?: number | null
          front_image_path?: string | null
          grade?: string | null
          grade_company?: string | null
          id?: string
          insert_name?: string | null
          is_auto?: boolean
          is_first_bowman?: boolean
          is_graded?: boolean
          is_relic?: boolean
          is_rookie?: boolean
          parallel?: string | null
          variation?: string | null
          photos_checked_at?: string | null
          player?: string
          print_run?: number | null
          purchase_date?: string | null
          purchase_price?: number | null
          quantity?: number
          raw_condition?: string | null
          serial_number?: number | null
          set_name?: string
          sold_date?: string | null
          sold_price?: number | null
          sport?: string
          team?: string | null
          updated_at?: string
          user_id?: string
          year?: string
        }
        Relationships: [
          {
            foreignKeyName: "cards_description_id_fkey"
            columns: ["description_id"]
            isOneToOne: false
            referencedRelation: "card_descriptions"
            referencedColumns: ["id"]
          },
        ]
      }
      checklist_entries: {
        Row: {
          card_number: string
          created_at: string
          id: string
          insert_name: string
          is_rookie: boolean
          player: string
          player_key: string | null
          set_key: string | null
          set_name: string
          source: string
          source_url: string | null
          sport: string | null
          spot_key: string | null
          team: string | null
          updated_at: string
          user_id: string
          year: string
        }
        Insert: {
          card_number: string
          created_at?: string
          id?: string
          insert_name?: string
          is_rookie?: boolean
          player: string
          player_key?: string | null
          set_key?: string | null
          set_name: string
          source: string
          source_url?: string | null
          sport?: string | null
          spot_key?: string | null
          team?: string | null
          updated_at?: string
          user_id?: string
          year: string
        }
        Update: {
          card_number?: string
          created_at?: string
          id?: string
          insert_name?: string
          is_rookie?: boolean
          player?: string
          player_key?: string | null
          set_key?: string | null
          set_name?: string
          source?: string
          source_url?: string | null
          sport?: string | null
          spot_key?: string | null
          team?: string | null
          updated_at?: string
          user_id?: string
          year?: string
        }
        Relationships: []
      }
      keepalive: {
        Row: {
          id: number
          pinged_at: string
        }
        Insert: {
          id: number
          pinged_at?: string
        }
        Update: {
          id?: number
          pinged_at?: string
        }
        Relationships: []
      }
      parallel_fetches: {
        Row: {
          batch_id: string | null
          created_at: string
          error: string | null
          found: number | null
          id: string
          notes: string | null
          set_key: string | null
          set_name: string
          status: string
          updated_at: string
          user_id: string
          year: string
        }
        Insert: {
          batch_id?: string | null
          created_at?: string
          error?: string | null
          found?: number | null
          id?: string
          notes?: string | null
          set_key?: string | null
          set_name: string
          status?: string
          updated_at?: string
          user_id?: string
          year: string
        }
        Update: {
          batch_id?: string | null
          created_at?: string
          error?: string | null
          found?: number | null
          id?: string
          notes?: string | null
          set_key?: string | null
          set_name?: string
          status?: string
          updated_at?: string
          user_id?: string
          year?: string
        }
        Relationships: []
      }
      price_history: {
        Row: {
          card_id: string
          created_at: string
          id: string
          source: string
          user_id: string
          value: number
        }
        Insert: {
          card_id: string
          created_at?: string
          id?: string
          source?: string
          user_id?: string
          value: number
        }
        Update: {
          card_id?: string
          created_at?: string
          id?: string
          source?: string
          user_id?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "price_history_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "cards"
            referencedColumns: ["id"]
          },
        ]
      }
      scan_readings: {
        Row: {
          card_id: string | null
          created_at: string
          extraction: Json
          final_wrong: string[]
          first_wrong: string[]
          id: string
          model: string
          saved: Json
          user_id: string
        }
        Insert: {
          card_id?: string | null
          created_at?: string
          extraction: Json
          final_wrong?: string[]
          first_wrong?: string[]
          id?: string
          model: string
          saved: Json
          user_id?: string
        }
        Update: {
          card_id?: string | null
          created_at?: string
          extraction?: Json
          final_wrong?: string[]
          first_wrong?: string[]
          id?: string
          model?: string
          saved?: Json
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "scan_readings_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "cards"
            referencedColumns: ["id"]
          },
        ]
      }
      set_parallels: {
        Row: {
          created_at: string
          id: string
          insert_name: string
          parallel: string
          parallel_key: string | null
          print_run: number | null
          set_key: string | null
          set_name: string
          source: string
          source_url: string | null
          updated_at: string
          user_id: string
          year: string
        }
        Insert: {
          created_at?: string
          id?: string
          insert_name?: string
          parallel: string
          parallel_key?: string | null
          print_run?: number | null
          set_key?: string | null
          set_name: string
          source: string
          source_url?: string | null
          updated_at?: string
          user_id?: string
          year: string
        }
        Update: {
          created_at?: string
          id?: string
          insert_name?: string
          parallel?: string
          parallel_key?: string | null
          print_run?: number | null
          set_key?: string | null
          set_name?: string
          source?: string
          source_url?: string | null
          updated_at?: string
          user_id?: string
          year?: string
        }
        Relationships: []
      }
    }
    Views: {
      known_sets: {
        Row: {
          cards: number | null
          has_list: boolean | null
          parallels: number | null
          set_key: string | null
          set_name: string | null
          year: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      checklist_norm: { Args: { value: string }; Returns: string }
      checklist_spot_key: {
        Args: {
          card_number: string
          insert_name: string
          set_name: string
          year: string
        }
        Returns: string
      }
      keepalive: { Args: never; Returns: string }
      set_key: { Args: { set_name: string; year: string }; Returns: string }
      set_parallel_key: {
        Args: {
          insert_name: string
          parallel: string
          set_name: string
          year: string
        }
        Returns: string
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
