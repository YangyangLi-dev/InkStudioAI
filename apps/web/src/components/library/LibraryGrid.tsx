"use client";

import { useRouter, useSearchParams } from "next/navigation";

// ── Types ─────────────────────────────────────────────────────────────────

export interface GenerationSummary {
  id: string;
  name: string | null;
  tags: string[];
  status: string;
  resultUrl: string | null;
  createdAt: string;
}

interface LibraryGridProps {
  designs: GenerationSummary[];
  total: number;
  page: number;
  activeTags: string[];
}

// ── Helpers ────────────────────────────────────────────────────────────────

/**
 * Collect all unique tags across all designs.
 */
function collectUniqueTags(designs: GenerationSummary[]): string[] {
  const seen = new Set<string>();
  for (const design of designs) {
    for (const tag of design.tags) {
      seen.add(tag);
    }
  }
  return Array.from(seen).sort();
}

const DEFAULT_LIMIT = 20;

// ── Component ─────────────────────────────────────────────────────────────

export function LibraryGrid({
  designs,
  total,
  page,
  activeTags,
}: LibraryGridProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const totalPages = Math.ceil(total / DEFAULT_LIMIT);
  const hasPrev = page > 1;
  const hasNext = page < totalPages;

  function buildUrl(updates: Record<string, string | null>): string {
    const params = new URLSearchParams(searchParams?.toString() ?? "");
    for (const [key, value] of Object.entries(updates)) {
      if (value === null) {
        params.delete(key);
      } else {
        params.set(key, value);
      }
    }
    return `?${params.toString()}`;
  }

  function handleTagClick(tag: string): void {
    const isActive = activeTags.includes(tag);
    if (isActive) {
      router.push(buildUrl({ tag: null, page: "1" }));
    } else {
      router.push(buildUrl({ tag, page: "1" }));
    }
  }

  function handlePrevPage(): void {
    router.push(buildUrl({ page: String(page - 1) }));
  }

  function handleNextPage(): void {
    router.push(buildUrl({ page: String(page + 1) }));
  }

  const allTags = collectUniqueTags(designs);

  if (designs.length === 0) {
    return (
      <div className="library-empty">
        <p>No designs yet</p>
      </div>
    );
  }

  return (
    <div className="library-grid-container">
      {/* Tag filter chips */}
      {allTags.length > 0 && (
        <div className="library-tag-filters" role="group" aria-label="Filter by tag">
          {allTags.map((tag) => {
            const isActive = activeTags.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                aria-pressed={isActive}
                onClick={() => handleTagClick(tag)}
                className={`tag-chip ${isActive ? "tag-chip--active" : ""}`}
              >
                {tag}
              </button>
            );
          })}
        </div>
      )}

      {/* Design cards grid */}
      <div className="library-grid" role="list">
        {designs.map((design) => (
          <div key={design.id} className="design-card" role="listitem">
            {/* Thumbnail */}
            <div className="design-card__thumbnail">
              {design.resultUrl ? (
                <img
                  src={design.resultUrl}
                  alt={design.name ?? "Untitled"}
                  className="design-card__image"
                />
              ) : (
                <div className="design-card__placeholder" aria-label="No preview available">
                  <span>{design.status}</span>
                </div>
              )}
            </div>

            {/* Card body */}
            <div className="design-card__body">
              <h3 className="design-card__name">{design.name ?? "Untitled"}</h3>
              <a href={`/upgrade`} className="design-card__stencil">
                Stencil
              </a>
              {design.tags.length > 0 && (
                <div className="design-card__tags">
                  {design.tags.map((tag) => (
                    <span key={tag} className="design-card__tag">
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="library-pagination" role="navigation" aria-label="Pagination">
          <button
            type="button"
            aria-label="Previous page"
            disabled={!hasPrev}
            onClick={handlePrevPage}
            className="pagination-btn pagination-btn--prev"
          >
            Previous
          </button>
          <span className="pagination-info" aria-current="page">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            aria-label="Next page"
            disabled={!hasNext}
            onClick={handleNextPage}
            className="pagination-btn pagination-btn--next"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
