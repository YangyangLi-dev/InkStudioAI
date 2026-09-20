"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../../../lib/supabase";

/**
 * Settings page — Privacy & Account controls.
 *
 * CCPA/PIPEDA compliance features:
 * - "Delete my account" — calls DELETE /v1/me, redirects to /
 * - "Export my data"    — calls GET /v1/me/export, downloads JSON
 */
export default function SettingsPage() {
  const router = useRouter();
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [exportLoading, setExportLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function authHeaders(): Promise<HeadersInit> {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    return token ? { Authorization: `Bearer ${token}` } : {};
  }

  async function handleExport() {
    setExportLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/me/export", {
        method: "GET",
        headers: await authHeaders(),
      });
      if (!res.ok) {
        throw new Error(`Export failed: ${res.statusText}`);
      }
      const data = await res.json();
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `inkstudio-data-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed");
    } finally {
      setExportLoading(false);
    }
  }

  async function handleDelete() {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setDeleteLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/me", {
        method: "DELETE",
        headers: await authHeaders(),
      });
      if (!res.ok) {
        throw new Error(`Delete failed: ${res.statusText}`);
      }
      router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
      setDeleteLoading(false);
      setConfirmDelete(false);
    }
  }

  return (
    <main style={{ maxWidth: "640px", margin: "0 auto", padding: "2rem" }}>
      <h1>Privacy &amp; Account Settings</h1>

      <section style={{ marginTop: "2rem" }}>
        <h2>Your Data Rights</h2>
        <p>
          Under CCPA (California) and PIPEDA (Canada), you have the right to
          access and delete your personal data. Use the controls below to
          exercise these rights.
        </p>
      </section>

      <section style={{ marginTop: "2rem" }}>
        <h2>Export My Data</h2>
        <p>
          Download a copy of all data InkStudio AI holds about you, including
          your photos, generations, consent records, and account details.
        </p>
        <button
          onClick={handleExport}
          disabled={exportLoading}
          style={{ marginTop: "0.5rem" }}
        >
          {exportLoading ? "Preparing export..." : "Export my data"}
        </button>
      </section>

      <section style={{ marginTop: "2rem" }}>
        <h2>Delete My Account</h2>
        <p>
          Permanently delete your account and all associated data. This action
          cannot be undone. Your photos, generations, and billing history will
          be removed.
        </p>
        {confirmDelete && (
          <p style={{ color: "red", fontWeight: "bold" }}>
            Are you sure? Clicking again will permanently delete your account.
          </p>
        )}
        <button
          onClick={handleDelete}
          disabled={deleteLoading}
          style={{
            marginTop: "0.5rem",
            backgroundColor: confirmDelete ? "#cc0000" : undefined,
            color: confirmDelete ? "white" : undefined,
          }}
        >
          {deleteLoading
            ? "Deleting account..."
            : confirmDelete
            ? "Yes, permanently delete my account"
            : "Delete my account"}
        </button>
        {!confirmDelete && (
          <button
            onClick={() => setConfirmDelete(false)}
            style={{ marginLeft: "1rem" }}
            disabled
          >
            Cancel
          </button>
        )}
        {confirmDelete && (
          <button
            onClick={() => setConfirmDelete(false)}
            style={{ marginLeft: "1rem" }}
          >
            Cancel
          </button>
        )}
      </section>

      {error && (
        <p style={{ color: "red", marginTop: "1rem" }}>Error: {error}</p>
      )}

      <section style={{ marginTop: "2rem" }}>
        <p>
          For questions about your privacy rights, contact us at{" "}
          <a href="mailto:privacy@inkstudio.ai">privacy@inkstudio.ai</a>. See
          our <a href="/privacy">Privacy Policy</a> for full details.
        </p>
      </section>
    </main>
  );
}
