// Types for the Supabase tables this app uses, matching supabase/migrations. If you change the schema, update this
// file or regenerate it with: npx supabase gen types typescript --project-id <project-ref> > src/database.types.ts

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string
          full_name: string | null
          preferences: Json | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id: string
          full_name?: string | null
          preferences?: Json | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          full_name?: string | null
          preferences?: Json | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      saved_stories: {
        Row: {
          user_id: string
          url: string
          title: string
          source: string
          published: string
          saved_at: string
        }
        Insert: {
          user_id: string
          url: string
          title: string
          source: string
          published?: string
          saved_at?: string
        }
        Update: {
          user_id?: string
          url?: string
          title?: string
          source?: string
          published?: string
          saved_at?: string
        }
        Relationships: []
      }
      story_feedback: {
        Row: {
          user_id: string
          url: string
          title: string
          sentiment: 'more' | 'less'
          updated_at: string
        }
        Insert: {
          user_id: string
          url: string
          title: string
          sentiment: 'more' | 'less'
          updated_at?: string
        }
        Update: {
          user_id?: string
          url?: string
          title?: string
          sentiment?: 'more' | 'less'
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: { [_ in never]: never }
    Functions: {
      delete_own_account: {
        Args: Record<string, never>
        Returns: undefined
      }
    }
    Enums: { [_ in never]: never }
    CompositeTypes: { [_ in never]: never }
  }
}
