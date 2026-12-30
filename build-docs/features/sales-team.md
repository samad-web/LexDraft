# Sales team: own login and dashboard (Phase 1 + Phase 2)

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

## Phase 2 (owner 2026-12-30: "Start building Phase 2")

Migration `0172_sales_team_p2.sql`; contract in the Phase 2 section of
`packages/types/src/sales-team.ts`; routers `routes/sales-{chat,calendar,visits,numbers}.routes.ts`
mounted inside `/api/sales` with the same wrapper (`routes/sales-kit.ts`) and scoping.

- **Chat** (`services/sales-team/chat.ts`, web `sales/chat/`). One Team room and
  two-person chats between anyone on the team. A direct chat is open only to
  its two people (managers and the owner get 404 too). "About a deal" links are
  shown only to people who can see that lead, otherwise null. 30 messages a minute.
  Live over the sales stream (`chat.message`, `chat.read`); phone push for
  direct messages only, at most one per thread per minute, no bell row.
- **Availability and calendar** (`hours.ts`, `availability.ts`, `calendar.ts`,
  web `sales/calendar/`). Each person's hours (null = company Mon-Sat
  10:00-19:00 IST) and time off (max 90 days). Booking a meeting for someone who
  is off or outside their hours gives 409 `rep_away` unless `allowAway`.
  Round-robin and demo picks skip people who are off or outside their hours, then
  prefer the lead's city and language (setting `matchCityLanguage`, on). When
  nobody is working now, the lead goes to whoever starts first next; it waits
  only when no rep is available at all. The accept clock runs on the assignee's own
  hours. Public demo slots: one per working staff member at that time; when
  nobody works then, capacity falls back to 1 (the owner, with Google busy times).
- **Visits and meeting buttons** (`visits.ts`, web `sales/visits/`). On my way
  (optionally tells the lead on WhatsApp), Check in (the phone's location, taken
  once when pressed, distance to the map pin when the map link has coordinates,
  managers alerted and the card warns when more than 1 km away), Check out (opens
  the meeting form; a checked-out meeting counts as "form missing" until it is
  saved, like an ended one). Send confirmation (office visits only, before the
  start; video and phone demos get the booker's own confirmation), Send reminder
  (20 minutes before to 5 minutes after the start, any mode), Introduce
  yourself. No pre-meeting buttons after check-in. One send per button per lead
  per 10 minutes. Missed list: visits without check-in.
- **Templates** (`services/sales/templates-sales-team.ts`, seed key `sales_team`):
  visit_confirmed, meeting_reminder, visit_on_my_way, rep_changed, each with a
  Tamil copy (`_ta`, `crm_message_templates.language` 'ta'). All UTILITY. Sent only
  once approved by Meta (in simulated mode too), and the buttons say "Waiting for
  WhatsApp approval" until then (readiness is per copy, `{ en, ta }`; a Tamil
  lead gets the Tamil copy when it can go, else the English one). Submit with
  `node dist/scripts/nurture-v2-submit.js --keys <keys>` (a plain run never picks them).
  All 8 were submitted 2026-12-30 (pending Meta). Meta's words-per-variable rule
  (error 2388293 "Params Words Ratio Exceeds Limit"; Wasi: "21 words, needs at least
  23" for 3 variables) refused the first wording of three: visit_confirmed now has
  no {{rep}} (3 variables), and the Tamil on-my-way has more words. Tamil needs more
  words than it looks. Wasi's `details` are now part of the error text.
- **Numbers** (`numbers.ts`, web `sales/numbers/`): per person and team for a
  period (IST days); definitions in the header of numbers.ts. Reps see only
  their own. Person page `/sales/me` and `/sales/team/:id` (managers).
- **Morning email** (`morning.ts`, job `sales.morning`, 08:30 IST Mon-Sat):
  each person's day; managers also get the team. Once per person per day
  (`sales_morning_sent`), retried 3 times 5 minutes apart on failure, skipped
  after 10:00. Not sent to people who are off today, on a day they don't work,
  who turned it off, or (reps) who have nothing that day. Setting `morningEmail`.
- `/sales/*` sends `X-Robots-Tag: noindex` and is disallowed in robots.txt.

Not in Phase 2: iPhone push (waits for app v1.1), the Tamil copy of
demo_keep_open (needs the flow to accept Tamil replies).
