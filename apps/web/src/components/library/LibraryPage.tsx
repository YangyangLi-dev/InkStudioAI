"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { LibraryGrid, type GenerationSummary } from "./LibraryGrid";
import { createBrowserApiClient } from "../../lib/apiClient";
import { supabase } from "../../lib/supabase";

export function LibraryPage() {
  const searchParams = useSearchParams();
  const page = Number(searchParams?.get("page") ?? "1") || 1;
  const tag = searchParams?.get("tag") ?? undefined;
  const [designs, setDesigns] = useState<GenerationSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const client = createBrowserApiClient(async () => {
          const { data } = await supabase.auth.getSession();
          return data.session?.access_token ?? null;
        });
        const result = await client.library.list({
          page,
          tag,
        });
        if (!cancelled) {
          setDesigns(result.designs);
          setTotal(result.total);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load library");
          setDesigns([]);
          setTotal(0);
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [page, tag]);

  return (
    <main style={{ maxWidth: "960px", margin: "0 auto", padding: "2rem" }}>
      <h1>My designs</h1>
      {error && <p role="alert">{error}</p>}
      <LibraryGrid
        designs={designs}
        total={total}
        page={page}
        activeTags={tag ? [tag] : []}
      />
    </main>
  );
}
