# Feature: Admin v3 — Sales leads board + Call script (D1)

Status: **PLAN — awaiting owner approval (2026-12-04).** Spec "Leads" + "Call script", mapped to DifAi. Webinar leads skipped (D6: DifAi runs no webinars).

## Purpose
- DifAi already collects platform leads in `demo_requests` (landing "Book a demo" / contact), `firm_enquiries` (enterprise form) and `survey_responses` — and **no admin screen shows them today**. Put them on one sales board so no lead is lost.
- Note: the in-app `leads` table is each firm's own legal-intake CRM. This board does not touch it.

## Architecture
### Data (additive migration)
- Add to `demo_requests` and `firm_enquiries`: `stage text not null default 'new'` (check list), `notes text`, `call_at timestamptz`, `stage_changed_at timestamptz`, `owner_user_id uuid` (which admin handles it).
- No new leads table; the API unions the two (typed columns, one access path through the API — fixes the spec's direct-Supabase reads).
- Survey responses appear read-only in a "Survey" column (no stage).
- "Signed up, didn't pay" column = users from the activation funnel with no plan after 24 h (read from existing funnel query).

### Stages
`New → Contacted → Demo booked → Demo done | Didn't attend → Nurturing → Won | Lost`. "Survey" and "Signed up, didn't pay" are filled by the server (can't drop into; can move out by creating stage on the source row only where a row exists).

### Screen `/admin/leads`
- Tiles: Total leads · Calls today · Upcoming calls · New this week (IST).
- **Day agenda** ("Demo calls"): ◀ date ▶; each call: time, name, firm, message, phone/WhatsApp buttons, **Attended** / **Didn't attend**.
- Filters: search, received (today/7d/30d), call date, source (demo / enterprise / survey), firm size.
- **Kanban** (drag, or a stage `<select>` on touch/keyboard), cards grouped by day; card: name, firm, size, phone, message (clamped), source/UTM, tel: / wa.me / mailto: buttons, notes (editable — fixes spec gap), Delete (confirm).
- Every move opens a dialog with the WhatsApp message for that stage: **[Cancel] [Change only] [Change & open WhatsApp]** (D4: wa.me prefilled, sent from our own WhatsApp; no Wasi templates needed).
- Moves are optimistic, roll back on error. Export CSV.

### `/admin/call-script`
- Static page from the approved sales collateral (objection playbook + offer, LEXDRAFT/sales), copied into the repo as content; "← Leads" back link. Updated by deploy.

### API (superadmin, audited)
- `GET /admin/sales-leads` (≤1,000, newest first), `PATCH /admin/sales-leads/:source/:id` `{stage?, notes?, callAt?, ownerUserId?}` (`lead.stage` / `lead.update`), `DELETE /admin/sales-leads/:source/:id` (`lead.delete`). `source` ∈ demo|enterprise.

### Later (D5, not in this plan)
- Public booking with time slots, phone OTP (`phone_otp_challenges`, DB-backed — already fixes the spec's in-memory OTP bug), Google Meet link, automatic 1 h / 5 min WhatsApp reminders.

## Impact map
- demo-requests.service.ts, firm-enquiries.service.ts (writers unchanged; new columns have defaults), survey.service.ts (read), activation funnel query (read), landing forms (untouched), sales content.

## Edge cases and failure modes
- Same person in demo + enterprise → two cards (show "also enquired" hint by email/phone match).
- Delete is hard delete of a prospect's submission → confirm + audit (DPDP: they can ask us to delete).
- Bad `source` or id → 400.
- Phone missing → WhatsApp button disabled.

## Acceptance criteria
- Every existing demo request and enterprise enquiry shows on the board as "New".
- Stage change persists, is audited, and opens WhatsApp with the stage's message when chosen.
- Notes save; CSV exports the filtered rows.
- Landing forms still submit unchanged (regression test).
