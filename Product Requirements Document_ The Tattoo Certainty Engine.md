# Product Requirements Document: The Tattoo Certainty Engine

*Aligned 2026-09-20. This document is the current product contract. Prior drafts that listed a one-time Pro Pack, a $9.99 Premium plan, or AR / aging / NeRF as launch promises are superseded.*

## 1. What this is

InkStudio AI is an AI-powered tattoo utility — not a general art toy, not a studio CRM, not a marketplace.

**Promise (Phase 1):** A person in the US or Canada can sign up, upload a photo of the body part they want tattooed (with explicit consent), describe a design, see a **2D mockup composited onto that photo**, save it to a library, download a stencil for an artist, and upgrade via Stripe when the free quota runs out.

The platform does not replace tattoo artists. It reduces “what will this look like on me?” friction and hands the artist a starting stencil.

## 2. Vision

Become the **Tattoo Certainty Engine** for US/CA clients and working artists: visualize before the needle, then hand off something an artist can actually use.

Phase 1 proves that loop with a 2D on-photo mockup. Later phases may add AR, healing/aging simulation, scar-cover reconstruction, and a studio dashboard — those are **not** current launch claims and must not appear in Phase 1 marketing as shipped capabilities.

## 3. Audience

| Persona | Job to be done | Phase 1 |
|---|---|---|
| High-intent client | See a tattoo idea on *their* skin before booking | Primary |
| Working tattoo artist | Get a printable stencil / consult visual from a client’s idea | Secondary (stencil download) |
| Multi-artist studio | Seats, bulk export, client collaboration | **Not Phase 1.** Studio *tier* exists for billing; studio *dashboard* is Phase 3 |

Primary market: United States. Canada (PIPEDA) is in scope for data rights from Phase 1.

## 4. Current offer (one monetization model)

There is **one** current commercial offer. It matches `packages/billing/src/tiers.ts`. There is no one-time Pro Pack and no $9.99 Premium plan.

| Tier | Price | Generations / period | Phase 1 entitlements |
|---|---|---|---|
| **Free** | $0 | 3 | Watermarked 2D mockup; basic (raster) stencil |
| **Pro** | **$19 / month** | 100 | No watermark; SVG stencil; library |
| **Studio** | **$79 / month** | 500 | Pro entitlements + bulk export flag. Commercial license copy ships with ToS (later slice). Studio dashboard UI is Phase 3 |

Billing is Stripe Checkout **subscriptions**. Upgrade / cancel / tax / customer portal are required before live charges (see implementation plan); the *product* prices above are the only prices we sell.

Quota is consumed when a generation is **accepted** (enqueued). Hitting the tier limit returns payment-required until the period resets or the user upgrades.

## 5. Phase 1 — launch scope (what we may claim)

A complete Phase 1 journey:

1. Sign up / log in (email + password; 18+ attestation).
2. Upload a body photo with informed consent (stored; logged).
3. Describe the tattoo (prompt + style from the curated list).
4. Receive a **2D on-body mockup**: generated design **overlaid on the uploaded photo** (not a generic image, not a 1×1 placeholder as the production result).
5. View / save in a personal library.
6. Download stencil / whiteboard / PDF or SVG per tier.
7. Upgrade to Pro or Studio via Stripe when quota is exhausted.

### 5.1 In Phase 1

- Text-to-tattoo generation (Flux-dev placeholder until tattoo LoRA ships; output must still be composited onto the user photo).
- Style picker: Traditional, Neo-Traditional, Realism, Watercolor, Blackwork, Geometric, Japanese, Tribal, New School, Fine Line.
- Body-photo upload (JPEG/PNG/HEIC, size cap, EXIF strip, consent).
- 2D multiply/overlay composite onto that photo.
- Stencil extraction (threshold pipeline in slice 1; artist-ready line art is a later in-repo slice).
- Personal library (list, rename, tag, soft-delete).
- Stripe Free / Pro / Studio as in §4.
- Account export and delete (CCPA/PIPEDA).
- Text + image safety checks; fail closed if a provider is down.
- Privacy policy + Terms of Service + age gate (lawyer review is external; in-repo pages are required before public launch).

### 5.2 Explicitly not Phase 1 (do not market as available)

| Capability | Phase | Notes |
|---|---|---|
| Web AR / WebXR / MindAR | 2 | Not a launch claim |
| iOS app, ARKit, RealityKit | 2 | Not started |
| High-fidelity skin physics (pores, hair, melanin delta-E) | 2 | 2D overlay is the Phase 1 stand-in |
| Healing / aging / fading “time machine” | 3 | Library code may exist; no product surface |
| 3D scar-cover / NeRF | 3 | Costly, Studio-only if ever shipped |
| Studio dashboard, seats RBAC, client share links | 3 | Studio *price* exists; dashboard does not |
| Custom artist LoRA / brush import | 3+ | Phase 0 LoRA is the shared tattoo model, not per-artist |

## 6. Later phases (backlog only)

**Phase 0 (parallel, does not block a functional Phase 1 demo):** licensed tattoo LoRA on Flux-dev, pinned model version, eval harness. Until it ships, production may use base Flux-dev **as a functional placeholder**, always composited onto the user photo. Marketing must not claim tattoo-specific AI until Phase 0 exits.

**Phase 2:** Web AR with fallbacks; optional iOS; skin-physics rendering; AR gated to Pro/Studio.

**Phase 3:** Aging slider; NeRF scar-cover (Studio, cost-gated); studio dashboard / bulk ZIP / collaboration.

**Phase 4:** Artist API, community, booking integrations.

## 7. Safety, legal, data

Phase 1 is a **body-photo** product. Launch requirements (some in-repo, some external — see implementation plan):

- 18+ age gate at signup.
- Informed consent before photo persist (purpose: visualization; vendors: storage + generation).
- Text moderation against hate, sexual/minors, graphic violence; **fail closed** on provider/network errors; OpenAI Moderations host `api.openai.com`.
- Image moderation on upload and on generated output.
- No CSAM; vendor PhotoDNA/NCMEC reporting is external.
- ToS (IP of AI output, not medical/tattoo advice, Studio commercial terms) and Privacy (CCPA + PIPEDA, subprocessors, retention that matches code).
- Delete removes auth user, photos, R2 objects, and cancels Stripe; export returns the user’s rows.

## 8. Messaging (Phase 1)

**Clients:** “See this tattoo on your photo before you book.” Do **not** lead with AR or 20-year aging.

**Artists:** “Walk in with a mockup and a stencil, not a screenshot of Midjourney.” Do not claim print-ready until the artist-ready stencil slice exits.

Anti-goals: not Midjourney, not a booking CRM, not a two-sided marketplace.

## 9. Success metric (Phase 1)

One metric: **a real tattoo artist downloads a stencil from InkStudio and uses it in a client consult.** Vanity signups without that event do not count as product-market fit.
