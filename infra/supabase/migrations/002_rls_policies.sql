-- Migration: 002_rls_policies
-- Enables Row Level Security and creates access policies for all tables.
-- Service role always bypasses RLS — no explicit service-role policies needed.

-- ---------------------------------------------------------------------------
-- Enable RLS on all tables
-- ---------------------------------------------------------------------------

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.generations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consent_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stripe_events ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- users: owner can read and update their own row
-- ---------------------------------------------------------------------------

CREATE POLICY "users_select_own"
  ON public.users
  FOR SELECT
  USING (auth.uid() = id);

CREATE POLICY "users_update_own"
  ON public.users
  FOR UPDATE
  USING (auth.uid() = id);

-- ---------------------------------------------------------------------------
-- photos: owner full CRUD (no UPDATE — photos are immutable once uploaded)
-- ---------------------------------------------------------------------------

CREATE POLICY "photos_select_own"
  ON public.photos
  FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "photos_insert_own"
  ON public.photos
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "photos_delete_own"
  ON public.photos
  FOR DELETE
  USING (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- generations: owner can read (non-deleted), insert, and soft-delete via update
-- ---------------------------------------------------------------------------

CREATE POLICY "generations_select_own"
  ON public.generations
  FOR SELECT
  USING (auth.uid() = user_id AND deleted_at IS NULL);

CREATE POLICY "generations_insert_own"
  ON public.generations
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "generations_update_own"
  ON public.generations
  FOR UPDATE
  USING (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- subscriptions: owner read-only (INSERT/UPDATE/DELETE via service role only)
-- ---------------------------------------------------------------------------

CREATE POLICY "subscriptions_select_own"
  ON public.subscriptions
  FOR SELECT
  USING (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- entitlements: owner read-only (mutations via service role only)
-- ---------------------------------------------------------------------------

CREATE POLICY "entitlements_select_own"
  ON public.entitlements
  FOR SELECT
  USING (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- usage_events: owner read-only (INSERT via service role only)
-- ---------------------------------------------------------------------------

CREATE POLICY "usage_events_select_own"
  ON public.usage_events
  FOR SELECT
  USING (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- consent_log: owner read-only (INSERT via service role at consent-capture time)
-- ---------------------------------------------------------------------------

CREATE POLICY "consent_log_select_own"
  ON public.consent_log
  FOR SELECT
  USING (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- stripe_events: no policies — accessible only via service role (RLS bypass)
-- Regular authenticated users have zero access to this table.
-- ---------------------------------------------------------------------------
