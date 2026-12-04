# Feature: Admin v3 — Subscriptions + Reminders (C3)

Status: **PLAN — awaiting owner approval (2026-12-04).** Spec "Subscriptions", "Billing", "Reminders", mapped to DifAi. DifAi has no trials, so "trial reminders" become **plan renewal reminders** (d7/d1/d0, LIVE since 0116).

## Purpose
- See every paying or custom plan, what renews when, what failed, and which renewal reminders went out on which channel; fill gaps by hand.

## Architecture
### `/admin/subscriptions`
- Tiles (click → breakdown dialog): Active self-serve · Custom paid · Free · Ending in 7 days · Failed payments 30 d · Lapsed 30 d.
- Table: firm, plan, amount (₹ incl./excl. GST), cycle, period end, auto-renew yes/no, last payment, status; link to firm.
- "Plans ending soon" list (custom plans end on a date and lock access) with "Extend" (existing Firm 360 extend).
- Red button only for "N failed payments to follow up".

### `/admin/billing` (existing BillingView)
- Keep GST invoices + WhatsApp resend. Add filters (month, kind: plan / Brief Pack / custom) and CSV.
- Refunds: **not** in the console (D7) — done in the Razorpay dashboard; the webhook already records them.

### `/admin/reminders`
- States the schedule (from the job's own constants, not retyped text).
- Banner (red button) "N reminders due and not sent".
- One card per firm whose period ends within 7 days or ended today: firm, owner WhatsApp, plan, days left (bold ≤3), next charge; buttons **WhatsApp** (Wasi template, existing) and **Copy wa.me message**; status line ("Sent d7 on 1 Dec", "Due today, not sent", "Nothing further").
- History (latest 20) from `plan_renewal_reminders`.
- Manual send claims the same `(firm_id, period_end, kind)` row as the job → can't double-send.

### API (superadmin)
- `GET /admin/subscriptions`, `GET /admin/reminders`, `POST /admin/firms/:id/renewal-reminder {kind}` (shared with C2), audited `firm.renewal_reminder`.

## Impact map
- billing.service, Razorpay webhook tables (billing_events, subscription_invoices), plan_renewal_reminders + renewal job (Wasi template), custom plans (end dates), credits ledger (Brief Packs), Firm 360 extend, Overview MRR (one MRR definition shared — fixes spec's two-definitions bug).

## Edge cases and failure modes
- Wasi down / template rejected → send returns the error, row not written, button stays.
- Owner without WhatsApp → button disabled with reason.
- Complimentary plan → no amount, no "next charge"; reminder still sent before access ends.
- Test payments (test@ / ananth@ accounts) → excluded from revenue the same way the existing revenue code does (check, don't invent a new rule).

## Acceptance criteria
- MRR on Subscriptions equals MRR on Overview (one shared function, test).
- A manual d1 reminder after the job sent d1 → "Already sent".
- Ending-soon list matches firms whose period ends ≤7 days.
