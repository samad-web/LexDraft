# Feature: Portal status, queue and notify

Status: **planned 2026-12-02, awaiting approval.**

## Purpose
- Tell the advocate *before* they start that a state's government portal is down/slow, instead of an error mid-search. Retry what can be retried without the advocate.

## Architecture
- Worker check per state every 10 min (pg-boss schedule): one light read-only request to the portal home page (no searches, no form posts). Status `up | slow (>8 s) | down`, plus outcomes of real searches in the last 15 min (3 `portal_down` in a row → down).
- Screen banner: "Karnataka Bhoomi is not responding right now (checked 10:40). Saved copies still open." Monochrome; not red (not a mandatory issue).
- Queue: only for services with **no OTP** (captcha-only services still need the advocate — so the queue holds the *request*, and when the portal is back the advocate gets a bell/push "Portal is back — finish your Poramboke search" that reopens with picks restored). No unattended captcha or OTP.
- Portal-change alert: the daily check also loads each service page once and compares the form fields to the adapter's expected fields; mismatch → admin alert "Bihar portal changed: service X". (Superadmin console tile.)
- Gentle by design: one check per state per 10 min, never bursts (TN throttles on quick repeats).

## Data (additive migration)
- `land_portal_status(state_code, portal_key, status, checked_at, last_ok_at, detail text)` pk (state_code, portal_key).
- `land_pending(id, user_id, firm_id, state_code, service_key, picks jsonb, created_at, notified_at, done_at)`.

## Impact map
- `services/jobs.service.ts` (new schedule; not one of RETIRED_SCHEDULES — those were TN tracker reminders, owner said no; this check sends nothing to advocates).
- Notifications/bell + web push (existing) for "portal is back".
- Admin console overview (new tile).
- Web: `LandRecordsView.tsx` banner, pending list in `LandApplicationsPanel.tsx`.

## Edge cases
- Portal slow but working → "slow" note, search allowed.
- Status stale (worker down) → show "status unknown", never "up".
- Portal flapping → down only after 3 failures; up after 1 success.
- Pending request older than 3 days → expires with a note.
- Advocate loses access (switch off) → pending dropped, no notification.

## Acceptance criteria
1. Simulated down portal (fixture server off) → banner within one check; saved copy offered.
2. Back up → pending request notifies once (bell + push) and reopens with picks.
3. No OTP/captcha is ever submitted by a background job (test asserts the queue never calls submit).
4. Field mismatch on a fixture page → admin alert.
5. Check rate: ≤1 request per state per 10 min (test on the scheduler).
