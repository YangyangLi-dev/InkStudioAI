import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

// ── Hoisted mocks ──────────────────────────────────────────────────────────

const { mockPush, mockGet } = vi.hoisted(() => ({
  mockPush: vi.fn(),
  mockGet: vi.fn().mockReturnValue(null),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
  useSearchParams: () => ({
    get: mockGet,
    toString: vi.fn().mockReturnValue(""),
  }),
}));

// ── Component import ───────────────────────────────────────────────────────

import { LibraryGrid } from "../components/library/LibraryGrid";
import type { GenerationSummary } from "../components/library/LibraryGrid";

// ── Fixtures ───────────────────────────────────────────────────────────────

const MOCK_DESIGNS: GenerationSummary[] = [
  {
    id: "gen_001",
    name: "Rose Tattoo",
    tags: ["sleeve", "floral"],
    status: "complete",
    resultUrl: "https://r2.example.com/gen_001.jpg?signed=1",
    createdAt: "2024-01-01T00:00:00Z",
  },
  {
    id: "gen_002",
    name: "Dragon Design",
    tags: ["back", "dragon"],
    status: "complete",
    resultUrl: "https://r2.example.com/gen_002.jpg?signed=1",
    createdAt: "2024-01-02T00:00:00Z",
  },
  {
    id: "gen_003",
    name: null,
    tags: ["sleeve"],
    status: "queued",
    resultUrl: null,
    createdAt: "2024-01-03T00:00:00Z",
  },
];

// ── Tests ─────────────────────────────────────────────────────────────────

describe("LibraryGrid", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGet.mockReturnValue(null);
  });

  it("renders a grid of design cards", () => {
    render(
      <LibraryGrid
        designs={MOCK_DESIGNS}
        total={3}
        page={1}
        activeTags={[]}
      />
    );

    // Should show card names
    expect(screen.getByText("Rose Tattoo")).toBeInTheDocument();
    expect(screen.getByText("Dragon Design")).toBeInTheDocument();
    // Design without name should show fallback
    expect(screen.getByText("Untitled")).toBeInTheDocument();
  });

  it("shows empty state when designs array is empty", () => {
    render(
      <LibraryGrid
        designs={[]}
        total={0}
        page={1}
        activeTags={[]}
      />
    );

    expect(screen.getByText(/no designs yet/i)).toBeInTheDocument();
  });

  it("renders tag filter chips", () => {
    render(
      <LibraryGrid
        designs={MOCK_DESIGNS}
        total={3}
        page={1}
        activeTags={[]}
      />
    );

    // Tags from all designs should appear as chips
    expect(screen.getAllByText("sleeve").length).toBeGreaterThan(0);
    expect(screen.getAllByText("floral").length).toBeGreaterThan(0);
  });

  it("clicking a tag chip updates URL with ?tag=X", () => {
    render(
      <LibraryGrid
        designs={MOCK_DESIGNS}
        total={3}
        page={1}
        activeTags={[]}
      />
    );

    // Click the first 'sleeve' tag chip (the filter chip area, not design card tags)
    const sleeveChips = screen.getAllByRole("button", { name: /sleeve/i });
    fireEvent.click(sleeveChips[0]!);

    expect(mockPush).toHaveBeenCalledWith(expect.stringContaining("tag=sleeve"));
  });

  it("shows active tag chips as highlighted when activeTags contains a tag", () => {
    render(
      <LibraryGrid
        designs={MOCK_DESIGNS}
        total={3}
        page={1}
        activeTags={["sleeve"]}
      />
    );

    // The active tag chip should have aria-pressed=true
    const activeChips = screen.getAllByRole("button", { name: /sleeve/i });
    const pressedChip = activeChips.find(
      (el) => el.getAttribute("aria-pressed") === "true"
    );
    expect(pressedChip).toBeDefined();
  });

  it("shows pagination controls when total > limit", () => {
    render(
      <LibraryGrid
        designs={MOCK_DESIGNS}
        total={50}
        page={2}
        activeTags={[]}
      />
    );

    expect(screen.getByRole("button", { name: /previous/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /next/i })).toBeInTheDocument();
  });

  it("previous button is disabled on page 1", () => {
    render(
      <LibraryGrid
        designs={MOCK_DESIGNS}
        total={50}
        page={1}
        activeTags={[]}
      />
    );

    const prevBtn = screen.getByRole("button", { name: /previous/i });
    expect(prevBtn).toBeDisabled();
  });

  it("next button navigates to next page", () => {
    render(
      <LibraryGrid
        designs={MOCK_DESIGNS}
        total={50}
        page={1}
        activeTags={[]}
      />
    );

    const nextBtn = screen.getByRole("button", { name: /next/i });
    fireEvent.click(nextBtn);

    expect(mockPush).toHaveBeenCalledWith(expect.stringContaining("page=2"));
  });
});
