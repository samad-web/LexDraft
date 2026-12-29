# Feature: Admin numbers you can trust (admin accuracy)

Status: **built 2026-12-29 (branch fix/admin-accuracy, migration 0162), not deployed.**

## Purpose
The owner wants every number on `/admin` right "to 99.99%", as a businessman would judge it. A review on live data found the owner's own accounts, App Store / Play review accounts, a developer test email and a sample firm counted as real sign-ups, leads to call and "paid"; leads who wrote in and got no reply counted as "contacted"; four definitions of "Free accounts"; a visit → paying funnel whose steps were different people (over 100%); and more. This fixes them.

## One rule for internal / test accounts
`apps/api/src/lib/internal-accounts.ts` is the only place the rule lives. An account is internal when ANY of these is true:
- the user is a superadmin, or the firm has a superadmin member;
- any member's email is on `BILLING_TEST_EMAILS` or `SIGNUP_TEST_EMAILS` (server env);
- any member's phone is on `SIGNUP_TEST_PHONES` (compared on the last 10 digits);
- `firms.is_demo` (sample / demo firm);
- `firms.internal` (marked by hand on the firm page).

SQL fragments: `internalFirm(sql, 'f')`, `internalUser(sql, 'u')`, `internalLead(sql, 'l')` (linked user or firm internal, or the lead's own email / phone, or its demo booking's email on the list), `internalContact(sql, email, phone)` (demo requests), `internalFirmReason`, `paidNowReal` (PAID_NOW minus internal). `isInternalAccount()` is the same rule in code.

Used by every admin count: Overview (all buckets, call list, response time, leads, sign-up channels), analytics (visitors, sign-ups, leads, demos, first payments, revenue, DAU / WAU / MAU, live users), plan table / MRR, platform stats (firms, users, matters, MRR), Billing summary (paying, MRR, renewal due, ended, trials ending, follow up, payments to review, sign-ups by plan), the billing ledger counts and money totals, the weekly sign-up funnel, the Free accounts page count.

Free accounts given by DifAi (complimentary) are **not** internal: they are real users and stay in user / activity counts, but are left out of "sign-ups" and channel conversion (they did not come through marketing).

### The switch
Firm page → **Internal / test account: left out of all dashboard numbers** (`PATCH /api/admin/firms/:id/internal {internal}`; superadmin, strict body, audited `firm.internal` with the value before). Stores `firms.internal`, `internal_marked_by`, `internal_marked_at`. A firm already internal by the rule says so ("Already left out automatically: …"); the switch cannot count it back in. The Firms list shows an **INTERNAL** badge (with the reason as a tooltip) and a **Hide internal** filter that is on by default; the Sales leads list and the billing ledger badge internal rows too. Migration 0162 marks nothing: the owner decides.

## Other definitions
- **Contacted** = a person at DifAi called (a call that reached them) or messaged them. An inbound WhatsApp message now sets only `last_inbound_at`. The no-response automation reads `coalesce(greatest(last_contact_at, last_inbound_at), created_at)`, so it behaves as before and its dedupe key keeps the same value. 0162 repairs stored rows from `crm_activities` (CALL not "No answer / Busy / Wrong number"; MESSAGE by a user or "WhatsApp sent from a phone", incl. flow manual steps), keeping a value within a minute of that activity as it is; otherwise null.
- **Free accounts** = `FREE_NOW` (lib/paid-now.ts): complimentary, firm active, end date not passed, not ended by hand. One number on the Overview tile and bucket, Billing, the plan table and the Free accounts page. A ₹0 plan that is not complimentary (e.g. a ₹1 test-code plan) is not a free account.
- **Plans ending in 7 days** = PAID_NOW (like Billing "Renewal due"); free accounts ending in 14 days are a separate labelled line in the same card, not in its count.
- **Paid** (analytics, call list, ledger "Payment" step, weekly funnel) = a real payment: not provider `test`, more than ₹1 (ledger / analytics), not an internal firm.
- **Collected / GST / Total** leave out internal firms' invoices; the amount left out is shown under the tiles so the totals still match the GST invoice register.
- **Refunds** are not recorded in DifAi: the tile says "Not tracked" and points to the Razorpay dashboard.
- **Visit → paying funnel** is one cohort: people who signed up in the period, then how many of them booked a demo (same email, or their lead came from the demo form), paid and made a first AI draft, each as a share of the sign-ups. Visitors and "opened the sign-up page" are context numbers. The sign-up rate is shown as "sign-ups per 100 visitors", "100+" when there are more sign-ups than tracked visitors.
- **Weekly sign-up funnel**: "First draft" and "Active week 2" count AI drafting (`ai_token_usage`, feature `drafting`) as well as saved drafts.
- **Lead response time, within 24 h** = share of the leads at least 24 hours old; labelled "first call or message by a person".
- **Matters** = not deleted, real customers' firms (also the per-firm count on the Firms list).
- **Firms list MRR** shows only when the firm is paying now (PAID_NOW); new filter **Paying now**.
- **Days since sign-up** on the call list are India calendar days ("Yesterday" = the IST day before).

## Also fixed
- "Make free" on a firm whose trial had ended left it locked (`plan_status 'trial'`, `trial_ends_at` in the past). It now also sets the free launch clock (trial to FREE_PLAN_ENDS_AT, never shortened), `free_launch = true`, unless a status is set explicitly.
- The plan form sends the renewal date only when it was changed; the server keeps the stored value when the same day comes back and saves a new day as the end of that day in India. (`firms.renews_at` is a `date` column.)
- A ₹0 custom plan given after an earlier free account had ended kept the old end mark; it is now cleared (code + 0162 for stored rows).
- Lists counted in the browser from capped results say so: Users (newest 500), Demo requests (newest 200), Tasks (first 300). "Won (paid)" says "all time" (the board shows 30 days).
