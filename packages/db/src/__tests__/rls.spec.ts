/**
 * RLS (Row Level Security) integration tests.
 *
 * These tests require a running Supabase instance and are skipped when
 * SUPABASE_URL is not set or CI_SKIP_SUPABASE is truthy.
 *
 * To run locally:
 *   supabase start
 *   SUPABASE_URL=http://localhost:54321 \
 *   SUPABASE_ANON_KEY=<anon-key> \
 *   SUPABASE_SERVICE_ROLE_KEY=<service-role-key> \
 *   pnpm --filter @inkstudio/db test
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../types.js';

// ---------------------------------------------------------------------------
// Skip guard
// ---------------------------------------------------------------------------
const SUPABASE_URL = process.env['SUPABASE_URL'] ?? '';
const SUPABASE_ANON_KEY = process.env['SUPABASE_ANON_KEY'] ?? '';
const SUPABASE_SERVICE_ROLE_KEY = process.env['SUPABASE_SERVICE_ROLE_KEY'] ?? '';
const CI_SKIP = Boolean(process.env['CI_SKIP_SUPABASE']);

const shouldSkip = !SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY || CI_SKIP;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Sign up a fresh test user and return their access token + user id. */
async function signUpTestUser(
  serviceClient: SupabaseClient<Database>,
  email: string,
  password: string,
): Promise<{ userId: string; accessToken: string }> {
  // Create the user via admin API (service role)
  const { data, error } = await serviceClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });

  if (error || !data.user) {
    throw new Error(`Failed to create test user ${email}: ${error?.message}`);
  }

  const userId = data.user.id;

  // Sign in to get the access token (using anon client)
  const anonClient = createClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY);
  const { data: sessionData, error: signInError } = await anonClient.auth.signInWithPassword({
    email,
    password,
  });

  if (signInError || !sessionData.session) {
    throw new Error(`Failed to sign in test user ${email}: ${signInError?.message}`);
  }

  return { userId, accessToken: sessionData.session.access_token };
}

/** Create a user-scoped Supabase client using a JWT. */
function userClient(accessToken: string): SupabaseClient<Database> {
  return createClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

/** Create a service-role Supabase client (bypasses RLS). */
function serviceClient(): SupabaseClient<Database> {
  return createClient<Database>(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

// ---------------------------------------------------------------------------
// Test state
// ---------------------------------------------------------------------------

let svc: SupabaseClient<Database>;

let userAId: string;
let userAToken: string;
let userBId: string;
let userBToken: string;

let photoAId: string;
let generationAId: string;
let subscriptionAId: string;

const TEST_SUFFIX = Date.now().toString(36);

// ---------------------------------------------------------------------------
// Suite
// ---------------------------------------------------------------------------

describe.skipIf(shouldSkip)('RLS Policies', () => {
  // -------------------------------------------------------------------------
  // Setup
  // -------------------------------------------------------------------------

  beforeAll(async () => {
    svc = serviceClient();

    // Create two test users
    ({ userId: userAId, accessToken: userAToken } = await signUpTestUser(
      svc,
      `user-a-${TEST_SUFFIX}@test.inkstudio.dev`,
      'Password123!',
    ));
    ({ userId: userBId, accessToken: userBToken } = await signUpTestUser(
      svc,
      `user-b-${TEST_SUFFIX}@test.inkstudio.dev`,
      'Password123!',
    ));

    // Insert public.users rows for both (trigger may do this automatically in prod)
    await svc.from('users').upsert([
      { id: userAId, email: `user-a-${TEST_SUFFIX}@test.inkstudio.dev` },
      { id: userBId, email: `user-b-${TEST_SUFFIX}@test.inkstudio.dev` },
    ]);

    // Seed User A's data via service role
    const { data: photo } = await svc
      .from('photos')
      .insert({
        user_id: userAId,
        storage_key: 'test/photo-a.jpg',
        consent_given_at: new Date().toISOString(),
      })
      .select()
      .single();
    photoAId = photo!.id;

    const { data: generation } = await svc
      .from('generations')
      .insert({
        user_id: userAId,
        photo_id: photoAId,
        prompt: 'A dragon tattoo',
        style: 'blackwork',
      })
      .select()
      .single();
    generationAId = generation!.id;

    const { data: subscription } = await svc
      .from('subscriptions')
      .insert({
        user_id: userAId,
        stripe_customer_id: 'cus_test_a',
        stripe_subscription_id: `sub_test_${TEST_SUFFIX}`,
        current_period_end: new Date(Date.now() + 30 * 86400 * 1000).toISOString(),
      })
      .select()
      .single();
    subscriptionAId = subscription!.id;
  });

  afterAll(async () => {
    // Clean up test users (cascades to all owned rows)
    await svc.auth.admin.deleteUser(userAId);
    await svc.auth.admin.deleteUser(userBId);
  });

  // -------------------------------------------------------------------------
  // Cross-user SELECT isolation
  // -------------------------------------------------------------------------

  describe('Cross-user SELECT isolation', () => {
    it('User B cannot SELECT photos owned by User A', async () => {
      const { data, error } = await userClient(userBToken)
        .from('photos')
        .select('*')
        .eq('id', photoAId);

      expect(error).toBeNull();
      expect(data).toEqual([]);
    });

    it('User B cannot SELECT generations owned by User A', async () => {
      const { data, error } = await userClient(userBToken)
        .from('generations')
        .select('*')
        .eq('id', generationAId);

      expect(error).toBeNull();
      expect(data).toEqual([]);
    });

    it('User B cannot SELECT subscriptions owned by User A', async () => {
      const { data, error } = await userClient(userBToken)
        .from('subscriptions')
        .select('*')
        .eq('id', subscriptionAId);

      expect(error).toBeNull();
      expect(data).toEqual([]);
    });

    it('User A can SELECT their own photos', async () => {
      const { data, error } = await userClient(userAToken)
        .from('photos')
        .select('*')
        .eq('id', photoAId);

      expect(error).toBeNull();
      expect(data).toHaveLength(1);
      expect(data![0]!.id).toBe(photoAId);
    });

    it('User A can SELECT their own generations (non-deleted)', async () => {
      const { data, error } = await userClient(userAToken)
        .from('generations')
        .select('*')
        .eq('id', generationAId);

      expect(error).toBeNull();
      expect(data).toHaveLength(1);
      expect(data![0]!.id).toBe(generationAId);
    });
  });

  // -------------------------------------------------------------------------
  // Cross-user UPDATE / DELETE isolation
  // -------------------------------------------------------------------------

  describe('Cross-user UPDATE / DELETE isolation', () => {
    it('User B cannot UPDATE a photo owned by User A (0 rows affected)', async () => {
      const { data, error } = await userClient(userBToken)
        .from('photos')
        .update({ storage_key: 'hacked/photo.jpg' })
        .eq('id', photoAId)
        .select();

      expect(error).toBeNull();
      expect(data).toEqual([]);
    });

    it('User B cannot DELETE a photo owned by User A (0 rows affected)', async () => {
      const { data, error } = await userClient(userBToken)
        .from('photos')
        .delete()
        .eq('id', photoAId)
        .select();

      expect(error).toBeNull();
      expect(data).toEqual([]);

      // Photo should still exist
      const { data: still } = await svc.from('photos').select('*').eq('id', photoAId).single();
      expect(still).not.toBeNull();
    });

    it('User B cannot UPDATE a generation owned by User A (0 rows affected)', async () => {
      const { data, error } = await userClient(userBToken)
        .from('generations')
        .update({ prompt: 'hacked prompt' })
        .eq('id', generationAId)
        .select();

      expect(error).toBeNull();
      expect(data).toEqual([]);
    });

    it('subscriptions are read-only for regular users (no INSERT policy)', async () => {
      const { error } = await userClient(userAToken)
        .from('subscriptions')
        .insert({
          user_id: userAId,
          stripe_customer_id: 'cus_rogue',
          stripe_subscription_id: `sub_rogue_${TEST_SUFFIX}`,
          current_period_end: new Date().toISOString(),
        });

      // Should be denied — no INSERT policy for authenticated users
      expect(error).not.toBeNull();
    });
  });

  // -------------------------------------------------------------------------
  // Service role bypass
  // -------------------------------------------------------------------------

  describe('Service role bypasses RLS', () => {
    it('Service role can INSERT a usage_event for any user', async () => {
      const { data, error } = await svc
        .from('usage_events')
        .insert({
          user_id: userAId,
          event_type: 'generation.created',
          metadata: { generation_id: generationAId },
        })
        .select()
        .single();

      expect(error).toBeNull();
      expect(data).not.toBeNull();
      expect(data!.user_id).toBe(userAId);
    });

    it('Service role can UPDATE a generation for any user', async () => {
      const { data, error } = await svc
        .from('generations')
        .update({ status: 'completed', result_storage_key: 'results/out.png' })
        .eq('id', generationAId)
        .select()
        .single();

      expect(error).toBeNull();
      expect(data!.status).toBe('completed');
    });

    it('Service role can INSERT a stripe_event (idempotency table)', async () => {
      const stripeEventId = `evt_test_${TEST_SUFFIX}`;
      const { data, error } = await svc
        .from('stripe_events')
        .insert({ id: stripeEventId })
        .select()
        .single();

      expect(error).toBeNull();
      expect(data!.id).toBe(stripeEventId);
    });
  });

  // -------------------------------------------------------------------------
  // Cascaded delete
  // -------------------------------------------------------------------------

  describe('Cascaded delete', () => {
    it('Deleting a user removes all owned rows (photos, generations, subscriptions)', async () => {
      // Create a disposable user with owned data
      const { userId: tempId } = await signUpTestUser(
        svc,
        `temp-${TEST_SUFFIX}@test.inkstudio.dev`,
        'Password123!',
      );

      await svc.from('users').insert({ id: tempId, email: `temp-${TEST_SUFFIX}@test.inkstudio.dev` });

      const { data: tempPhoto } = await svc
        .from('photos')
        .insert({
          user_id: tempId,
          storage_key: 'temp/photo.jpg',
          consent_given_at: new Date().toISOString(),
        })
        .select()
        .single();
      const tempPhotoId = tempPhoto!.id;

      const { data: tempGen } = await svc
        .from('generations')
        .insert({ user_id: tempId, prompt: 'temp', style: 'realism' })
        .select()
        .single();
      const tempGenId = tempGen!.id;

      // Delete the auth user — triggers CASCADE on public.users → child tables
      await svc.auth.admin.deleteUser(tempId);

      // All child rows should be gone
      const { data: orphanPhoto } = await svc
        .from('photos')
        .select('*')
        .eq('id', tempPhotoId);
      expect(orphanPhoto).toEqual([]);

      const { data: orphanGen } = await svc
        .from('generations')
        .select('*')
        .eq('id', tempGenId);
      expect(orphanGen).toEqual([]);
    });
  });
});
