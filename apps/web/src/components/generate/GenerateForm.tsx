"use client";

import { useState, type FormEvent } from "react";
import type { ApiClient } from "../../lib/apiClient";
import { createBrowserApiClient } from "../../lib/apiClient";
import { supabase } from "../../lib/supabase";

const STYLES = [
  "traditional",
  "neo-traditional",
  "realism",
  "watercolor",
  "blackwork",
  "geometric",
  "japanese",
  "tribal",
  "new-school",
  "fine-line",
] as const;

interface GenerateFormProps {
  api?: ApiClient;
}

export function GenerateForm({ api }: GenerateFormProps) {
  const [photo, setPhoto] = useState<File | null>(null);
  const [prompt, setPrompt] = useState("");
  const [style, setStyle] = useState<(typeof STYLES)[number]>("traditional");
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const canSubmit = photo !== null && prompt.trim().length >= 10 && !submitting;

  async function resolveClient(): Promise<ApiClient> {
    if (api) return api;
    return createBrowserApiClient(async () => {
      const { data } = await supabase.auth.getSession();
      return data.session?.access_token ?? null;
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!photo || !canSubmit) return;

    setSubmitting(true);
    setError(null);
    setResultUrl(null);
    setStatus("uploading");

    try {
      const client = await resolveClient();
      const { uploadUrl, key } = await client.photos.uploadUrl({
        contentType: photo.type || "image/jpeg",
        fileSizeBytes: photo.size,
      });

      const put = await fetch(uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": photo.type || "image/jpeg" },
        body: photo,
      });
      if (!put.ok) {
        throw new Error("Photo upload failed");
      }

      const { photoId } = await client.photos.confirm({ key, consent: true });
      setStatus("queued");

      const queued = await client.generations.create({
        photoId,
        prompt: prompt.trim(),
        style,
      });
      setStatus(queued.status || "generating");

      const generationId = queued.generationId;
      for (let i = 0; i < 30; i += 1) {
        const current = await client.generations.get(generationId);
        setStatus(current.status);
        if (current.status === "complete") {
          setResultUrl(current.resultUrl);
          break;
        }
        if (current.status === "failed" || current.status === "blocked") {
          throw new Error(`Generation ${current.status}`);
        }
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Generation failed");
      setStatus(null);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} style={{ maxWidth: "640px" }}>
      <h1>Create your tattoo</h1>
      <p>
        Upload a photo of the body part and describe the design. We composite the
        result onto your photo. Uploading a body photo is consent to store it for
        this visualization.
      </p>

      <div>
        <label htmlFor="body-photo">Body photo</label>
        <input
          id="body-photo"
          type="file"
          accept="image/jpeg,image/png,image/heic"
          onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
        />
      </div>

      <div>
        <label htmlFor="tattoo-prompt">Describe your tattoo</label>
        <textarea
          id="tattoo-prompt"
          rows={4}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          minLength={10}
          maxLength={500}
        />
      </div>

      <div>
        <label htmlFor="tattoo-style">Style</label>
        <select
          id="tattoo-style"
          value={style}
          onChange={(e) => setStyle(e.target.value as (typeof STYLES)[number])}
        >
          {STYLES.map((id) => (
            <option key={id} value={id}>
              {id}
            </option>
          ))}
        </select>
      </div>

      <button type="submit" disabled={!canSubmit}>
        Generate tattoo
      </button>

      {status && (
        <p role="status">
          {status}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {resultUrl && (
        <p>
          <img src={resultUrl} alt="Generated tattoo mockup" />
        </p>
      )}
    </form>
  );
}
