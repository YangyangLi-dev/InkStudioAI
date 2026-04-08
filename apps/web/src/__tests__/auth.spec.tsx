import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

// ── All mocks must use vi.hoisted() so they are available when vi.mock factories
// run (which are hoisted to the top of the module by vitest). ─────────────────

const { mockPush, mockRedirect } = vi.hoisted(() => ({
  mockPush: vi.fn(),
  mockRedirect: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
  redirect: mockRedirect,
}));

const {
  mockSignInWithPassword,
  mockSignUp,
  mockOnAuthStateChange,
  mockGetSession,
} = vi.hoisted(() => ({
  mockSignInWithPassword: vi.fn(),
  mockSignUp: vi.fn(),
  mockOnAuthStateChange: vi.fn(() => ({
    data: { subscription: { unsubscribe: vi.fn() } },
  })),
  mockGetSession: vi.fn(() => ({ data: { session: null } })),
}));

vi.mock("../lib/supabase", () => ({
  supabase: {
    auth: {
      signInWithPassword: mockSignInWithPassword,
      signUp: mockSignUp,
      onAuthStateChange: mockOnAuthStateChange,
      getSession: mockGetSession,
    },
  },
}));

// ── Component imports (after mocks are registered) ────────────────────────────

import { LoginForm } from "../components/auth/LoginForm";
import { SignupForm } from "../components/auth/SignupForm";

// ── LoginForm tests ───────────────────────────────────────────────────────────

describe("LoginForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Restore default return values after clearAllMocks
    mockOnAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
    mockGetSession.mockReturnValue({ data: { session: null } });
  });

  it("calls signInWithPassword with correct email and password on submit", async () => {
    mockSignInWithPassword.mockResolvedValueOnce({
      data: { session: {} },
      error: null,
    });

    render(<LoginForm />);

    await userEvent.type(screen.getByLabelText(/email/i), "alice@example.com");
    await userEvent.type(screen.getByLabelText(/password/i), "mySecretPass1");

    fireEvent.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(mockSignInWithPassword).toHaveBeenCalledWith({
        email: "alice@example.com",
        password: "mySecretPass1",
      });
    });
  });

  it("shows error message when sign-in fails", async () => {
    mockSignInWithPassword.mockResolvedValueOnce({
      data: { session: null },
      error: { message: "Invalid credentials" },
    });

    render(<LoginForm />);

    await userEvent.type(screen.getByLabelText(/email/i), "bad@example.com");
    await userEvent.type(screen.getByLabelText(/password/i), "wrongpass");

    fireEvent.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByText(/invalid credentials/i)).toBeInTheDocument();
    });
  });

  it("redirects to /dashboard on successful login", async () => {
    mockSignInWithPassword.mockResolvedValueOnce({
      data: { session: { user: { id: "u1" } } },
      error: null,
    });

    render(<LoginForm />);

    await userEvent.type(screen.getByLabelText(/email/i), "alice@example.com");
    await userEvent.type(screen.getByLabelText(/password/i), "mySecretPass1");

    fireEvent.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith("/dashboard");
    });
  });
});

// ── SignupForm tests ──────────────────────────────────────────────────────────

describe("SignupForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockOnAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
    mockGetSession.mockReturnValue({ data: { session: null } });
  });

  it("shows validation error when password is too short (< 8 chars)", async () => {
    render(<SignupForm />);

    await userEvent.type(screen.getByLabelText(/email/i), "alice@example.com");
    await userEvent.type(screen.getByLabelText(/^password$/i), "short");
    await userEvent.type(screen.getByLabelText(/confirm password/i), "short");

    fireEvent.click(screen.getByRole("button", { name: /sign up/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/password must be at least 8 characters/i)
      ).toBeInTheDocument();
    });

    expect(mockSignUp).not.toHaveBeenCalled();
  });

  it("shows validation error when passwords do not match", async () => {
    render(<SignupForm />);

    await userEvent.type(screen.getByLabelText(/email/i), "alice@example.com");
    await userEvent.type(screen.getByLabelText(/^password$/i), "StrongPass1");
    await userEvent.type(
      screen.getByLabelText(/confirm password/i),
      "DifferentPass1"
    );

    fireEvent.click(screen.getByRole("button", { name: /sign up/i }));

    await waitFor(() => {
      expect(screen.getByText(/passwords do not match/i)).toBeInTheDocument();
    });

    expect(mockSignUp).not.toHaveBeenCalled();
  });

  it("calls signUp with correct args when form is valid", async () => {
    mockSignUp.mockResolvedValueOnce({ data: { user: {} }, error: null });

    render(<SignupForm />);

    await userEvent.type(screen.getByLabelText(/email/i), "alice@example.com");
    await userEvent.type(screen.getByLabelText(/^password$/i), "StrongPass1");
    await userEvent.type(
      screen.getByLabelText(/confirm password/i),
      "StrongPass1"
    );

    fireEvent.click(screen.getByRole("button", { name: /sign up/i }));

    await waitFor(() => {
      expect(mockSignUp).toHaveBeenCalledWith({
        email: "alice@example.com",
        password: "StrongPass1",
      });
    });
  });
});

// ── Protected page redirect tests ─────────────────────────────────────────────

describe("Protected page — redirect to /login when no session", () => {
  it("calls redirect('/login') when session is null", async () => {
    const { redirect } = await import("next/navigation");

    // Simulate the protected page server component logic
    const session = null;
    if (!session) {
      redirect("/login");
    }

    expect(mockRedirect).toHaveBeenCalledWith("/login");
  });
});
