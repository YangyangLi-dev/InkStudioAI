# TDD Implementation Plan: InkStudio AI — The Tattoo Certainty Engine

> **Superseded as the execution plan.** Current product contract: `Product Requirements Document_ The Tattoo Certainty Engine.md`. Current gap-sliced work order: `IMPLEMENTATION-PLAN.md`. This file is historical TDD notes. Pricing in code is Free / Pro $19/mo / Studio $79/mo — not a one-time Pro Pack. AR, iOS, aging, NeRF, and studio dashboard are not Phase 1.


## Confirmed Decisions

| Decision | Choice |
|---|---|
| AI Provider | Replicate + custom tattoo LoRA (Flux-dev base) — Phase 0 deferred |
| Auth | Supabase Auth |
| Database | Supabase Postgres + RLS |
| Storage | Cloudflare R2 |
| API Framework | Hono.js (Cloudflare Workers runtime) |
| Background Jobs | Cloudflare Queues + Workers |
| Rate Limiting / Cache | Cloudflare KV |
| Web Frontend | Next.js 15 (Cloudflare Pages via `@cloudflare/next-on-pages`) |
| iOS App | Swift + SwiftUI + ARKit + RealityKit (Phase 2) |
| Billing | Stripe — Pro $19/mo (100 gen), Studio $79/mo (500 gen + commercial) |
| Contracts | Zod schemas in `packages/contracts` + `@hono/zod-openapi` → OpenAPI |
| iOS API Client | `swift-openapi-generator` from OpenAPI spec |
| Web AR | WebXR → MindAR → AR.js fallback chain (Phase 2) |
| Compliance | CCPA + PIPEDA (US + Canada) |
| Monorepo | Turborepo (pnpm workspaces) |
| Deployment | Cloudflare-first (Pages + Workers + R2 + KV + Queues) |

```
inkstudio-ai/
├── apps/
│   ├── web/                    # Next.js 15 frontend (Cloudflare Pages)
│   ├── api/                    # Hono.js API (Cloudflare Workers)
│   ├── worker/                 # Cloudflare Queue consumers (generation jobs)
│   └── ios/                    # Swift / Xcode (Phase 2)
├── packages/
│   ├── contracts/              # Zod schemas + OpenAPI (shared web ↔ api)
│   ├── db/                     # Supabase client, Prisma migrations, RLS policies
│   ├── ai/                     # Replicate client, LoRA model registry, prompt builder
│   ├── imaging/                # sharp pipelines: composite, stencil, watermark
│   ├── billing/                # Stripe client, tier/entitlement logic
│   ├── safety/                 # Text + image moderation pipeline
│   └── ui/                     # Shared React components (shadcn/ui based)
├── infra/
│   ├── lora-training/          # Dataset prep + Replicate training scripts (Phase 0, deferred)
│   └── supabase/               # migrations/, seed.sql, RLS policy docs
├── tests/
│   ├── e2e/                    # Playwright specs (web)
│   └── fixtures/               # Sample photos, prompts, expected stencil golden images
├── turbo.json
└── pnpm-workspace.yaml
```

---

## Tech Stack Reference

| Layer | Library / Service |
|---|---|
| Web UI | Next.js 15, React 19, Tailwind CSS, shadcn/ui, Konva.js (canvas) |
| State / Data | Zustand (local), TanStack Query (server) |
| API | Hono.js (`@hono/zod-openapi`, `hono/jwt`) |
| Auth | Supabase Auth, `@supabase/ssr` (web), JWT verify middleware (api) |
| DB ORM | Prisma (Supabase Postgres) |
| Storage | Cloudflare R2 (`@aws-sdk/client-s3` S3-compat) |
| Queue | Cloudflare Queues (producer in api, consumer in worker) or BullMQ + Redis + Upstash |
| Cache / Rate-limit | Cloudflare KV |
| AI Generation | Replicate SDK (`replicate` npm package) |
| Image Processing | `sharp`, `@techstark/opencv-js` (edge-detection, stencil) |
| PDF Export | `pdf-lib` |
| SVG Vectorization | `potrace` (Pro tier stencils) |
| Safety | OpenAI Moderation API + `nsfwjs` (dual layer) |
| Billing | Stripe SDK (`stripe`) |
| Testing (unit/int) | Vitest |
| Testing (components) | React Testing Library |
| Testing (e2e web) | Playwright |
| Testing (iOS) | XCTest, XCUITest |
| Network mocking | MSW (web), Miniflare (Workers local) |
| Observability | Sentry, OpenTelemetry → Cloudflare Analytics / Axiom |

---

## Phase 0: LoRA Fine-Tuning (DEFERRED — implement separately)

Dataset curation (300–800 licensed tattoo images), Flux-dev LoRA training on Replicate, eval harness, and pinned model registry.  
**Dependency**: Phase 1F (Generation Pipeline) uses `REPLICATE_MOCK=1` in tests until LoRA is ready.

---

## Phase 1: MVP Web + Billing

**Goal**: A US/CA user can sign up, upload a body photo, describe a tattoo, get an AI-generated 2D mockup composited onto their skin, download a professional stencil, save designs to their library, and upgrade via Stripe.

**Duration**: 6–8 weeks  
**Complexity**: High  
**Coverage gate**: ≥ 80% on `apps/api`, `apps/worker`, `packages/*`

---


#### Implementation (GREEN)
- `pnpm` workspaces + Turborepo pipeline (`lint → typecheck → test → build`)
- `packages/contracts/src/schemas/`: `UserSchema`, `PhotoSchema`, `GenerationRequestSchema`, `GenerationResultSchema`, `SubscriptionSchema`, `EntitlementSchema`
- `apps/api` exports `/openapi.json` via `@hono/zod-openapi`
- `apps/web/src/lib/apiClient.ts` — typed fetch wrapper, validates responses with Zod at runtime

### 1B — Supabase Schema + RLS Policies

#### Implementation (GREEN)
Tables:
```sql
users (id, email, created_at, deleted_at)
photos (id, user_id, storage_key, uploaded_at, consent_given_at)
generations (id, user_id, photo_id, prompt, style, status, result_storage_key, replicate_id, seed, model_version, created_at)
subscriptions (id, user_id, stripe_customer_id, stripe_subscription_id, tier, status, current_period_end)
entitlements (id, user_id, tier, generations_used, generations_limit, reset_at)
usage_events (id, user_id, event_type, metadata, created_at)
consent_log (id, user_id, consent_type, consented_at, ip_hash)
```

RLS: `auth.uid() = user_id` on all tables; service role bypasses.


### 1J — CCPA + PIPEDA Compliance

#### Tests First (RED)
```
apps/api/src/__tests__/me.spec.ts
- DELETE /v1/me: cascades delete to photos, generations (sets deleted_at), revokes Stripe subscription
- DELETE /v1/me: deletes R2 objects (photos + stencils + previews) for user
- DELETE /v1/me: returns 204, subsequent auth with same token → 404 on any endpoint
- GET /v1/me/export: returns JSON with all user tables data
- GET /v1/me/export: includes consent_log rows
- GET /v1/me/export: completes within 10 seconds for typical user
```

#### Implementation (GREEN)
- `DELETE /v1/me`: Supabase cascade + R2 bulk delete + Stripe subscription cancel
- `GET /v1/me/export`: aggregates all user rows across tables, streams as JSON
- Privacy policy page (US + CA variants with PIPEDA language)
- Cookie consent banner (Cloudflare-compatible, no server-side cookies for analytics)
- `consent_log` populated on: photo upload, camera access (Phase 2), data export request

#### Acceptance Criteria
- [ ] Delete flow removes all PII from DB and R2 within a single request
- [ ] Export tested with 500-generation account (< 10s)
- [ ] Privacy policy reviewed (legal sign-off before public launch)

---

## Phase 1 Exit Criteria

- [ ] Full happy-path E2E (Playwright): signup → photo upload → generate → view mockup → download stencil → save to library → upgrade to Pro → generate 100 → hit quota
- [ ] CCPA/PIPEDA delete and export endpoints pass integration tests
- [ ] Safety red-team suite: 100% block rate on hate, minor, NSFW critical categories
- [ ] 2 tattoo artists validate stencil quality (≥ 80% print-ready rating)
- [ ] Coverage ≥ 80% on all packages and apps
- [ ] Zero Critical security findings (run `pnpm audit` + Snyk in CI)
- [ ] Cloudflare deployment: web on Pages, api + worker on Workers
- [ ] Stripe test-mode payments flow end-to-end

---

## Phase 2: AR Try-On — Web + iOS (8–10 weeks) `Very High`

*Begin after Phase 1 exit criteria met.*

### 2B — iOS Native (ARKit + RealityKit)
- SwiftUI app, auth via deep link to Supabase session
- ARKit body tracking (`ARBodyTrackingConfiguration`) + RealityKit `ModelEntity` for tattoo mesh projection
- Fallback: image-anchor tracking for devices without body tracking (< A14)
- API client: `swift-openapi-generator` consuming `/openapi.json` from Hono api
- TDD: XCTest unit tests for api client + JWT refresh; snapshot tests for AR overlay composition; manual device matrix (iPhone 12+, A12+)
- TestFlight distribution for beta

### 2C — Skin Physics Rendering
- Melanin-adaptive ink blending: CIELAB delta-E range tests against Fitzpatrick I–VI fixture set
- Hair-aware occlusion mask: ink opacity reduced where hair density > threshold
- Dynamic lighting: re-tint ink layer based on sampled highlights from user photo
- Golden image tests: SSIM ≥ 0.97 on 12 skin-tone fixtures

### 2D — Billing Extension (Phase 2 features gate)
- AR try-on gated behind Pro + Studio tiers
- `resolveFeatures()` extended with `arWeb`, `arIos` flags
- Stripe entitlement checks updated in middleware


## Phase 3: Advanced Simulation + Studio B2B (10–12 weeks) `Very High`

*Begin after Phase 2 exit criteria met.*

### 3A — Tattoo Healing/Aging Simulation
- `ageModel(design, days)`: procedural fade model (blur kernel + color shift + ink bleed) with diffusion-conditioned pass
- Interactive time slider: Day 1 → 30 → 1 Year → 5 Years → 20 Years
- Golden image tests: SSIM assertions at each timestep against committed fixtures
- Gated: Premium + Studio tiers only

### 3B — 3D Scar-Covering Simulation
- Multi-photo upload (10–15 photos) → NeRF reconstruction (Luma AI API or nerfstudio)
- Topology-aware tattoo mapping onto 3D mesh
- Async job: Cloudflare Queue → Worker → NeRF API → result → R2
- Cost gate: Studio tier only (cost per job ~$2–5)

### 3C — Studio/Artist Dashboard
- Multi-tenant: `studios (id, name, owner_user_id)` + `studio_members (studio_id, user_id, role)`
- Artist profile, client management, bulk stencil generation (50 designs → ZIP)
- Client collaboration: share design via signed link → client approves/comments
- RBAC: studio-scoped RLS policies; artist cannot see other studios' data
- Studio Pro tier: $79/mo per artist seat

### Phase 3 Exit Criteria
- [ ] Aging slider ships with golden tests across Fitzpatrick I–VI
- [ ] 3D reconstruction functional on scar-covering use case
- [ ] RBAC tests enforce studio isolation

---

## Phase 0: LoRA Fine-Tuning (Deferred)

*Implement separately, in parallel with Phase 1 if resources allow.*

| Step | Tests | Implementation |
|---|---|---|
| **0.1 Dataset** | Schema validity, no duplicates (perceptual hash), per-style min counts, license field present | 300–800 licensed tattoo images, BLIP-2 captioning, EXIF strip |
| **0.2 Training runner** | Correct Flux-dev hyperparams, retry on 5xx, idempotent re-runs | Replicate fine-tune API, store pinned model version in `packages/ai/src/models.ts` |
| **0.3 Eval harness** | CLIP style score ≥ baseline; human rubric ≥ 4/5 on 20 test prompts; CI regression test | Fixed prompt+reference set; fail CI if candidate scores below baseline |
| **0.4 Model registry** | `getActiveTattooModel()` returns pinned version, never `"latest"` | `packages/ai/src/models.ts` — single source of truth |

**Until Phase 0 is complete**: Phase 1F generation pipeline runs with `REPLICATE_MOCK=1` in CI. Production uses base Flux-dev (no LoRA) as a functional placeholder.

---

## Cross-Cutting Testing Strategy

| Layer | Tool | Scope |
|---|---|---|
| Unit | Vitest | Pure functions, adapters, services (mocked dependencies) |
| Component | React Testing Library + Vitest | React components, interactions, accessibility |
| Integration | Vitest + Miniflare + test Supabase | Hono routes, queue handlers, Stripe webhooks |
| Golden image | pixelmatch / SSIM | Composite, stencil, skin physics, aging outputs |
| Contract | Zod + OpenAPI snapshot | `packages/contracts` round-trips; API drift detection |
| E2E web | Playwright | Full user journeys (signup → generate → export → billing) |
| E2E iOS | XCUITest + manual device matrix | AR flows, auth, generation |
| Load | k6 | Generation endpoint: p95 < 15s @ 50 rps |
| Safety red-team | Curated prompt fixture set (100 prompts) | 100% block on critical categories (hate, minor, explicit) |
| Security | `pnpm audit` + Snyk in CI | Zero High/Critical CVEs gate |

**Coverage gate**: CI fails if coverage drops below 80% on any changed package.

---

## Cloudflare Deployment Map

```
Cloudflare Pages        → apps/web (Next.js, @cloudflare/next-on-pages adapter)
Cloudflare Workers      → apps/api (Hono.js)
Cloudflare Workers      → apps/worker (Queue consumer: generation jobs, stencil jobs)
Cloudflare R2           → User photos, generated images, stencils, exports
Cloudflare KV           → Rate-limit counters, feature flag cache
Cloudflare Queues       → GENERATION_QUEUE, STENCIL_QUEUE, EXPORT_QUEUE
Supabase (US region)    → Postgres DB, Auth, Realtime
Stripe                  → Billing, webhooks
Replicate               → AI image generation (Flux-dev + LoRA)
```

---

## Risk Register

| Risk | Severity | Mitigation |
|---|---|---|
| LoRA not ready at Phase 1 launch | **High** | Use base Flux-dev placeholder; `REPLICATE_MOCK=1` in CI until LoRA ships |
| Replicate cost runaway | **High** | Per-user Cloudflare KV rate-limit counters + tier caps before enqueue |
| Stencil quality fails artist review | **High** | Early artist validation loop in 1H; golden fixture set |
| Skin tone fairness gaps | **Critical** | Fitzpatrick I–VI golden image tests required in all visual tests; bias review gate |
| NSFW / minor protection failure | **Critical** | Dual-layer moderation (text + image) + red-team CI suite (100 prompts) |
| Body-photo privacy breach | **Critical** | R2 encryption at rest, presigned URLs (1hr TTL), RLS, GDPR-compatible delete endpoint |
| PIPEDA cross-border transfer | **High** | US data residency (Supabase + Cloudflare US regions), consent log, DPA with vendors |
| Web AR browser fragmentation | **Medium** | Tiered fallback chain (WebXR → MindAR → AR.js → static) |
| iOS AR device coverage | **Medium** | Require A12+; document in App Store listing |
| Stripe webhook idempotency | **Medium** | `stripe_events` table with unique constraint on Stripe event ID |
| Cloudflare Workers CPU limits | **Medium** | Heavy imaging (sharp/OpenCV) moved to Worker with higher limits; stencil jobs async |
| Next.js + Cloudflare Pages compatibility | **Medium** | Use `@cloudflare/next-on-pages`; audit unsupported Next.js features (e.g., ISR) |
