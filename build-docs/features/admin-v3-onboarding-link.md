# Feature: Admin v3 — Client onboarding link (C1)

Status: **PLAN — awaiting owner approval (2026-12-04).** Spec "Practice onboarding", mapped to DifAi. **Depends on admin-onboard-client.md** (wizard + `POST /admin/clients`, plan 2026-12-03, also awaiting approval). This feature is the "client fills it in" path; that one is the "we fill it in" path. Both end in the **same** create transaction (Decision D1).

## Purpose
- DifAi's team sends an advocate or firm a personal setup link. They fill six sections in their own time (autosave). We watch progress live and approve. Approval creates the firm, owner login, seats and plan in one go.
- Saves sales from typing PAN/GSTIN/letterhead details over the phone.

## Architecture
### Six sections (server-validated; the browser is never trusted)
| Key | Fields | Rules |
|---|---|---|
| `account` | name, email, WhatsApp, password | name ≥2; email valid + not already a DifAi account (409); phone `^\+?\d{10,13}$`; password = strong rule (lib/password.ts). Stored as a bcrypt hash only, never in section JSON. |
| `chambers` | chambers/firm name, city, state, courts practised, practice areas, years of practice | name ≥2; state from the app's state list; years 0–70; ≤20 practice areas |
| `enrolment` | Bar Council, enrolment number, optional certificate upload | upload goes to a server-chosen key under `onboarding/<id>/` (fixes spec gap: client never names the storage key); pdf/jpg/png ≤5 MB |
| `letterhead` | logo, address line, phone line for the letterhead | logo png/jpg/webp ≤400 KB, else dropped |
| `team` | advocates + munshis to invite (name, email/WhatsApp) | ≤ seats of the chosen plan; invites sent only after approval |
| `billing` | legal name, PAN, GSTIN (optional), address, pincode, state | PAN regex; GSTIN with the existing checksum; address ≥8 |

### Lifecycle
`invited → opened → in_progress → submitted → approved`; side states `changes` (sent back from submitted) and `cancelled`. `expired` is computed (expires_at < now and not approved/submitted/cancelled). Link lasts 7 days; "Extend 7 days".

### Approve (superadmin)
- Pick the plan at approval: **Paid custom** (price, period, payment details → GST invoice), **Free custom**, or **Self-serve** (client signs in and pays on the plan page). No trial: DifAi is paid-only (2026-11-16).
- Calls the admin-onboard-client create transaction: firm + branding/letterhead + owner `Managing Partner` + `onboarded_at` (custom plans) + billing details on the owner + plan. Then, best-effort (failures appended to the activity list, never block): team invitations, enrolment → Verifications queue (F14).
- Idempotent: approving twice returns the same firm.

### Screen `/admin/onboarding`
- "Create a setup link": name, email, WhatsApp, interested plan (note only) → link row with Copy + "Send on WhatsApp" (wa.me, our own WhatsApp; nothing through Wasi).
- Red button "Approve N clients" only when N > 0 submitted (mandatory action).
- Table (refresh 15 s): name, 6 section boxes (■ done · ◐ in progress · □ not started) + `n/6`, status pill (ink outline), last activity.
- Side panel: details per section, change-request note, last 8 activity lines; actions Approve · Ask for changes (section + note 3–400) · Extend · Cancel (confirm).
- Public page `/setup/:token`: Chambers design, one section at a time, autosave, "Still needed: …" list, Submit when 6/6.

### API
- Admin (superadmin, audited): `GET/POST /admin/onboarding`, `GET /:id`, `POST /:id/approve | /changes | /extend | /cancel` (extend is audited too — spec gap).
- Public (throttled per IP): `GET /setup/:token` (60/min), `PUT /setup/:token/sections/:key` (90/min), `POST /setup/:token/submit` (10/min), `POST /setup/:token/upload` (10/min).
- Token: 16 random bytes base64url (128-bit; spec used 72-bit). Format check before any DB read.

### Data (new table, additive migration)
`client_onboarding`: id, token unique, name, email, phone, plan_note, status (check list), sections jsonb, password_hash, changes_section, changes_note, activity jsonb, firm_id → firms on delete set null, created_by, approved_by, expires_at, opened_at, submitted_at, approved_at, last_activity_at, created_at, updated_at. Index (status, last_activity_at desc). `password_hash` cleared after approval.

## Impact map
- admin-onboard-client.md (shared create transaction — build that first), `customPlanService.apply`, invoice buyer query, invitations service (seats), letterheads, firm_branding, storage (new prefix), Verifications (F14), notifications/push (superadmin alert on submit), sign-in (an email with an open setup link signing in normally → no account yet → normal "no account" message; we do not auto-create).
- Rate limiter middleware (public routes).

## Edge cases and failure modes
- Email already a DifAi user → 409 at the account section, with "sign in instead".
- Link expired / cancelled → 410 / 404 page with "ask DifAi for a new link".
- Two tabs editing → last save wins per section; `updated_at` shown.
- Editing after submit → 409 until sent back.
- Approve while the firm name exists → allowed (names aren't unique); duplicate email → blocked earlier.
- Upload of a non-image/pdf or oversize → 400, section stays incomplete.
- Token holder sees PAN/GSTIN they typed → acceptable (it's their link); token is 128-bit, 7-day, and never logged.
- No email on prod → no automatic "still checking" mail; the admin bell + push nags us after 30 min instead.

## Acceptance criteria
- Create link → open on phone → fill 6 sections with autosave → submit → admin sees "Waiting for approval" within 15 s.
- Each validation rule rejects bad input server-side (tests per rule).
- Approve with Paid custom → firm, owner, plan, GST invoice exist; owner signs in with their own password and lands in the app (no plan cards). Free custom → no invoice. Self-serve → owner sees the plan page.
- Ask for changes reopens only that section; extend/cancel work and are audited.
- Approving twice creates one firm.
