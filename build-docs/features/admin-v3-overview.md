# Feature: Admin v3 — Overview + AI usage (G1, built last)

Status: **PLAN — awaiting owner approval (2026-12-04).** Spec "Overview" + "AI usage", mapped to DifAi. Replaces AdminDashboardView + BusinessOverview + ActivationFunnel layout; reuses their queries.

## Purpose
- The owner's home: money, firms, AI, leads, usage, activity, health — one request, live.

## Architecture
### `/admin` (refresh 30 s, "Live · updated 12 s ago")
- PageHeader: greeting (Source Serif) + IST date; actions: refresh, "Announcement", "Setup link" (primary).
- **Six tiles** (click → breakdown dialog): **MRR** (incl. GST / GST / excl. GST, by plan) · **ARR** · **Paying firms** · **Custom plans** (paid / free) · **Credits sold 30 d** (Brief Packs) · **Ending in 7 days**.
- **Income, 12 months** (ink bars, incl. GST; IST months, empty months = 0) + small figures: income 30 d, all time, failed payments 30 d (bold if > 0), unpaid checkouts, ARPA; revenue by plan.
- **Firms table** (top 50 by last active; "All firms →"): firm, plan stage, matters, drafts·7d, hearings·7d, AI credits·30d bar, last active, health.
- **AI card:** calls, cost (₹), success %, most used feature, top 3 firms with "80 %+"/"Over" pills → AI usage.
- **Latest leads (5)** → Leads. **Sign-up funnel** (existing). **Usage 7 d** (counts only: drafts, hearings synced, eCourts cases, land records, review copies, active advocates). **Activity 30 d** (12 rows: new firms, onboarding submitted/approved, payments, leads).
- Red buttons only for mandatory items: "Approve N clients", "N reminders not sent", "N erasure requests overdue", "eCourts sync failed".
- Each block fails alone ("Couldn't load this part"); a block has a 3 s timeout so one slow query can't stall the page (fixes spec).
- Only computes blocks it renders (spec computed 6 unused).

### `/admin/ai-usage` (existing + spec additions)
- Keep spend guard, per-user caps, by-user table. Add: by feature (drafting, redraft, matter chat, translation, contract review…), by model (Claude only), 30-day trend, top firms with quota bar, **spikes** (firm ≥50 calls in 24 h and ≥5× the previous 24 h).

### API
- `GET /admin/overview` → `{generated_at, money, monthly, by_plan, firms, ai, leads, funnel, usage, activity, alerts}`; each block wrapped (null on error, logged).
- `GET /admin/ai-usage/{by-feature,trend,top-firms,spikes}`.
- MRR/ARR from the single shared function (C3). Excludes internal firms and test payments.

## Impact map
- firm360Service.overview/activation, admin.service stats, ai usage tables, billing tables, sales leads (D1), onboarding (C1), reminders (C3), compliance (F2), health (F1). Built last because it reads all of them.

## Edge cases and failure modes
- Zero data (fresh DB) → empty states, no NaN.
- Clock/timezone → all buckets IST.
- Superadmin on a phone → tiles 2 per row, firms table as stacked cards.

## Acceptance criteria
- MRR equals Subscriptions MRR; internal firms and test payments excluded (tests).
- Killing one block's query shows "Couldn't load this part" only there.
- Spike detection flags a seeded 5× firm and not a 4× one.
- No client/matter names anywhere in the response (test).
