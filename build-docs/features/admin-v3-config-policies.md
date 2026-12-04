# Feature: Admin v3 — Platform config + Policies (B2)

Status: **PLAN — awaiting owner approval (2026-12-04).** Spec §2.1 Platform config + §2.2 Privacy policy, mapped to DifAi.

## Purpose
- One page that shows what the platform runs on: plans and prices, AI credit rules, switches. Fixes the spec's problem of showing stale seeded plans: DifAi shows the **code catalogue** (pricing v4).
- Policies: see which Terms/Privacy version is live and who has accepted it; ask everyone to accept again after a change.

## Architecture
### `/admin/config`
- **Plans (read-only, "changing a price is a deploy"):** from the pricing v4 catalogue in code: plan, ₹/month and /year ex-GST, seats, AI credits, features. Brief Packs (₹179/389/799/1,899 + GST).
- **Switches (editable, audited `config.update`):** existing `platform_settings` keys (AI spend guard lives on AI usage — link there), Land Records TN switch (existing), free-plan switches (existing FreePlanView folded in here).
- **Retention period (D9, owner 2026-12-04):** months (0–120) + days (0–365), not both 0; key `retention_period` in `platform_settings`, audited; shows "a plan that lapsed today falls due on <date>". Used by Retention (F2).
- **Coming soon list:** read-only display of who is excluded (today `COMING_SOON_EMAILS` env on prod). Not moved to the DB in this plan.
- No "trial length": DifAi is paid-only since 2026-11-16.

### `/admin/policies` (Decision D3)
- Recommended: legal text stays in code (`/terms`, `/privacy`, reviewed, SEO pages). `TERMS_VERSION` (api/src/lib/legal.ts, now '1.2') must change in the same deploy as the text, so the version is **not** editable from the console.
- The page is read-only: live version, accepted / not yet accepted counts from `consent_log` (`TERMS_CONSENT_TYPE` + `TERMS_VERSION`), list of firms with members who haven't agreed, consent history per user (links from Users).
- Not recommended: free-text policy editing in the browser (legal text without review; drifts from the public SEO pages; a version bump without new text makes everyone agree to nothing new).

## Impact map
- Pricing v4 catalogue module (read only), `FreePlanView.tsx` (moves), `platform_settings` (0114), consent gate + `consent_log` (0020, legal-pages), `/terms` and `/privacy` pages (untouched).
- `api/src/lib/legal.ts`, auth.service.ts consent query (read only, reused).

## Edge cases and failure modes
- Users who signed up before consent logging → counted as "not yet agreed", not as an error.
- Unknown setting key in PATCH → 400 (zod enum of allowed keys).
- Catalogue and Razorpay plan ids out of sync → page shows the catalogue only; no writes to Razorpay here.

## Acceptance criteria
- Plans card matches /pricing exactly (test reads the same catalogue).
- Switch change is audited and takes effect on the next request.
- Policies page shows `TERMS_VERSION` and acceptance counts that match a direct `consent_log` count (test on local DB with seeded rows, no real accounts).
