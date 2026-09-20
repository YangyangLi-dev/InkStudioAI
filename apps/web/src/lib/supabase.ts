import { createBrowserClient } from "@supabase/ssr";

/** Placeholders let `next build` prerender without live secrets. Runtime still needs real env. */
const supabaseUrl =
  process.env["NEXT_PUBLIC_SUPABASE_URL"] ||
  "https://placeholder.supabase.co";
const supabaseAnonKey =
  process.env["NEXT_PUBLIC_SUPABASE_ANON_KEY"] ||
  "sb_placeholder_anon_key";

/**
 * Singleton Supabase browser client for use in Client Components.
 * Uses @supabase/ssr for cookie-based session management compatible with Next.js.
 */
export const supabase = createBrowserClient(supabaseUrl, supabaseAnonKey);
