# InkStudio AI — Product Brief
*Founder Review (Mode 2) · Generated 2026-04-09*

---

## What This Is Trying to Be

An AI-powered tattoo visualization platform that lets clients see a tattoo on their body before committing to the needle. Secondary persona: tattoo artists who need quick stencil generation and studio management tools.

Tagline from the codebase: **"The Tattoo Certainty Engine"** — that is the right positioning.

---

## Founder Scorecard

| Signal | Score | Evidence |
|---|---|---|
| Usage growth trajectory | 0/10 | Pre-launch, no users |
| Retention indicators | 0/10 | Pre-launch |
| Revenue signals | 6/10 | Stripe fully wired, 3-tier pricing is sensible |
| Competitive moat | 4/10 | Skin-physics + AR + artist LoRA *could* be a moat — but LoRA is deferred |
| **Overall PMF signal** | **3/10** | Great infrastructure, unvalidated core |

---

## The One Uncomfortable Truth

**The LoRA fine-tuning (Phase 0) is deferred, but it IS the product.**

Base Flux-dev generates generic art. It does not know tattoo line weights, black-fill saturation, skin undertones, or healed fade characteristics. Without tattoo-specific AI, every other feature (AR try-on, stencil extraction, healing simulation) is premium UX layered on mediocre output.

The product thesis is "certainty before the needle." That thesis fails if the AI output looks like clip-art on skin.

**Action**: Unblock Phase 0. Even a 50-image LoRA trained on high-quality reference photos will meaningfully differentiate the output. Run it in parallel with Phase 2, not after.

---

## What Is Right

1. **Pricing structure is correct.** Free (3 gen) → Pro $19/mo → Studio $79/mo is a classic PLG motion. The free tier is tight enough to create upgrade pressure.

2. **Compliance early.** CCPA + PIPEDA on a body-photo product is not optional — it is a prerequisite for any studio or enterprise deal. Good call.

3. **Cloudflare-first deployment.** Edge latency matters when a user is waiting to see themselves with a tattoo. The architecture is appropriate.

4. **Studio tier has a real B2B story.** $79/seat, bulk stencils, RBAC, client collaboration — this can become a recurring revenue anchor that is far more durable than consumer subscriptions.

5. **Safety layer exists.** Dual moderation (text + image) + red-team fixture suite. Body photo products attract adversarial use immediately.

---

## What Does Not Matter Yet

These are being built before product-market fit is validated:

| Feature | Phase | Verdict |
|---|---|---|
| 3D Scar-Covering (NeRF reconstruction) | 3B | **Cut until you have 50 paying studio clients asking for it.** NeRF per-job cost ($2–5) + async complexity is high. Niche within a niche. |
| Skin Physics Rendering (Fitzpatrick delta-E, hair occlusion) | 2C | **Valuable, but do not block Phase 2 launch on it.** Ship AR without it, add it in a fast follow. |
| iOS ARKit + RealityKit app | 2B | Web AR first. iOS adds App Store review latency, device fragmentation, and a second codebase before you know if anyone wants AR at all. |
| Studio dashboard (multi-tenant RBAC) | 3C | **Right long-term, wrong right now.** Build it with 5 real beta studios who are actively using Phase 1. |

---

## The 10x Move

**Get a tattoo artist to use Phase 1 today — not after Phase 2.**

The stencil extraction + library + Pro tier is a complete enough product for a working tattoo artist to pay $19/mo *right now*. One artist using it weekly for client consultations generates:
- Real usage data
- Testimonial / social proof
- Validation of stencil print quality (currently a checkbox, not a measurement)
- Spec pressure that tells you which Phase 2/3 features actually matter

Find 3 tattoo artists in your city. Buy them coffee. Watch them use Phase 1 for 30 minutes. You will learn more than 6 more weeks of engineering.

---

## Anti-Goals (Inferred — Confirm These)

- Not a general AI art tool (Midjourney, DALL-E)
- Not a booking / CRM platform for studios
- Not a tattoo marketplace (matching clients to artists)

If any of these are actually goals, the product needs to be re-scoped.

---

## Risks That Warrant Immediate Action

| Risk | Severity | Status |
|---|---|---|
| LoRA quality gap | **Critical** | Deferred — unblock now |
| No real-world stencil validation | **High** | "2 tattoo artists" in exit criteria but no pipeline to recruit them |
| Phase 3 routes already in `apps/api/index.ts` | **Medium** | Studios + aging + nerf routes registered before Phase 2 ships — adds surface area with no tests passing in prod |
| Zero production deployments | **High** | No evidence of CF Pages/Workers deploy; Supabase project unknown |

---

## Recommended Next Steps (Prioritized)

1. **Recruit 3 tattoo artists for Phase 1 beta this week** — the product is ready enough
2. **Start Phase 0 LoRA training in parallel with Phase 2** — not after
3. **Remove Phase 3 routes from `apps/api/index.ts` until Phase 3 begins** — keep prod surface area minimal
4. **Deploy Phase 1 to Cloudflare Pages + Workers** — cannot validate anything running only in CI
5. **Define the one metric for Phase 1 success** — suggested: "stencil downloaded by a real tattoo artist and used in a client session"

---

*This brief should be re-run after first 10 paying users.*
