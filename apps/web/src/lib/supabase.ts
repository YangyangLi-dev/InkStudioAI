import { createBrowserClient } from "@supabase/ssr";

const supabaseUrl = process.env["NEXT_PUBLIC_SUPABASE_URL"] ?? "";
const supabaseAnonKey = process.env["NEXT_PUBLIC_SUPABASE_ANON_KEY"] ?? "";

/**
 * Singleton Supabase browser client for use in Client Components.
 * Uses @supabase/ssr for cookie-based session management compatible with Next.js.
 */
export const supabase = createBrowserClient(supabaseUrl, supabaseAnonKey);
