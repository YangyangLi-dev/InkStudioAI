-- Migration: 004_phase3_rls
-- Row-Level Security policies for Phase 3 tables.
-- Depends on: 002_rls_policies.sql, 003_phase3_schema.sql

-- ── studios ────────────────────────────────────────────────────────────────────

ALTER TABLE public.studios ENABLE ROW LEVEL SECURITY;

-- Users can see studios they own or are members of
CREATE POLICY studios_select ON public.studios
  FOR SELECT USING (
    owner_user_id = auth.uid()
    OR id IN (
      SELECT studio_id FROM public.studio_members WHERE user_id = auth.uid()
    )
  );

-- Only authenticated users can create studios
CREATE POLICY studios_insert ON public.studios
  FOR INSERT WITH CHECK (owner_user_id = auth.uid());

-- Only owner can update studio details
CREATE POLICY studios_update ON public.studios
  FOR UPDATE USING (owner_user_id = auth.uid());

-- Only owner can delete a studio
CREATE POLICY studios_delete ON public.studios
  FOR DELETE USING (owner_user_id = auth.uid());

-- ── studio_members ─────────────────────────────────────────────────────────────

ALTER TABLE public.studio_members ENABLE ROW LEVEL SECURITY;

-- Members can see other members of studios they belong to or own
CREATE POLICY studio_members_select ON public.studio_members
  FOR SELECT USING (
    user_id = auth.uid()
    OR studio_id IN (
      SELECT id FROM public.studios WHERE owner_user_id = auth.uid()
    )
  );

-- Only studio owners can add members
CREATE POLICY studio_members_insert ON public.studio_members
  FOR INSERT WITH CHECK (
    studio_id IN (
      SELECT id FROM public.studios WHERE owner_user_id = auth.uid()
    )
  );

-- Only studio owners can remove members
CREATE POLICY studio_members_delete ON public.studio_members
  FOR DELETE USING (
    studio_id IN (
      SELECT id FROM public.studios WHERE owner_user_id = auth.uid()
    )
  );

-- ── nerf_jobs ──────────────────────────────────────────────────────────────────

ALTER TABLE public.nerf_jobs ENABLE ROW LEVEL SECURITY;

-- Users can only see their own NeRF jobs
CREATE POLICY nerf_jobs_select ON public.nerf_jobs
  FOR SELECT USING (user_id = auth.uid());

-- Users can only create jobs for themselves
CREATE POLICY nerf_jobs_insert ON public.nerf_jobs
  FOR INSERT WITH CHECK (user_id = auth.uid());

-- Service role handles updates (worker consumer); users cannot update directly
-- (No UPDATE policy — worker uses service role which bypasses RLS)
