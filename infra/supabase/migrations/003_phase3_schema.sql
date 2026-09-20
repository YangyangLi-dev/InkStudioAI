-- Migration: 003_phase3_schema
-- Creates Phase 3 tables: studios, studio_members, nerf_jobs.
-- Depends on: 001_initial_schema.sql

-- studios
CREATE TABLE IF NOT EXISTS public.studios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  owner_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- studio_members
CREATE TABLE IF NOT EXISTS public.studio_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  studio_id UUID NOT NULL REFERENCES public.studios(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'artist' CHECK (role IN ('owner', 'artist')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (studio_id, user_id)
);

-- nerf_jobs
CREATE TABLE IF NOT EXISTS public.nerf_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  photo_keys TEXT[] NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'completed', 'failed')),
  luma_job_id TEXT,
  result_mesh_key TEXT,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for common query patterns
CREATE INDEX IF NOT EXISTS studios_owner_idx ON public.studios (owner_user_id);
CREATE INDEX IF NOT EXISTS studio_members_studio_idx ON public.studio_members (studio_id);
CREATE INDEX IF NOT EXISTS studio_members_user_idx ON public.studio_members (user_id);
CREATE INDEX IF NOT EXISTS nerf_jobs_user_idx ON public.nerf_jobs (user_id);
CREATE INDEX IF NOT EXISTS nerf_jobs_status_idx ON public.nerf_jobs (status);
