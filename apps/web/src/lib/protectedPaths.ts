/** Paths that require a Supabase session. */
export const PROTECTED_PATHS = [
  "/dashboard",
  "/generate",
  "/library",
  "/upgrade",
  "/settings",
] as const;

export function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`)
  );
}
