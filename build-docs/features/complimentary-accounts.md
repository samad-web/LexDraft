# Feature: Free (complimentary) accounts from the admin

Status: **built 2026-12-29 (branch feat/admin-billing), not deployed.** Migration 0147.

## Purpose
- The owner sometimes gives DifAi free (bar association office bearers, pilots, referrals, friends of the firm).
- Until now this was the root script `/root/make-comp-account.js` on the server: nobody could see who had a free account, why, until when, or how much they used it, and nobody was reminded to follow up. Free firms looked like paying Advocate firms.
- Owner, 2026-12-29: "if you are giving any user a free account, that should also be a task for us".

## What it does
- **Page `/admin/complimentary` ("Free accounts")**:
    - tiles: free now, ending soon (14 days), open follow-up tasks (late ones), ended;
    - list: who (name, firm, email, WhatsApp), plan, AI credits used this month vs the monthly allowance, last active (`users.last_seen_at`), given when / by whom / why / asked by, end date, open follow-up tasks (tick to finish), actions **Extend**, **Credits**, **End**;
    - filters Free now / Ending soon / Ended / All, and a search.
- **"Give a free account"** form:
    - **New person**: name, email, WhatsApp number (optional), practice name (optional);
    - **Existing account**: search a user by name / email / phone and pick them (their firm is converted);
    - plan Advocate / Chambers / Firm; AI credits a month (default 100,000 = no real limit); free until a date or "no end date"; why (required); who asked (optional).
    - The admin never types or sees a password. A new account gets a random password nobody is told; the person sets their own with **Forgot password** on the sign-in page (code by email, or WhatsApp once their number is verified, forgot-password-whatsapp.md). A welcome email with those steps is sent (Google SMTP), and the page shows the same steps to copy into WhatsApp.

## Server
- `POST /admin/complimentary` — one transaction does exactly what the script did:
    - firm on the chosen plan at ₹0: `plan_status 'active'`, `free_plan false`, `selected_plan`, `plan_tier`, seats (at least the plan's), `mrr_inr 0`, `credit_allowance`, `renews_at` = the end date (end of that day, India time) or 10 years ahead;
    - owner `onboarded_at = now()` (never sent to the plan / payment page), `account_type`, role Solo Advocate (Advocate) or Managing Partner (Chambers / Firm);
    - `firms.complimentary = true` + `complimentary_granted_by / _granted_at / _note / _requested_by / _until`;
    - one `billing_events` row kind `complimentary`, ₹0, provider `manual`, `provider_ref = comp:<form key>` (a double submit gives one account: advisory lock on the key);
    - an `audit_log` row `firm.complimentary.grant` (inside the same transaction);
    - the sales lead: found by user, firm, then number and linked; made (source `REFERRAL` when someone asked, else `MANUAL`) when there is a number and no lead. **No `LEAD_CREATED` trigger**: the sign-up automations ask people to pay;
    - follow-up tasks in `crm_tasks` (assigned to the admin who gave it, linked to the lead and the firm): welcome call / check they can sign in (tomorrow), check usage (7 days), review (30 days, unless free access ends sooner), and "ends on …, extend or move to a paid plan" (7 days before the end date, never before tomorrow). They show in Sales → Tasks too ("Open firm" when there is no lead).
- `PATCH /admin/complimentary/:firmId` `{ until?, creditsPerMonth?, reason }` — extend / shorten / no end date, change credits. A new end date closes the old end task and makes a new one. Audited `firm.complimentary.update` (before / after). A lower credit number takes effect next month (credit service keeps the bigger grant until the month ends).
- `POST /admin/complimentary/:firmId/end` `{ reason }` — ends free access now: `complimentary false`, `complimentary_ended_at`, `renews_at = now()`, `credit_allowance null`; a ₹0 `complimentary_ended` billing event; open free-account tasks closed; audited `firm.complimentary.end`. On their next request the account is handled like any plan that ran out: an older free-launch account goes back to the free launch plan, anyone else is asked to pick a paid plan.
- `GET /admin/complimentary` — the list + summary.
- Errors: email already has an account (409 `email_taken`: use Existing account), firm paying now (`paying`: use Extend plan), already free (`already_free`), suspended firm, no active user.

## Never revenue
- `PAID_NOW` (now in `lib/paid-now.ts`) excludes `complimentary`: MRR, ARR, platform stats, Billing "Paying now".
- Overview plan mix: free accounts get their own row "Free account (given by DifAi)" with 0 paid / ₹0.
- Not in "Signed up, never paid", "Plan ends in 7 days", follow-up checkouts, or the activation funnel.
- Sales: a free firm never moves to "Plan chosen" (that stage asks them to pay).
- A real payment (Razorpay order or subscription) or a paid custom plan ends a free account (`complimentary false`, `complimentary_ended_at`). A ₹0 custom plan is a free account (billing kind `complimentary`).

## Migration 0147 (idempotent)
- `firms.complimentary` (+ granted_by / granted_at / note / requested_by / until / ended_at); billing kinds `complimentary`, `complimentary_ended`; `crm_tasks.firm_id`, `crm_tasks.ref_key` (unique when set).
- Backfill: firms with a ₹0 billing event noted "complimentary" and `mrr_inr 0` (what the script and ₹0 custom plans wrote; the first was 2026-12-28) become `complimentary`; a renewal more than 5 years away = no end date. Their ₹0 `subscription_active` / `plan_changed` events become `complimentary`, so they stop counting as payments. The backfilled firms get no tasks (make them by hand if wanted).

## Files
- API: `services/complimentary.service.ts`, `routes/admin-complimentary.routes.ts` (mounted in `routes/index.ts`), `lib/paid-now.ts`, edits in `billing.service.ts`, `firm360.service.ts`, `custom-plan.service.ts`, `sales/pipeline.service.ts`.
- Web: `admin/views/ComplimentaryView.tsx`, `admin/billing-queries.ts`, route in `App.tsx` (nav entry added separately).
- Types: `packages/types/src/admin-billing.ts`.
- Tests: `services/__tests__/complimentary.test.ts` (unit, faked SQL: one transaction, tasks, audit, no password), `complimentary.integration.test.ts` (real Postgres, incl. the backfill), `web admin/views/__tests__/complimentary-view.test.tsx`.

## Open for the owner
- Should the free account's lead move to a stage (e.g. a new "Free account" column) instead of staying where it is?
- Refunds are made in the Razorpay dashboard and are not recorded in DifAi yet.
