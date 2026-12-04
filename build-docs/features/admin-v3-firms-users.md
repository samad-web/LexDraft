# Feature: Admin v3 — Firms directory, Firm detail, Users (C2)

Status: **PLAN — awaiting owner approval (2026-12-04).** Spec "Workspaces directory", "Workspace detail", "Users", mapped to DifAi. Upgrades existing FirmsView / FirmDetailView / Firm360Cards / UsersView; no rewrite.

## Purpose
- One list of every firm with its plan stage, usage and health, filterable and exportable, so the owner can see who is active, who is quiet and who is about to lapse.
- Firm detail gathers everything about one firm on one page.

## Architecture
### Plan stage (one rule everywhere)
- Derived from the **same code that decides access** (billing.service / plan resolution), never from a raw column. Fixes the spec's bug where payers still showed "trial".
- Stages: **Paying** (self-serve Razorpay), **Custom · paid**, **Free** (complimentary custom, price 0), **Ending soon** (≤7 days), **Lapsed**, **Internal** (D8), **Suspended**, **Deleted**.

### `/admin/firms`
- Left filter rail with counts: search (firm, owner, email, city, phone) · Status · Plan stage · Health (Active / New this week / Quiet 7+ days) · Bar verification · Clear filters.
- List bar: "N firms", sort (last active, newest, most matters, ending soonest, A–Z), **Export CSV** (filtered rows).
- Columns: Firm (initials, name, Suspended/Deleted/Verified outline pills, owner · email · seats used/total) · Plan stage · Matters (count) · Drafts·7d · Hearings·7d · AI credits·30d (ink bar + %, bold ≥80 %) · Last active · Health · actions (View, Suspend/Activate, Delete; confirm dialogs).
- Phone: stacked cards (existing `.tbl` behaviour). Refresh every 60 s.
- Existing "Create a firm" button becomes "Onboard client" (admin-onboard-client wizard) + "Setup link" (C1).

### `/admin/firms/:id` (keep existing Firm 360 cards; add)
- Header: name, status, plan stage, created, owner email, contact, city/state, GSTIN, PAN ("Not set").
- **Usage tiles:** matters, drafts·7d, hearings tracked, AI credits used of limit, land records fetched.
- **Renewal card:** period end, auto-renew or "Paid until · does not auto-renew", d7/d1/d0 reminders sent (plan_renewal_reminders) + "Send reminder now" (same slot as the job).
- **Events card:** last 12 audit_log rows for this firm (readable labels).
- **Members:** name, role, status, seats, last seen.
- **Internal flag toggle** (D8, audited `firm.internal`): excluded from MRR, renewals and retention.
- **Privacy rule (D2):** counts only. No client names, matter titles or document names of a firm, ever, on any admin screen (advocate–client confidentiality; matches "no user data in checks").

### `/admin/users`
- Existing view + filters (role, status, bar verification, last seen), CSV export, consent version agreed, link to firm.

### API
- `GET /admin/firms` returns the directory rows in one query (≤ 1,000 firms; filter/sort client-side as the spec does). Counts per firm from aggregates, not row lists.
- `GET /admin/firms/:id` adds usage, renewal, events, members blocks; each block fails alone (null + "Couldn't load this part").
- `PATCH /admin/firms/:id/internal` `{internal: boolean}`; `POST /admin/firms/:id/renewal-reminder`.
- All ids via `idParam`.

### Data
- Migration (additive): `firms.is_internal boolean not null default false`.

## Impact map
- FirmsView.tsx, FirmDetailView.tsx, Firm360Cards.tsx, UsersView.tsx, admin.routes.ts, admin.service.ts, firm-admin.service.ts, billing.service (plan resolution, read only), renewal reminder job (plan_renewal_reminders, Wasi template), revenue queries (must honour `is_internal`), Overview (F15) reuses the same rows.
- Suspend/delete already lock users: keep that behaviour; delete must stay blocked while a live Razorpay subscription exists (check current code; add if missing).

## Edge cases and failure modes
- Firm with no owner (console-made, never signed in) → owner shown as "Not signed in yet".
- Manual reminder when the job already sent that slot → "Already sent today" (ON CONFLICT on firm_id, period_end, kind).
- Delete with a live subscription → 409 "Cancel it in Razorpay first".
- 1,000+ firms → server paging (cap noted, not silent).
- CSV includes only what the table shows (no client data).

## Acceptance criteria
- Filters show correct counts; CSV matches the filtered rows.
- A Razorpay-paying firm shows "Paying" (not trial); a complimentary custom plan shows "Free"; internal firms are excluded from MRR.
- Firm detail never renders a client or matter name (test asserts the API response has no such fields).
- Manual renewal reminder sends once per slot and is audited.
