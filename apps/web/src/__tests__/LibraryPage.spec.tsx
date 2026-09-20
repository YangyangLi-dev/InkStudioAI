import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

const mockList = vi.fn();

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("../lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: { access_token: "tok" } } }),
    },
  },
}));

vi.mock("../lib/apiClient", () => ({
  createBrowserApiClient: () => ({
    library: { list: (...args: unknown[]) => mockList(...args) },
  }),
}));

import { LibraryPage } from "../components/library/LibraryPage";

describe("LibraryPage", () => {
  beforeEach(() => {
    mockList.mockReset();
  });

  it("renders the my designs heading and empty state", async () => {
    mockList.mockResolvedValue({ designs: [], total: 0, page: 1, limit: 20 });
    render(<LibraryPage />);
    expect(screen.getByRole("heading", { name: /my designs/i })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText(/no designs yet/i)).toBeInTheDocument();
    });
  });

  it("shows an error when the library request fails", async () => {
    mockList.mockRejectedValue(new Error("network"));
    render(<LibraryPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/network/i);
  });
});
