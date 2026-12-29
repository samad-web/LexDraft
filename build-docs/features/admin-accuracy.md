# Feature: Admin numbers you can trust (admin accuracy)

Status: **built 2026-12-29 (branch fix/admin-accuracy, migration 0162), part 2 (owner view) and fix round 2 built 2026-12-30, not deployed.**

## Purpose
The owner wants every number on `/admin` right "to 99.99%", as a businessman would judge it. A review on live data found the owner's own accounts, App Store / Play review accounts, a developer test email and a sample firm counted as real sign-ups, leads to call and "paid"; leads who wrote in and got no reply counted as "contacted"; four definitions of "Free accounts"; a visit → paying funnel whose steps were different people (over 100%); and more. This fixes them.

## One rule for internal / test accounts
`apps/api/src/lib/internal-accounts.ts` is the only place the rule lives. An account is internal when ANY of these is true:
- the user is a superadmin, or the firm has a superadmin member;
- any member's email is on `BILLING_TEST_EMAILS` or `SIGNUP_TEST_EMAILS` (server env);
- any member's phone is on `SIGNUP_TEST_PHONES` (compared on the last 10 digits);
- `firms.is_demo` (sample / demo firm);
- `firms.internal` (marked by hand on the firm page);
- any member's email is at a company domain: `difai.in` or `sirahdigital.in`, sub-domains included (`COMPANY_DOMAINS`; `notdifai.in` is not one);
- the user is DifAi sales staff (`users.sales_role` is set, migration 0170; `firm_id` is null). They are listed on the Users page with a **DifAi sales team** badge and never count in user totals, sign-ups, active users or the call list.

SQL fragments: `internalFirm(sql, 'f')`, `internalUser(sql, 'u')`, `internalLead(sql, 'l')` (marked by hand, linked user or firm internal, the lead's own email / phone on the lists or at a company domain, or booked through an internal demo), `internalDemo(sql, 'd')` (marked by hand, or its email / phone is on the lists or at a company domain), `internalContact(sql, email, phone)`, the reason fragments `internalFirmReason` / `internalUserReason` / `internalLeadReason` / `internalDemoReason`, `paidNowReal` (PAID_NOW minus internal), `realMoney` and `realPlanPayment` (below). `isInternalAccount()` is the same rule in code.

Used by every admin count: Overview (all buckets, call list, response time, leads, sign-up channels), analytics (visitors, sign-ups, leads, demos, first payments, revenue, DAU / WAU / MAU, live users), plan table / MRR, platform stats (firms, users, matters, MRR), Billing summary (paying, MRR, renewal due, ended, trials ending, follow up, payments to review, sign-ups by plan), the billing ledger counts and money totals, the weekly sign-up funnel, the Free accounts page count.

Also: the Sales board and the Leads list (cards, column counts, the list total and chips), the Sales tasks bucket, the Demos bucket and the analytics demo count, the AI usage page.

Free accounts given by DifAi (complimentary) are **not** internal: they are real users and stay in user / activity counts, but are left out of "sign-ups" and channel conversion (they did not come through marketing).

### The switch
Firm page → **Internal / test account: left out of all dashboard numbers** (`PATCH /api/admin/firms/:id/internal {internal}`; superadmin, strict body, audited `firm.internal` with the value before). Stores `firms.internal`, `internal_marked_by`, `internal_marked_at`. A firm already internal by the rule says so ("Already left out automatically: …"); the switch cannot count it back in. The Firms list shows an **INTERNAL** badge (with the reason as a tooltip) and a **Hide internal** filter that is on by default; the Sales leads list and the billing ledger badge internal rows too. Migration 0162 marks nothing: the owner decides. Marking a firm that pays now asks to confirm first (its MRR leaves every total).

**Leads and demo bookings** have the same switch (migration 0162 part 4: `crm_leads.internal` / `demo_requests.internal`, with `internal_marked_by` / `internal_marked_at`): lead panel → **Internal / test lead** (`PATCH /api/admin/sales/leads/:id/internal`, audited `lead.internal`), Demo requests → **Mark internal** (`PATCH /api/admin/demo-requests/:id/internal`, audited `demo.internal`, target type `demo_request`). Both superadmin only, strict body `{internal}`. Internal rows are hidden by default on the Leads list, the board and Demo requests, with a **Show internal** toggle; shown rows carry an **Internal** badge with the reason (marked / account / company email / test list / demo).

## Other definitions
- **Leads nobody has contacted** (`lib/sales/person-contact.ts`, `leadNotContacted`) = an OPEN lead (any open stage, PLAN_CHOSEN included), created more than 24 hours ago, with `last_contact_at` null, not internal. One rule for the Overview bucket and its items, the response-time "waiting" figure, the call list's "Never contacted" figure and the Leads list `?contact=none` (the bucket's "See all" opens it). The call list itself is the "Not paid yet" set; its "never contacted" counts those of them whose latest lead matches this rule (a sign-up with no lead is not counted).
- **Contact by a person** (`personContactActivity`) = a CALL whose title is not "Call: No answer / Busy / cut the call / Wrong number" (derived from `CALL_OUTCOMES`), or a MESSAGE by a user or "WhatsApp sent from a phone…". Used by the lead response time and by the 0162 repair.
- **Contacted** = a person at DifAi called (a call that reached them) or messaged them. An inbound WhatsApp message now sets only `last_inbound_at`. The no-response automation reads `coalesce(greatest(last_contact_at, last_inbound_at), created_at)`, so it behaves as before and its dedupe key keeps the same value. 0162 repairs stored rows from `crm_activities` (CALL not "No answer / Busy / Wrong number"; MESSAGE by a user or "WhatsApp sent from a phone", incl. flow manual steps), keeping a value within a minute of that activity as it is; otherwise null.
- **Free accounts** = `FREE_NOW` (lib/paid-now.ts): complimentary, firm active, end date not passed, not ended by hand. One number on the Overview tile and bucket, Billing, the plan table and the Free accounts page. A ₹0 plan that is not complimentary (e.g. a ₹1 test-code plan) is not a free account.
- **Plans ending in 7 days** = PAID_NOW (like Billing "Renewal due"); free accounts ending in 14 days are a separate labelled line in the same card, not in its count.
- **Paid** = one helper, `realPlanPayment(sql, 'e', 'f')`: a plan payment (`subscription_active`, `renewed`, `plan_changed`) with real money (`realMoney`: provider not `test`, more than ₹1) by a firm that is not internal. Used by analytics (has paid, first payments), the weekly funnel "Paid" and the firm page activation; the ledger uses `realMoney` for its "Payment" step.
- **Not paid yet (90 days)** = real firms (not internal, with a user) that signed up in the last 90 days whose one status is Never paid, Trial, Trial ended or Payment failed (`NOT_PAID_STATUSES`). Free accounts and paying firms are out. The Overview tile shows a breakdown ("3 never paid · 1 trial running · 1 payment failed") and opens Firms with `?status=unpaid,trial,trial_ended,past_due&days=90`; the call list uses the same set.
- **Collected / GST / Total** leave out internal firms' invoices; the amount left out is shown under the tiles so the totals still match the GST invoice register.
- **Refunds** are not recorded in DifAi: the tile says "Not tracked" and points to the Razorpay dashboard.
- **Visit → paying funnel** is one cohort: people who signed up in the period, then how many of them booked a demo (same email, or their lead came from the demo form), paid and made a first AI draft, each as a share of the sign-ups. Visitors and "opened the sign-up page" are context numbers. The sign-up rate is shown as "sign-ups per 100 visitors", "100+" when there are more sign-ups than tracked visitors.
- **Weekly sign-up funnel**: "First draft" and "Active week 2" count AI drafting (`ai_token_usage`, feature `drafting`) as well as saved drafts.
- **Lead response time, within 24 h** = share of the leads at least 24 hours old; labelled "first call or message by a person".
- **Matters** = not deleted, real customers' firms (also the per-firm count on the Firms list).
- **Firms list MRR** shows only when the firm is paying now (PAID_NOW); new filter **Paying now**.
- **Days since sign-up** on the call list are India calendar days ("Yesterday" = the IST day before).
- **"Today"** is the India day everywhere in the admin (web `istToday()` / `istDayOf()`): date pickers, plan form defaults, CSV file names, the AI usage chart (IST days), "New leads in 7 days" (`l.created_at >= ` the start of the IST day 6 days ago). Today's point on a trend chart is marked "partial".

## Also fixed
- "Make free" on a firm whose trial had ended left it locked (`plan_status 'trial'`, `trial_ends_at` in the past). It now also sets the free launch clock (trial to FREE_PLAN_ENDS_AT, never shortened), `free_launch = true`, unless a status is set explicitly.
- The plan form sends the renewal date only when it was changed; the server keeps the stored value when the same day comes back and saves a new day as the end of that day in India. (`firms.renews_at` is a `date` column.)
- A ₹0 custom plan given after an earlier free account had ended kept the old end mark; it is now cleared (code + 0162 for stored rows).
- Lists counted in the browser from capped results say so: Users (newest 500), Demo requests (newest 200), Tasks (first 300). "Won (paid)" says "all time" (the board shows 30 days).

## Part 2: the owner's view (2026-12-30)
- **One status per firm** (`apps/api/src/lib/firm-status.ts`, `firmCustomerStatus`), worked out on the API from the same rules (PAID_NOW / FREE_NOW / internal), checked in this order: Internal → No users → Suspended → Free account → Payment failed / past due → Paying → Free launch plan → Trial (a real trial, longer than 24 h from onboarding; the 30-minute payment window is not a trial) / Trial ended → Plan ended / Cancelled / Free account ended → Never paid. A free account whose note is 30 characters or less shows it: "Free account · Partner account" (Firms list, firm page, Free accounts page).
- **Firms with no users** (no member left) show "No users" and are left out of firm totals: platform stats, the plan table and the Overview firm tile, each with a note saying how many were left out. MRR is still summed over every paying firm.
- **Firms list**: owner (first Firm Admin, else first member), status chips with counts (`?status=`), a search box (firm, owner name / email / phone), the sign-up day, MRR only when paying.
- **Firm page**: a Customer summary first (status, plan, monthly revenue, paid in total ex-GST, next renewal, came from, AI drafts, last active, call / WhatsApp / lead), then Plan & billing (read-only facts; changes go through **Change plan**). The old manual form is under **Advanced (manual correction)** with a warning.
- **Date-only fields** (`firms.renews_at` is a `date`) are sent as "YYYY-MM-DD" and shown as the day only, never "5:30 am" (`lib/date-only.ts`, web `fmtAdminDay` / `fmtWhenDay`). Timestamps that mean a day (free account end) use their India day.
- **Overview order**: Business today (6 tiles) → Needs you today (to-do cards + the newest 5 to call) → Where people come from (top 5 channels, link to Traffic & sources) → Revenue & plans → Leads → Activity → Recent admin activity. The Land Records switch moved to Configuration → Feature switches.
- **Money words**: open leads = expected monthly value (not revenue); Lost = lost potential value; Won = lead values, not MRR; "First payments in period" is ex-GST and not comparable with MRR; Billing shows one amount column incl. GST; the firm billing timeline shows the payment page amount incl. GST too.
- **Errors bucket** counts server faults only (status 500+, no status, or a background job); the Error log opens on Server faults.
- **Firm status labels**: "Never paid" (was "Signed up, not paid"), "Payment failed" (was "Past due"); the billing ledger says "Payment failed · renewal on hold".
- **Came from** reads "Meta ads · awareness_dec2026" (short channel · campaign), "Google search", "Direct"; the raw values are in a tooltip.


## Fix round 2 (2026-12-30)
- **Last active** (`lib/last-active.ts`) = the latest of `users.last_seen_at`, the user's last AI use (`ai_token_usage`) and their last `user_activity_days` day (midnight IST of that day); the firm's is the same over its members; null when nothing is recorded. Used by the firm page, the Users list and the Free accounts page. Tracking of sign-ins started on `ACTIVITY_TRACKING_SINCE` (2026-12-29); earlier days read AI use only, and the Overview says so.
- **DAU / WAU / MAU and active-by-day** count a person active on an IST day when they have a `user_activity_days` row OR used AI that day (`ai_token_usage`, IST day).
- **AI drafts** (firm page) = the larger of saved drafts and AI drafting runs (`ai_token_usage` feature `drafting`), so a firm that drafts without saving is not shown as 0.
- **Sign-up rate** is "—" (with "tracking started <day>") when visitor tracking started after the period began; otherwise it is tracked sign-ups (those with a visitor id seen in the visits) per 100 visitors, also per channel.
- **AI usage** leaves internal users and firms out by default, with **Include internal** and a note of how much was left out; one firm's page shows all its members.
- **Billing ledger**: provider `test` or ₹0 payments read **Simulated (test)**, ₹1 ones **Test payment (₹1)**, with a Test badge and status `test`, never "Paid". Chip counts and the status filter use one `counted` rule (a paid kind needs real money; a sign-up row needs a real firm with users that is not a free account or free plan), so each chip equals its rows. Internal rows are hidden unless **Show internal** (`?internal=show`); `hiddenInternal` says how many. The Billing sign-up count matches the Overview's.
- **Sign-ups by plan** (Billing) = distinct firms by the plan they picked (`firms.selected_plan`), free accounts and free-plan firms left out; "none" = no plan picked yet. The footer counts add up.
- **Users list**: an Internal badge with the reason (superadmin / sales team / company email / test list / firm), the heading count says how many internal ones are in the list, the Plan column uses the firm's one status (Paying / Free account / Trial / Never paid…), the Active pill shows the account status, and a **Free accounts** filter.
- **Free accounts page**: India days for "ends", the note ("Partner account") once, an eyebrow above the title.
- **Recent admin activity** (Overview, firm page) uses the audit log's words and names (person, firm), never a raw id; the Audit log filter is a dropdown of actions.
- **Needs you today** leaves "Free accounts" out (it is a business number, the Overview tile); item lines use short dates ("Today 4:30 pm", "Yesterday", "27 Dec") and template names, not keys.
