import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

/**
 * Protected dashboard page.
 * Reads the Supabase session server-side via @supabase/ssr.
 * Redirects to /login if no active session is found.
 */
export default async function DashboardPage() {
  const cookieStore = await cookies();

  const supabase = createServerClient(
    process.env["NEXT_PUBLIC_SUPABASE_URL"] ?? "",
    process.env["NEXT_PUBLIC_SUPABASE_ANON_KEY"] ?? "",
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(
          cookiesToSet: Array<{
            name: string;
            value: string;
            options?: Parameters<typeof cookieStore.set>[2];
          }>
        ) {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        },
      },
    }
  );

  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session) {
    redirect("/login");
  }

  return (
    <main>
      <h1>Dashboard</h1>
      <p>Welcome, {session.user.email}</p>
      <p>
        <a href="/generate">Create your tattoo</a>
        {" · "}
        <a href="/library">My designs</a>
        {" · "}
        <a href="/upgrade">Upgrade your plan</a>
      </p>
    </main>
  );
}
