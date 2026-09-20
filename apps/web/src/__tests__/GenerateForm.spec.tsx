import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ApiClient } from "../lib/apiClient";

vi.mock("../lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
    },
  },
}));

import { GenerateForm } from "../components/generate/GenerateForm";

describe("GenerateForm", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows the create heading and keeps generate disabled without a photo", async () => {
    render(<GenerateForm />);

    expect(
      screen.getByRole("heading", { name: /create your tattoo/i })
    ).toBeInTheDocument();

    const submit = screen.getByRole("button", { name: /generate tattoo/i });
    expect(submit).toBeDisabled();

    await userEvent.type(
      screen.getByLabelText(/describe your tattoo/i),
      "A wolf howling at the moon"
    );
    expect(submit).toBeDisabled();
  });

  it("uploads a photo, confirms consent, and starts a generation", async () => {
    const api = {
      photos: {
        uploadUrl: vi.fn().mockResolvedValue({
          uploadUrl: "https://r2.example.com/put",
          key: "photos/u/arm.jpg",
        }),
        confirm: vi.fn().mockResolvedValue({ photoId: "photo-1" }),
      },
      generations: {
        create: vi.fn().mockResolvedValue({
          generationId: "gen-1",
          status: "queued",
        }),
        get: vi.fn().mockResolvedValue({
          id: "gen-1",
          status: "complete",
          resultUrl: "https://cdn.example.com/mockup.jpg",
          createdAt: "2024-01-01T00:00:00Z",
        }),
      },
    } as unknown as ApiClient;

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true })
    );

    render(<GenerateForm api={api} />);

    const file = new File(["arm"], "arm.jpg", { type: "image/jpeg" });
    await userEvent.upload(screen.getByLabelText(/body photo/i), file);
    await userEvent.type(
      screen.getByLabelText(/describe your tattoo/i),
      "A wolf howling at the moon"
    );
    await userEvent.click(screen.getByRole("button", { name: /generate tattoo/i }));

    await waitFor(() => {
      expect(api.photos.uploadUrl).toHaveBeenCalled();
      expect(api.photos.confirm).toHaveBeenCalledWith({
        key: "photos/u/arm.jpg",
        consent: true,
      });
      expect(api.generations.create).toHaveBeenCalled();
    });
    expect(await screen.findByRole("img", { name: /generated tattoo mockup/i })).toBeInTheDocument();
  });

  it("shows an error when the R2 PUT fails", async () => {
    const api = {
      photos: {
        uploadUrl: vi.fn().mockResolvedValue({
          uploadUrl: "https://r2.example.com/put",
          key: "photos/u/arm.jpg",
        }),
        confirm: vi.fn(),
      },
      generations: { create: vi.fn(), get: vi.fn() },
    } as unknown as ApiClient;

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));

    render(<GenerateForm api={api} />);
    const file = new File(["arm"], "arm.jpg", { type: "image/jpeg" });
    await userEvent.upload(screen.getByLabelText(/body photo/i), file);
    await userEvent.type(
      screen.getByLabelText(/describe your tattoo/i),
      "A wolf howling at the moon"
    );
    await userEvent.click(screen.getByRole("button", { name: /generate tattoo/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/photo upload failed/i);
  });

  it("shows an error when generation is blocked", async () => {
    const api = {
      photos: {
        uploadUrl: vi.fn().mockResolvedValue({
          uploadUrl: "https://r2.example.com/put",
          key: "photos/u/arm.jpg",
        }),
        confirm: vi.fn().mockResolvedValue({ photoId: "photo-1" }),
      },
      generations: {
        create: vi.fn().mockResolvedValue({
          generationId: "gen-1",
          status: "queued",
        }),
        get: vi.fn().mockResolvedValue({
          id: "gen-1",
          status: "blocked",
          resultUrl: null,
          createdAt: "2024-01-01T00:00:00Z",
        }),
      },
    } as unknown as ApiClient;

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true }));

    render(<GenerateForm api={api} />);
    const file = new File(["arm"], "arm.jpg", { type: "image/jpeg" });
    await userEvent.upload(screen.getByLabelText(/body photo/i), file);
    await userEvent.type(
      screen.getByLabelText(/describe your tattoo/i),
      "A wolf howling at the moon"
    );
    await userEvent.click(screen.getByRole("button", { name: /generate tattoo/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/blocked/i);
  });
});
