# Feature: Admin v3 — Verifications (Bar Council) (F3)

Status: **PLAN — awaiting owner approval (2026-12-04).** Spec "Verifications", mapped to DifAi's Bar Council check (0102; automatic check turned off at sign-up 6eb59ca).

## Purpose
- A review queue for advocates' enrolment: automatic results (TN OTP, live KA/AP/GJ/UK/RJ, P&H + J&K rolls) plus manual review for everyone else, with the enrolment certificate / ID document.

## Architecture
### Queue `/admin/verifications`
- Filter pills: Needs review (default) · Not submitted · Verified · Rejected · All.
- Left list: name, firm, Bar Council · enrolment no., status (ink outline). Right panel: details, automatic check result (`bar_record`, source, checked on), documents (existing `/admin/users/:id/id-document`, opened via short-lived link, audited `verification.document.view`), last note.
- Decision: notes (shown to the advocate on reject) + **Verify** / **Reject**. Red button "N waiting for review" in the header only when N > 0.

### Data (additive migration)
- Reuse `users.bar_verification_status / bar_council / bar_record / bar_verified_at`. Add `bar_review_status text` (`not_submitted|needs_review|verified|rejected`), `bar_review_note`, `bar_reviewed_by`, `bar_reviewed_at`.
- Onboarding link (C1) enrolment section and in-app submission set `needs_review`. Documents stored under a server-chosen prefix only (fixes the spec's storage-key hole).

### API (superadmin, audited)
- `GET /admin/verifications?status=`, `POST /admin/verifications/:userId/decision {decision, note?}`.
- Advocate sees the result + note in Settings; bell notification on decision (spec sent none).

## Impact map
- bar-verification routes/service (automatic checks unchanged), Users view (status column), onboarding link (C1), firm directory filter (C2), storage + encryption, notifications.
- Nothing is gated by "verified" today; this plan keeps it that way (badge only).

## Edge cases and failure modes
- Decision on `not_submitted` → 400.
- Re-submission after reject → back to needs_review, old note kept in history (audit).
- Document missing in storage → "File not found" in panel, decision still possible.

## Acceptance criteria
- Submitting from the onboarding link puts the advocate in the queue.
- Verify/Reject saves, notifies the advocate, audits, and the badge shows in Users and Firms.
- Document links expire (≤10 min) and are audited.
