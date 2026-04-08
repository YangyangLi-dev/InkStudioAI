# TDD Implementation Plan: InkStudio AI — The Tattoo Certainty Engine

> **Status**: Approved — ready to implement Phase 1
> **Last Updated**: 2026-04-08
> **Methodology**: Red → Green → Refactor (strict TDD, 80%+ coverage gate)

---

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

---

## Monorepo Structure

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

## API Contract Strategy (type-safe, no tRPC)

```
packages/contracts/  ──── Zod schemas (canonical, version-stamped)
         │                         │
         ▼                         ▼
apps/api/                   apps/web/
@hono/zod-openapi           typed apiClient wrapper
→ /openapi.json             (fetch + Zod.parse on responses)
         │
         ▼
apps/ios/
swift-openapi-generator (build-time codegen)
```

**Rule**: CI fails if `openapi.json` snapshot changes without a `packages/contracts` version bump.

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

### 1A — Monorepo + Contracts + CI

#### Tests First (RED)
```
packages/contracts/src/__tests__/schemas.spec.ts
- Each Zod schema parses its own valid fixture
- Each Zod schema rejects a deliberately invalid fixture
- Generated OpenAPI snapshot matches committed golden file
```

#### Implementation (GREEN)
- `pnpm` workspaces + Turborepo pipeline (`lint → typecheck → test → build`)
- `packages/contracts/src/schemas/`: `UserSchema`, `PhotoSchema`, `GenerationRequestSchema`, `GenerationResultSchema`, `SubscriptionSchema`, `EntitlementSchema`
- `apps/api` exports `/openapi.json` via `@hono/zod-openapi`
- `apps/web/src/lib/apiClient.ts` — typed fetch wrapper, validates responses with Zod at runtime
- GitHub Actions CI: lint → typecheck → unit → integration → e2e → coverage gate

#### Acceptance Criteria
- [ ] All schema round-trip tests pass
- [ ] OpenAPI snapshot committed and stable
- [ ] CI pipeline green end-to-end

---

### 1B — Supabase Schema + RLS Policies

#### Tests First (RED)
```
packages/db/src/__tests__/rls.spec.ts
- User A cannot SELECT rows owned by User B (generations, photos, subscriptions)
- User A cannot UPDATE/DELETE rows owned by User B
- Service role can write to all tables (Stripe webhook path)
- Cascaded delete: deleting a user removes all owned rows
```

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

#### Acceptance Criteria
- [ ] Cross-user access denied in all RLS tests
- [ ] Cascaded delete verified
- [ ] Migrations run cleanly in CI against test Supabase instance

---

### 1C — Hono.js API Bootstrap

#### Tests First (RED)
```
apps/api/src/__tests__/middleware.spec.ts
- Request without Authorization header → 401
- Request with expired JWT → 401
- Request with tampered JWT → 401
- Request with valid Supabase JWT → user context set on context
- Request with invalid request body → 422 with Zod error details
- CORS: allowed origins return Access-Control-Allow-Origin header
- Health: GET /health → 200 { status: "ok", version }
```

#### Implementation (GREEN)
```
apps/api/src/
├── index.ts              # Hono app entry, Cloudflare Worker export
├── middleware/
│   ├── auth.ts           # Supabase JWT verify (JWKS), attach user to context
│   ├── cors.ts           # Configurable CORS
│   ├── logger.ts         # Request/response logging
│   └── error.ts          # Normalise errors → { error, code, details }
└── routes/
    ├── health.ts
    ├── photos.ts
    ├── generations.ts
    ├── billing.ts
    └── me.ts
```

`wrangler.toml` binds R2 (STORAGE), KV (RATE_LIMIT), Queue (GENERATION_QUEUE).

#### Acceptance Criteria
- [ ] All middleware unit tests pass via Miniflare
- [ ] `wrangler dev` serves all routes locally

---

### 1D — Supabase Auth Integration

#### Tests First (RED)
```
apps/web/src/__tests__/auth.spec.ts (RTL)
- <LoginForm> submits email+password, calls supabase.auth.signInWithPassword
- <SignupForm> shows validation errors for weak password
- Calling a protected page while logged out redirects to /login

apps/api/src/__tests__/auth-integration.spec.ts
- Full signup → JWT → protected route returns 200
- Logout invalidates session; subsequent request → 401
```

#### Implementation (GREEN)
- `@supabase/ssr` in `apps/web` for server-side session management
- Login / signup / forgot-password pages (shadcn/ui forms)
- Auth middleware in Hono verifies JWT via Supabase JWKS endpoint
- `useSession()` hook in web with TanStack Query

#### Acceptance Criteria
- [ ] Auth flow E2E passes in Playwright
- [ ] Session persists across page refresh
- [ ] RLS enforced end-to-end (API returns 403 on cross-user attempt)

---

### 1E — Photo Upload Pipeline

#### Tests First (RED)
```
apps/api/src/__tests__/photos.spec.ts
- POST /v1/photos/upload-url: rejects unauthenticated
- POST /v1/photos/upload-url: returns signed R2 presigned URL for valid request
- POST /v1/photos/confirm: rejects unknown storage key
- POST /v1/photos/confirm: creates DB row with consent_given_at if consent=true
- POST /v1/photos/confirm: rejects if consent=false (PIPEDA requirement)

packages/imaging/src/__tests__/upload-validate.spec.ts
- Rejects file > 10MB
- Rejects non JPEG/PNG/HEIC mime type
- Strips EXIF metadata from JPEG fixture (verifies GPS tags absent in output)
- Preserves image dimensions after EXIF strip
```

#### Implementation (GREEN)
- `GET /v1/photos/upload-url` → generates R2 presigned PUT URL (15 min TTL)
- Web uploads directly to R2 (no API proxying of binary)
- `POST /v1/photos/confirm` → validates key exists in R2, creates `photos` row, logs consent
- `packages/imaging/src/upload.ts`: mime check, size check, EXIF strip via `sharp`
- Body part selector UI (`<BodyPartSelector>`) feeds placement metadata into confirm call

#### Acceptance Criteria
- [ ] Upload works on mobile Safari (HEIC support)
- [ ] EXIF strip verified: GPS, device serial absent in stored file
- [ ] Consent log row created for every confirmed photo (PIPEDA)
- [ ] Photos stored at `r2://photos/{userId}/{photoId}.jpg`

---

### 1F — Generation Pipeline

#### Tests First (RED)
```
packages/ai/src/__tests__/replicate-adapter.spec.ts
- generate(): calls correct Replicate endpoint with pinned model version
- generate(): normalises response to { imageUrl, seed, model }
- generate(): retries on 429 and 5xx (max 3 attempts, exponential backoff)
- generate(): throws ProviderError after max retries
- generate(): throws ContentPolicyError on Replicate 422

packages/safety/src/__tests__/safety.spec.ts
- checkText(): blocks fixture prompts containing hate symbols
- checkText(): blocks minor-related prompt fixtures
- checkText(): blocks explicit NSFW fixture prompts
- checkText(): passes benign tattoo prompts
- checkImage(): blocks NSFW image fixture (nsfwjs score > threshold)

apps/worker/src/__tests__/generation-job.spec.ts (REPLICATE_MOCK=1)
- Happy path: job dequeues → safety check → Replicate → composite → store → update DB row to "complete"
- Replicate failure: DB row updated to "failed", error stored
- Content policy failure: DB row updated to "blocked", reason stored
- Watermark applied for free-tier generation (pixel-sample corner)
- Watermark NOT applied for paid-tier generation

apps/api/src/__tests__/generations.spec.ts
- POST /v1/generations: enqueues Cloudflare Queue message, returns { generationId, status: "queued" }
- POST /v1/generations: 402 when entitlement quota exhausted
- GET /v1/generations/:id: returns current status + result URL when complete
```

#### Implementation (GREEN)
```
packages/ai/src/
├── replicate-adapter.ts      # fetch-based Replicate client, retry logic
├── prompt-builder.ts         # buildPrompt({ style, elements, userText }) → string
├── models.ts                 # getActiveTattooModel() → pinned model version
└── styles.json               # Curated style library (10+ styles)

packages/safety/src/
├── text-moderator.ts         # OpenAI moderation API call
└── image-moderator.ts        # nsfwjs inference

apps/api/src/routes/generations.ts
└── POST handler → validate entitlement → enqueue Cloudflare Queue message

apps/worker/src/
└── generation-consumer.ts    # Queue consumer: safety → Replicate → composite → watermark → R2 → DB

packages/imaging/src/
├── composite.ts              # sharp: overlay design on photo, skin tone blend
└── watermark.ts              # sharp: apply semi-transparent logo watermark (free tier)
```

Cloudflare Queue: `GENERATION_QUEUE` (producer: api, consumer: worker)  
Supabase Realtime: web subscribes to `generations:id=eq.{id}` for status updates  
`REPLICATE_MOCK=1`: worker uses fixture image instead of real Replicate call in CI

#### Acceptance Criteria
- [ ] Free user generates 3 designs, 4th returns 402 quota error
- [ ] Watermark visible on free tier output (verified by pixel test)
- [ ] Paid tier output has no watermark
- [ ] Content policy blocks red-team prompt set (100% on critical categories)
- [ ] p95 generation latency < 15s on staging (Replicate Flux-dev baseline)
- [ ] All generations stored with provenance: `{ model_version, seed, prompt_hash }`

---

### 1G — Stripe Billing + Entitlements

#### Tests First (RED)
```
packages/billing/src/__tests__/entitlements.spec.ts
- canGenerate(free, 0 used) → true
- canGenerate(free, 3 used this month) → false (QuotaExceeded)
- canGenerate(pro, 99 used) → true
- canGenerate(pro, 100 used) → false
- canGenerate(studio, 499 used) → true
- canGenerate(studio, 500 used) → false
- resolveFeatures(free) → { watermark: true, ar: false, stencil: "basic" }
- resolveFeatures(pro) → { watermark: false, ar: true, stencil: "svg" }
- resolveFeatures(studio) → { watermark: false, ar: true, stencil: "svg", bulkExport: true }

apps/api/src/__tests__/billing-webhooks.spec.ts
- checkout.session.completed: creates subscription + entitlement rows
- customer.subscription.updated: updates tier + limit
- customer.subscription.deleted: downgrades to free
- Replayed event (same Stripe event id): idempotent — no duplicate rows
- Invalid webhook signature → 400
```

#### Implementation (GREEN)
Tier definitions:
```
free:    3 gen/month,   watermarked,     no AR,  basic PNG stencil
pro:     100 gen/month, watermark-free,  AR web, SVG stencil,    $19/month
studio:  500 gen/month, watermark-free,  AR web, SVG stencil,    commercial use, $79/month
```

```
packages/billing/src/
├── stripe-client.ts          # Stripe SDK singleton
├── entitlements.ts           # canGenerate(), resolveFeatures() — pure functions
├── checkout.ts               # createCheckoutSession()
└── webhook-handler.ts        # handleStripeEvent() with idempotency table

apps/api/src/routes/billing.ts
├── POST /v1/billing/checkout → createCheckoutSession → redirect URL
└── POST /v1/billing/webhook  → verifySignature → handleStripeEvent
```

Idempotency: `stripe_events (id PK, processed_at)` table — unique constraint on Stripe event ID.

#### Acceptance Criteria
- [ ] Upgrade via Stripe test mode → watermark disappears, quota lifts
- [ ] Replayed webhook has no side effects
- [ ] Downgrade resets entitlements to free limits
- [ ] `canGenerate()` used as guard in generation route (not just entitlement table)

---

### 1H — Stencil + Whiteboard Export

#### Tests First (RED)
```
packages/imaging/src/__tests__/stencil.spec.ts
- extractWhiteboard(fixture): binary output pixel count within ±5% of expected
- extractStencil(fixture): Canny line continuity score ≥ 0.85 on 5 style fixtures
- exportStencilPdf(stencil, { widthMm: 80 }): PDF metadata reports correct physical dimensions at 300 DPI
- exportStencilSvg(stencil): valid SVG with path elements (Pro/Studio tier)
- Free tier: stencil export blocked (resolveFeatures returns stencil: null)
- Basic tier (Pro): PNG export at 300 DPI, watermark-free
- SVG tier (Studio): vectorized output via potrace
```

#### Implementation (GREEN)
```
packages/imaging/src/
├── stencil.ts    # Canny edge detection via OpenCV.js → threshold → clean lines
├── whiteboard.ts # Simplified silhouette extraction
└── export.ts     # exportStencilPdf(), exportStencilSvg()
```

Stencil worker: separate Cloudflare Worker triggered after generation completes (queue message).  
Outputs stored at `r2://stencils/{userId}/{generationId}/stencil.png` and `.svg`.

#### Acceptance Criteria
- [ ] 2 partner tattoo artists review 10 stencil outputs and rate ≥ 80% as "print-ready"
- [ ] PDF opens correctly in Adobe Acrobat at stated physical dimensions
- [ ] SVG paths clean (no stray artifacts), usable in Illustrator

---

### 1I — Personal Design Library

#### Tests First (RED)
```
apps/api/src/__tests__/library.spec.ts
- GET /v1/library: returns only current user's generations (RLS enforced at API layer too)
- GET /v1/library?page=2&limit=20: pagination correct
- GET /v1/library?tag=sleeve: filters by tag
- PATCH /v1/library/:id: renames design (own) → 200
- PATCH /v1/library/:id: rename another user's design → 403
- DELETE /v1/library/:id: soft-deletes (sets deleted_at), own design → 200
- DELETE /v1/library/:id: another user's design → 403

apps/web/src/__tests__/LibraryGrid.spec.tsx
- Renders paginated grid of design cards
- Empty state shown when no designs
- Tag filter chips update query params
```

#### Implementation (GREEN)
- `generations` table gets: `name`, `tags TEXT[]`, `deleted_at`
- `PATCH /v1/library/:id` and `DELETE /v1/library/:id` routes
- `<LibraryGrid>` component — masonry layout, lazy-loaded R2 images via signed URLs (1hr TTL)
- Tag input UI on design cards

#### Acceptance Criteria
- [ ] 100-item library paginates without layout shift
- [ ] Soft-deleted designs excluded from all queries
- [ ] Signed URL expiry enforced (expired URL returns 403 from R2)

---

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

### 2A — Web AR
- Library chain: **WebXR Device API** (primary, Chrome/Safari) → **MindAR.js** (marker-free tracking fallback) → **AR.js** (legacy fallback) → static 2D overlay (graceful degradation)
- Flow: camera permission → MediaPipe Pose (body-part detection in browser) → project tattoo texture → capture snapshot → confirm save
- Privacy: raw camera frames never sent to server; only user-confirmed snapshot saved
- TDD: unit tests for texture transform math (translate/rotate/scale to body landmark coordinates); Playwright E2E with mocked `getUserMedia`; browser capability fallback chain unit tests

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

### Phase 2 Exit Criteria
- [ ] Web AR works on iOS Safari 17+ and Chrome Android latest
- [ ] iOS app ships to TestFlight with body tracking on iPhone 13+
- [ ] Skin physics golden tests pass across Fitzpatrick I–VI
- [ ] Camera consent screen meets PIPEDA meaningful-consent requirement
- [ ] Coverage ≥ 80%

---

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
- [ ] Studio Pro live with 5 beta studios
- [ ] RBAC tests enforce studio isolation
- [ ] Coverage ≥ 80%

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

---

## Timeline Summary

| Phase | Duration | Complexity | Starting |
|---|---|---|---|
| **1 — MVP Web + Billing** | 6–8 weeks | High | Now |
| **0 — LoRA Fine-Tuning** | 3–4 weeks (parallel) | Medium | When resources allow |
| **2 — AR Web + iOS** | 8–10 weeks | Very High | After Phase 1 exit |
| **3 — Advanced Sim + B2B** | 10–12 weeks | Very High | After Phase 2 exit |

**Total to full Phase 3**: ~6–8 months with a 4–6 person team.

---

## Success Metrics

| Phase | KPI | Target |
|---|---|---|
| Phase 1 | Beta users | 500 signups |
| Phase 1 | Stencil artist approval | ≥ 80% rated "print-ready" |
| Phase 1 | NPS | ≥ 40 |
| Phase 1 | Paid conversion | ≥ 5% of signups → Pro/Studio |
| Phase 2 | AR session completion | ≥ 70% of AR sessions result in saved snapshot |
| Phase 2 | iOS TestFlight retention | ≥ 40% DAU/WAU |
| Phase 3 | Studio Pro customers | 20+ studios on Studio tier |
| Phase 3 | Aging slider engagement | ≥ 40% of sessions use slider |
| All phases | Test coverage | ≥ 80% sustained |
| All phases | Security gate | Zero Critical findings at each phase |
| All phases | Fairness validation | Fitzpatrick I–VI golden tests pass each release |
