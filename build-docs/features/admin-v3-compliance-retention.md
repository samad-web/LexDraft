# Feature: Admin v3 — Compliance (DPDP) + Retention (F2)

Status: **PLAN — awaiting owner approval (2026-12-04).** Spec "Compliance" + "Retention", mapped to DifAi. Unlike the spec, DifAi already **does** delete: `/me/dpdp/deletion-request` soft-deletes and the purge job hard-deletes after `scheduled_purge_at` (0020, jobs.service.ts). The console makes that visible and controllable.

## Purpose
- See every data-deletion and export request, its due date, and its state; hold a deletion when there's a legal reason; export a user's data on request.
- See firms whose plan lapsed and when their data falls due under the retention rule.

## Architecture
### `/admin/compliance`
- Tiles: Pending deletions · Due in 7 days · Overdue (red button if > 0) · Exports 30 d · Average days to complete.
- Table: user (email), firm, requested on, purge date, state (Scheduled / On hold / Purged / Cancelled by user), actions **Hold** (reason required) / **Release hold**.
- **Export a user's data**: pick user → reuses the existing `/me/dpdp/export` builder server-side → download; writes `data_export_log` + audit `compliance.export`.
- "File a request for a user" (support channel): starts the same deletion flow the user would, with reason; audited.
- State moves are guarded on the server (no reopening a purged request).

### `/admin/retention` (read-only first)
- Firms whose plan ended and was not renewed: firm, owner, ended on, data due date (ended + retention period), counts (matters, documents, members).
- Retention period (D9, owner 2026-12-04): **months + days set by the owner** in Platform config (`platform_settings` key `retention_period` = `{months, days}`; first value 6 months 0 days). The page reads it on every load and states it in the subtitle.
- Tiles: Lapsed firms · Due in 30 days · Past due.
- No automatic firm deletion in this plan. If wanted later: dry run → backup → audited job (spec's own warning).

### Data (additive migration)
- `users.purge_hold_reason text`, `users.purge_hold_by uuid`, `users.purge_hold_at timestamptz`; purge job skips held users (0020 already mentions "legal-hold pause" — check whether a column exists first; reuse it if so).

### API (superadmin)
- `GET /admin/compliance`, `POST /admin/compliance/:userId/hold | /release`, `POST /admin/compliance/:userId/export`, `POST /admin/compliance/:userId/deletion-request`, `GET /admin/retention`. All audited except reads.

## Impact map
- dpdp.service.ts, me-dpdp.routes.ts, jobs.service.ts purge (must honour hold), data_export_log, audit_log retention, storage (encrypted files deleted with the user), firm billing (retention reads plan end).

## Edge cases and failure modes
- Hold placed after purge ran → 409 "Already purged".
- User cancels their own request while on hold → allowed; hold cleared.
- Export for a user with large files → streamed, size logged; encrypted files decrypted server-side only for the download.
- Retention list includes internal firms → excluded (`is_internal`).

## Acceptance criteria
- A held user is skipped by the purge job (test with a past `scheduled_purge_at`).
- Export downloads and writes `data_export_log` + audit row.
- Overdue count matches requests past their purge date and not purged.
- Retention page lists only lapsed, non-internal firms.
