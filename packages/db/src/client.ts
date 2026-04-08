import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createBrowserClient as createSupabaseBrowserClient } from '@supabase/ssr';
import type { Database } from './types.js';

/**
 * Creates a Supabase client using the anon key (respects RLS).
 * Reads SUPABASE_URL and SUPABASE_ANON_KEY from environment variables.
 */
export function createAnonClient(): SupabaseClient<Database> {
  const url = process.env['SUPABASE_URL'];
  const anonKey = process.env['SUPABASE_ANON_KEY'];

  if (!url) {
    throw new Error('SUPABASE_URL environment variable is required');
  }
  if (!anonKey) {
    throw new Error('SUPABASE_ANON_KEY environment variable is required');
  }

  return createClient<Database>(url, anonKey);
}

/**
 * Creates a Supabase client using the service role key (bypasses RLS).
 * Only use on the server side (e.g., Stripe webhook handler).
 * Reads SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from environment variables.
 */
export function createServiceRoleClient(): SupabaseClient<Database> {
  const url = process.env['SUPABASE_URL'];
  const serviceRoleKey = process.env['SUPABASE_SERVICE_ROLE_KEY'];

  if (!url) {
    throw new Error('SUPABASE_URL environment variable is required');
  }
  if (!serviceRoleKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY environment variable is required');
  }

  return createClient<Database>(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

/**
 * Creates a Supabase client authenticated as a specific user via JWT.
 * Used for impersonating a user in tests or server-side user-scoped operations.
 */
export function createUserClient(accessToken: string): SupabaseClient<Database> {
  const url = process.env['SUPABASE_URL'];
  const anonKey = process.env['SUPABASE_ANON_KEY'];

  if (!url) {
    throw new Error('SUPABASE_URL environment variable is required');
  }
  if (!anonKey) {
    throw new Error('SUPABASE_ANON_KEY environment variable is required');
  }

  const client = createClient<Database>(url, anonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  return client;
}

/**
 * Creates a Supabase browser client using @supabase/ssr.
 * Use this in Next.js Client Components for cookie-based session management.
 * Reads NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.
 */
export function createBrowserClient() {
  const url = process.env['NEXT_PUBLIC_SUPABASE_URL'];
  const anonKey = process.env['NEXT_PUBLIC_SUPABASE_ANON_KEY'];

  if (!url) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL environment variable is required');
  }
  if (!anonKey) {
    throw new Error('NEXT_PUBLIC_SUPABASE_ANON_KEY environment variable is required');
  }

  return createSupabaseBrowserClient<Database>(url, anonKey);
}
