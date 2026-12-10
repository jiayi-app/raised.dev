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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      api_keys: {
        Row: {
          created_at: string
          id: string
          key_hash: string
          last_used_at: string | null
          last4: string
          name: string
          revoked_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          key_hash: string
          last_used_at?: string | null
          last4: string
          name?: string
          revoked_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          key_hash?: string
          last_used_at?: string | null
          last4?: string
          name?: string
          revoked_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      api_usage: {
        Row: {
          created_at: string
          endpoint: string
          id: number
          key_id: string
          status: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          endpoint: string
          id?: never
          key_id: string
          status: number
          user_id: string
        }
        Update: {
          created_at?: string
          endpoint?: string
          id?: never
          key_id?: string
          status?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "api_usage_key_id_fkey"
            columns: ["key_id"]
            isOneToOne: false
            referencedRelation: "api_keys"
            referencedColumns: ["id"]
          },
        ]
      }
      companies: {
        Row: {
          a16z_speedrun_cohort: string | null
          black_founded: boolean | null
          country: string | null
          crunchbase_url: string | null
          domain: string | null
          enrich_checked_at: string | null
          enrich_error: string | null
          enriched_at: string | null
          facebook_url: string | null
          founders: Json | null
          github_url: string | null
          hispanic_latino_founded: boolean | null
          hq_state: string | null
          id: string
          industries: string[]
          industry_group: string | null
          investor_sources: NonNullable<Json>
          investors: string[]
          is_hiring: boolean
          last_raise_amount: number | null
          last_raise_date: string | null
          launched_at: string | null
          linkedin_url: string | null
          locations: string[]
          logo_url: string | null
          long_description: string | null
          name: string
          name_norm: string | null
          nonprofit: boolean | null
          one_liner: string | null
          open_jobs: number | null
          primary_partner: string | null
          raises: NonNullable<Json>
          regions: string[]
          search: unknown
          sec_cik: string | null
          slug: string
          source: string
          source_url: string | null
          sources: string[]
          stage: string | null
          status: string
          tags: string[]
          team_size: number | null
          top_company: boolean | null
          twitter_url: string | null
          updated_at: string
          website: string | null
          women_founded: boolean | null
          yc_batch: string | null
          yc_batch_original: string | null
          yc_id: number | null
          yc_url: string | null
          year_founded: number | null
          company_json: Json | null
        }
        ComputedFields: "company_json"
        Insert: {
          a16z_speedrun_cohort?: string | null
          black_founded?: boolean | null
          country?: string | null
          crunchbase_url?: string | null
          domain?: string | null
          enrich_checked_at?: string | null
          enrich_error?: string | null
          enriched_at?: string | null
          facebook_url?: string | null
          founders?: Json | null
          github_url?: string | null
          hispanic_latino_founded?: boolean | null
          hq_state?: string | null
          id?: string
          industries?: string[]
          industry_group?: string | null
          investor_sources?: NonNullable<Json>
          investors?: string[]
          is_hiring?: boolean
          last_raise_amount?: number | null
          last_raise_date?: string | null
          launched_at?: string | null
          linkedin_url?: string | null
          locations?: string[]
          logo_url?: string | null
          long_description?: string | null
          name: string
          name_norm?: never
          nonprofit?: boolean | null
          one_liner?: string | null
          open_jobs?: number | null
          primary_partner?: string | null
          raises?: NonNullable<Json>
          regions?: string[]
          search?: never
          sec_cik?: string | null
          slug: string
          source?: string
          source_url?: string | null
          sources?: string[]
          stage?: string | null
          status?: string
          tags?: string[]
          team_size?: number | null
          top_company?: boolean | null
          twitter_url?: string | null
          updated_at?: string
          website?: string | null
          women_founded?: boolean | null
          yc_batch?: string | null
          yc_batch_original?: string | null
          yc_id?: number | null
          yc_url?: string | null
          year_founded?: number | null
        }
        Update: {
          a16z_speedrun_cohort?: string | null
          black_founded?: boolean | null
          country?: string | null
          crunchbase_url?: string | null
          domain?: string | null
          enrich_checked_at?: string | null
          enrich_error?: string | null
          enriched_at?: string | null
          facebook_url?: string | null
          founders?: Json | null
          github_url?: string | null
          hispanic_latino_founded?: boolean | null
          hq_state?: string | null
          id?: string
          industries?: string[]
          industry_group?: string | null
          investor_sources?: NonNullable<Json>
          investors?: string[]
          is_hiring?: boolean
          last_raise_amount?: number | null
          last_raise_date?: string | null
          launched_at?: string | null
          linkedin_url?: string | null
          locations?: string[]
          logo_url?: string | null
          long_description?: string | null
          name?: string
          name_norm?: never
          nonprofit?: boolean | null
          one_liner?: string | null
          open_jobs?: number | null
          primary_partner?: string | null
          raises?: NonNullable<Json>
          regions?: string[]
          search?: never
          sec_cik?: string | null
          slug?: string
          source?: string
          source_url?: string | null
          sources?: string[]
          stage?: string | null
          status?: string
          tags?: string[]
          team_size?: number | null
          top_company?: boolean | null
          twitter_url?: string | null
          updated_at?: string
          website?: string | null
          women_founded?: boolean | null
          yc_batch?: string | null
          yc_batch_original?: string | null
          yc_id?: number | null
          yc_url?: string | null
          year_founded?: number | null
        }
        Relationships: []
      }
      form_d_days: {
        Row: {
          day: string
          filings: number
          final: boolean
          listed_at: string
        }
        ComputedFields: never
        Insert: {
          day: string
          filings?: number
          final?: boolean
          listed_at?: string
        }
        Update: {
          day?: string
          filings?: number
          final?: boolean
          listed_at?: string
        }
        Relationships: []
      }
      form_d_filings: {
        Row: {
          accession: string
          attempts: number
          cik: string
          claimed_at: string | null
          error: string | null
          filed_date: string
          form: string
          issuer_name: string | null
          processed_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          accession: string
          attempts?: number
          cik: string
          claimed_at?: string | null
          error?: string | null
          filed_date: string
          form: string
          issuer_name?: string | null
          processed_at?: string | null
          status?: string
        }
        Update: {
          accession?: string
          attempts?: number
          cik?: string
          claimed_at?: string | null
          error?: string | null
          filed_date?: string
          form?: string
          issuer_name?: string | null
          processed_at?: string | null
          status?: string
        }
        Relationships: []
      }
      import_runs: {
        Row: {
          details: Json | null
          error: string | null
          finished_at: string | null
          id: number
          note: string | null
          rows_inserted: number
          rows_updated: number
          source: string
          started_at: string
        }
        ComputedFields: never
        Insert: {
          details?: Json | null
          error?: string | null
          finished_at?: string | null
          id?: never
          note?: string | null
          rows_inserted?: number
          rows_updated?: number
          source: string
          started_at?: string
        }
        Update: {
          details?: Json | null
          error?: string | null
          finished_at?: string | null
          id?: never
          note?: string | null
          rows_inserted?: number
          rows_updated?: number
          source?: string
          started_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      api_authenticate: {
        Args: {
          p_endpoint: string
          p_key_hash: string
          p_per_day: number
          p_per_minute: number
        }
        Returns: Json
      }
      api_filters: { Args: Record<PropertyKey, never>; Returns: Json }
      api_finish: {
        Args: { p_status: number; p_usage_id: number }
        Returns: undefined
      }
      api_get_company: { Args: { p_slug: string }; Returns: Json }
      api_list_companies: { Args: { p: Json }; Returns: Json }
      api_list_founders: { Args: { p: Json }; Returns: Json }
      api_stats: { Args: Record<PropertyKey, never>; Returns: Json }
      apply_yc_flags: { Args: { p: Json }; Returns: Json }
      company_json: {
        Args: {
          c: Omit<
            Database["public"]["Tables"]["companies"]["Row"],
            Database["public"]["Tables"]["companies"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      enrich_yc_apply: { Args: { p_rows: Json }; Returns: Json }
      enrich_yc_progress: { Args: Record<PropertyKey, never>; Returns: Json }
      form_d_apply: { Args: { p_rows: Json }; Returns: Json }
      form_d_claim: {
        Args: { p_limit: number }
        Returns: {
          accession: string
          cik: string
          filed_date: string
          form: string
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      import_yc_companies: { Args: { p_rows: Json }; Returns: Json }
      merge_portfolio: { Args: { p_rows: Json }; Returns: Json }
      merge_source_companies: {
        Args: { p_investor: string; p_rows: Json; p_source: string }
        Returns: Json
      }
      normalize_company_name: { Args: { p: string }; Returns: string }
      public_company_count: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      public_source_counts: { Args: Record<PropertyKey, never>; Returns: Json }
      remove_stale_yc: { Args: { p_slugs: string[] }; Returns: Json }
      unique_company_slug: { Args: { p_name: string }; Returns: string }
    }
    Enums: {
      app_role: "admin" | "user"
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
    Enums: {
      app_role: ["admin", "user"],
    },
  },
} as const
