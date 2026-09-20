export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      users: {
        Row: {
          id: string;
          email: string;
          created_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id: string;
          email: string;
          created_at?: string;
          deleted_at?: string | null;
        };
        Update: {
          id?: string;
          email?: string;
          created_at?: string;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      photos: {
        Row: {
          id: string;
          user_id: string;
          storage_key: string;
          uploaded_at: string;
          consent_given_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          storage_key: string;
          uploaded_at?: string;
          consent_given_at: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          storage_key?: string;
          uploaded_at?: string;
          consent_given_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'photos_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      generations: {
        Row: {
          id: string;
          user_id: string;
          photo_id: string | null;
          prompt: string;
          style: string;
          status: string;
          result_storage_key: string | null;
          replicate_id: string | null;
          seed: number | null;
          model_version: string | null;
          name: string | null;
          tags: string[];
          deleted_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          photo_id?: string | null;
          prompt: string;
          style: string;
          status?: string;
          result_storage_key?: string | null;
          replicate_id?: string | null;
          seed?: number | null;
          model_version?: string | null;
          name?: string | null;
          tags?: string[];
          deleted_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          photo_id?: string | null;
          prompt?: string;
          style?: string;
          status?: string;
          result_storage_key?: string | null;
          replicate_id?: string | null;
          seed?: number | null;
          model_version?: string | null;
          name?: string | null;
          tags?: string[];
          deleted_at?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'generations_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'generations_photo_id_fkey';
            columns: ['photo_id'];
            isOneToOne: false;
            referencedRelation: 'photos';
            referencedColumns: ['id'];
          },
        ];
      };
      subscriptions: {
        Row: {
          id: string;
          user_id: string;
          stripe_customer_id: string;
          stripe_subscription_id: string;
          tier: string;
          status: string;
          current_period_end: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          stripe_customer_id: string;
          stripe_subscription_id: string;
          tier?: string;
          status?: string;
          current_period_end: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          stripe_customer_id?: string;
          stripe_subscription_id?: string;
          tier?: string;
          status?: string;
          current_period_end?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'subscriptions_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      entitlements: {
        Row: {
          id: string;
          user_id: string;
          tier: string;
          generations_used: number;
          generations_limit: number;
          reset_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          tier?: string;
          generations_used?: number;
          generations_limit?: number;
          reset_at: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          tier?: string;
          generations_used?: number;
          generations_limit?: number;
          reset_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'entitlements_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: true;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      usage_events: {
        Row: {
          id: string;
          user_id: string;
          event_type: string;
          metadata: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          event_type: string;
          metadata?: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          event_type?: string;
          metadata?: Json;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'usage_events_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      consent_log: {
        Row: {
          id: string;
          user_id: string;
          consent_type: string;
          consented_at: string;
          ip_hash: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          consent_type: string;
          consented_at?: string;
          ip_hash?: string | null;
        };
        Update: {
          id?: string;
          user_id?: string;
          consent_type?: string;
          consented_at?: string;
          ip_hash?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'consent_log_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      stripe_events: {
        Row: {
          id: string;
          processed_at: string;
        };
        Insert: {
          id: string;
          processed_at?: string;
        };
        Update: {
          id?: string;
          processed_at?: string;
        };
        Relationships: [];
      };
      // Phase 3C — Studio multi-tenancy
      studios: {
        Row: {
          id: string;
          name: string;
          owner_user_id: string;
          stripe_subscription_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          owner_user_id: string;
          stripe_subscription_id?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          owner_user_id?: string;
          stripe_subscription_id?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'studios_owner_user_id_fkey';
            columns: ['owner_user_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      studio_members: {
        Row: {
          studio_id: string;
          user_id: string;
          role: 'owner' | 'artist';
          invited_at: string;
          accepted_at: string | null;
        };
        Insert: {
          studio_id: string;
          user_id: string;
          role?: 'owner' | 'artist';
          invited_at?: string;
          accepted_at?: string | null;
        };
        Update: {
          studio_id?: string;
          user_id?: string;
          role?: 'owner' | 'artist';
          invited_at?: string;
          accepted_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'studio_members_studio_id_fkey';
            columns: ['studio_id'];
            isOneToOne: false;
            referencedRelation: 'studios';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'studio_members_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      // Phase 3B — NeRF scar-cover jobs
      nerf_jobs: {
        Row: {
          id: string;
          user_id: string;
          luma_job_id: string | null;
          photo_keys: string[];
          status: 'queued' | 'processing' | 'completed' | 'failed';
          result_mesh_key: string | null;
          error: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          luma_job_id?: string | null;
          photo_keys: string[];
          status?: 'queued' | 'processing' | 'completed' | 'failed';
          result_mesh_key?: string | null;
          error?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          luma_job_id?: string | null;
          photo_keys?: string[];
          status?: 'queued' | 'processing' | 'completed' | 'failed';
          result_mesh_key?: string | null;
          error?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'nerf_jobs_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
  };
}

// Convenience row types
export type UserRow = Database['public']['Tables']['users']['Row'];
export type PhotoRow = Database['public']['Tables']['photos']['Row'];
export type GenerationRow = Database['public']['Tables']['generations']['Row'];
export type SubscriptionRow = Database['public']['Tables']['subscriptions']['Row'];
export type EntitlementRow = Database['public']['Tables']['entitlements']['Row'];
export type UsageEventRow = Database['public']['Tables']['usage_events']['Row'];
export type ConsentLogRow = Database['public']['Tables']['consent_log']['Row'];
export type StripeEventRow = Database['public']['Tables']['stripe_events']['Row'];
export type StudioRow = Database['public']['Tables']['studios']['Row'];
export type StudioMemberRow = Database['public']['Tables']['studio_members']['Row'];
export type NerfJobRow = Database['public']['Tables']['nerf_jobs']['Row'];
