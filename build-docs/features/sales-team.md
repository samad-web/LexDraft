# Sales team: own login and dashboard (Phase 1)

Owner, 2026-12-29: leads and clients are now handled by a sales team. Staff get
their own login and a sales-only dashboard. They must never get superadmin
access. The plan the owner approved is in
https://claude.ai/artifact/QAkmH4x11PRqy8MDTRH9ES, with all of Claude's
recommendations taken ("Go ahead with your recommendations, build Phase 1";
"it should be mobile friendly").

## Decisions (owner approved the recommendations)

| Question | Decision |
|---|---|
| Accept time | 10 working minutes (10:00–19:00 Mon–Sat IST). Not accepted → back to the manager, Unassigned lane, alert. Never passed rep to rep. |
| Two-step login | Authenticator app (TOTP), required from the first sign-in: no 14-day grace for staff. |
| Phone numbers | Masked in every list (+91 98•••••210). Full number only on the rep's own lead via "Reveal / Call", each reveal logged. |
| Night / Sunday leads | Wait for working hours; the 10-minute clock starts at 10:00. |
| In-person demos | Only where a rep lives (rep's city); otherwise video or phone. Phase 1: the booker picks a rep by availability; the mode is chosen when the meeting is set. |
| Firm trials | 7 days, manager approves (Phase 1: rep asks through the outcome form "trial requested"; approval stays manual). |
| Payment at the meeting | Razorpay link only. No cash, no personal UPI. |
| Export | Owner only, from /admin. Reps and managers: none. |

## Who is who

- `users.sales_role` = `rep` | `manager` (migration 0170). Staff have `firm_id`
  null, `is_superadmin` false (a check constraint enforces both), `role` text
  `'Sales'`, `role_id` null. `sales_staff` holds phone, city, languages,
  availability, invite state, `removed_at`.
- Superadmins may also open /sales; they count as `owner` (manager rights).
- Session token carries `salesRole`; lifetime 12 h (`SALES_TOKEN_TTL`).

## The access rule (deny by default)

- `requireAuth` refuses a sales session on every path except
  `SALES_ALLOWED_PATH` (middleware/auth.ts): `/api/sales/*`, `/api/auth/*`,
  `/api/me/mfa/*`, `GET /api/me`, `/api/notifications/push/*`. That uses the
  token claim, so it holds when the database is down. Any route added later is
  closed to staff automatically.
- `completeSignIn` refuses staff on every sign-in except `/api/auth/sales/sign-in`
  (password, Google, Apple, later methods all end there).
- `/api/sales/*` = `requireAuth` + `requireSalesAccess`: re-reads the account
  (never the token alone), 503 on a database error, two-step login required,
  sets `req.salesViewer = { id, role: 'rep' | 'manager' | 'owner' }`.
- Scoping is on the server: a rep's queries always add `assigned_to_id = me`;
  another lead's id answers 404. Never mount `adminSalesRouter` for staff;
  the `/api/sales` router is separate and narrow.
- Owner-only, never in /api/sales: templates (edit), rules, flows, send mode,
  reply router, lead delete, export, bulk sends, flow start/stop.

## Data (migration 0170)

- `crm_leads`: `assigned_at`, `accepted_at`, `accept_due_at`.
- `crm_lead_assignments`: every hand-over (manual, round_robin, accepted,
  returned, accept_timeout, staff_removed, demo_booking).
- `crm_meetings`: lead, rep, mode (VISIT/VIDEO/PHONE/WHATSAPP/EVENT), start,
  duration, address/map/join link, status, outcome (the after-meeting form,
  jsonb), `rep_alerted_at`. One SCHEDULED meeting per rep per start time.
- `demo_requests`: the company-wide one-booking-per-slot index is dropped; the
  booking service counts bookings at that time against free reps under an
  advisory lock (capacity 1 when there are no staff, as before).
- `crm_notifications`: `kind`, `meeting_id`, `ack_required`, `acked_at`.
- `platform_settings.sales_team` = `{ roundRobin: false, acceptMinutes: 10 }`.

## Alerts

`services/sales-team/alerts.ts` is the only way to alert staff:
`alertSales(userIds, { kind, title, body, leadId, meetingId, ackRequired })`,
`publishSales(userIds, event)`, `salesManagerIds()` (managers, else
superadmins). Channels: notification row + live SSE event (`GET
/api/sales/stream`) + phone push (web + Android; iPhone after app v1.1) +
email for `assigned` and `accept_timeout`.

| Kind | To | Ack |
|---|---|---|
| assigned | the rep | Accept (or Return with a reason) |
| accept_timeout | managers | — |
| returned | managers | — |
| meeting_soon | the rep, 15 min before (60 for VISIT) | — |
| lead_replied | the assignee (else managers) | — |
| task_overdue | the assignee | — |

## Contract

`packages/types/src/sales-team.ts` (exported from `@lexdraft/types`).

## Phase 2 (not now)

Manager–rep chat, team calendar + availability hours, per-rep numbers, visit
check-in with location, city/language round-robin, 8:30 digest, new Meta
templates (visit confirmation, 15 min, on my way, rep changed, keep file
open) and Tamil versions, iPhone push.
