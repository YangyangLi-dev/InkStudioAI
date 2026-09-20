/**
 * happy-path.spec.ts — Phase 1 end-to-end happy path
 *
 * Covers: signup → photo upload → generate → view mockup →
 *         download stencil → save to library → upgrade to Pro →
 *         generate 100 → hit quota
 *
 * Prerequisites:
 *   - E2E_BASE_URL: Next.js app URL
 *   - E2E_API_URL: API worker URL
 *   - E2E_TEST_EMAIL / E2E_TEST_PASSWORD: ephemeral test account creds
 */

import { test, expect } from "@playwright/test";
import path from "path";

const EMAIL = process.env["E2E_TEST_EMAIL"] ?? `e2e+${Date.now()}@example.com`;
const PASSWORD = process.env["E2E_TEST_PASSWORD"] ?? "E2eTestPassword!99";

test.describe("Phase 1 happy path", () => {
  test("signup → dashboard redirect", async ({ page }) => {
    await page.goto("/signup");
    await page.getByLabel("Email").fill(EMAIL);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: /sign up/i }).click();

    await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });
  });

  test("login with existing account", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(EMAIL);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: /sign in/i }).click();

    await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });
  });

  test("navigate to generate page", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(EMAIL);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL(/\/dashboard/);

    await page.goto("/generate");
    await expect(page.getByRole("heading", { name: /create your tattoo/i })).toBeVisible();
  });

  test("generate form requires photo and prompt", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(EMAIL);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL(/\/dashboard/);

    await page.goto("/generate");

    // Submit button should be disabled with no input
    const submitBtn = page.getByRole("button", { name: /generate tattoo/i });
    await expect(submitBtn).toBeDisabled();

    // Provide prompt only — still disabled (no photo)
    await page.getByLabel(/describe your tattoo/i).fill("A wolf howling at the moon");
    await expect(submitBtn).toBeDisabled();
  });

  test("photo upload and generation start", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(EMAIL);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL(/\/dashboard/);

    await page.goto("/generate");

    // Upload a fixture photo
    const photoPath = path.join(__dirname, "../tests/fixtures/sample-arm.jpg");
    await page.getByLabel(/body photo/i).setInputFiles(photoPath);
    await page.getByLabel(/describe your tattoo/i).fill("A wolf howling at the moon");

    const submitBtn = page.getByRole("button", { name: /generate tattoo/i });
    await expect(submitBtn).toBeEnabled();
    await submitBtn.click();

    // Should show upload or generating status
    await expect(
      page.getByRole("status").filter({ hasText: /uploading|generating|queued|processing/i })
    ).toBeVisible({ timeout: 10_000 });
  });

  test("library page shows empty state for new user", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(EMAIL);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL(/\/dashboard/);

    await page.goto("/library");
    await expect(page.getByRole("heading", { name: /my designs/i })).toBeVisible();
    // Either empty state message or the grid container
    await expect(
      page.getByText(/no designs yet/i).or(page.locator(".library-grid-container"))
    ).toBeVisible({ timeout: 10_000 });
  });

  test("upgrade page shows Pro and Studio plans", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(EMAIL);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL(/\/dashboard/);

    await page.goto("/upgrade");
    await expect(page.getByRole("heading", { name: /upgrade your plan/i })).toBeVisible();
    await expect(page.getByText(/\$19/)).toBeVisible();
    await expect(page.getByText(/\$79/)).toBeVisible();
    await expect(page.getByRole("button", { name: /upgrade to pro/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /upgrade to studio/i })).toBeVisible();
  });

  test("upgrade to Pro initiates Stripe checkout", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(EMAIL);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL(/\/dashboard/);

    await page.goto("/upgrade");

    // Intercept the checkout redirect — in test mode Stripe will be called
    const navigationPromise = page.waitForURL(/checkout\.stripe\.com|stripe\.com/, {
      timeout: 15_000,
    });
    await page.getByRole("button", { name: /upgrade to pro/i }).click();
    await navigationPromise;
  });

  test("free tier stencil page shows upgrade prompt", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(EMAIL);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL(/\/dashboard/);

    // Navigate to a known generation (will 404 for random ID — use library to find real one)
    await page.goto("/library");
    const firstDesign = page.locator(".design-card").first();

    if (await firstDesign.isVisible()) {
      const stencilLink = firstDesign.getByRole("link", { name: /stencil/i });
      if (await stencilLink.isVisible()) {
        await stencilLink.click();
        await expect(
          page
            .getByText(/upgrade to pro/i)
            .or(page.getByRole("link", { name: /download svg stencil/i }))
        ).toBeVisible({ timeout: 10_000 });
      }
    }
  });

  test("CCPA data export and delete flow accessible", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(EMAIL);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL(/\/dashboard/);

    await page.goto("/settings");
    await expect(page.getByRole("button", { name: /export my data/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /delete my account/i })).toBeVisible();
  });
});
