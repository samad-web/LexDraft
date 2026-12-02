# Feature: Saved land records (firm's saved copies)

Status: **built 2026-12-02 (owner: "proceed" with saved copies), not deployed.** Needs migration 0126 on prod (ask first).

## Purpose
- When eservices.tn.gov.in is down or slow, the advocate still has the last copy of every record the firm fetched — the way Landeed/MyPatta show stored copies instead of an error.

## Architecture
- Kept **automatically on every successful fetch** (OTP verify / captcha → `ok`) for land services: patta, a-register, fmb, poramboke, tslr-extract, tslr-sketch. Applications (app-status, fline, order-copy, verify-patta) are never kept.
- One copy per firm + service + land (latest wins). The PDF goes through `storage()` (encrypted at rest like documents), key `land-records/<firm>/<sha256(service+land)>.pdf`. Not a documents row: the Documents list only gets what the advocate files.
- Land key = district|taluk|village (+ land type R/N for rural, ward|block|survey|subdiv for urban) + `PT|patta` or `SY|survey|subdiv`; upper-cased, spaces removed.
- "No records" pages are not kept: needs parsed fields, table rows, or the site's own document (`LandResult.source = 'document'`).
- Row holds no owner names: label, location/survey summary, storage key, size, fetched_at, user_id.
- Saving never fails the search (errors logged as `tn-land: saved copy not kept`).
- Screens: **Saved copies** tab (search by village/taluk/survey/patta no., Open, Delete, File to matter/title report); in a live search, once the land is filled, "Your firm has a saved copy … fetched <date> · Open saved copy" before the OTP; when the site can't be reached, "Open saved copies" next to Start again. Saved view is stamped "Saved copy · fetched <date>. The record may have changed since".
- Never shared across firms (see land-shared-copies.md, blocked on legal opinion). Never searchable by owner name.

## Data (additive migration 0126)
- `land_records_saved(id, firm_id → firms cascade, user_id → users set null, service, land_key, label, summary jsonb, storage_key, file_size, fetched_at)`; unique `(firm_id, service, land_key)`; index `(firm_id, fetched_at desc)`.

## API
- `GET /api/land-records/saved?q=`, `POST /saved/match {service, picks, fields}`, `GET /saved/:id/pdf`, `POST /saved/:id/file {caseId?, titleReportId?}`, `DELETE /saved/:id`. All behind requireAuth + plan + TN land access; every query filtered by the caller's firm.
- `otp/verify` and `captcha` responses gain `saved: {id, fetchedAt, …} | null`.

## Impact map
- `routes/land-records.routes.ts`: filing logic moved into `fileRecord()` (session save + saved-copy file share it); verify/captcha call `keepCopy()`.
- `services/tn-land-records.service.ts`: `landSessionPdf` also returns `picks` + `fields`; `LandResult.source`. Land worker passes both through JSON (worker image must be rebuilt with the API).
- `services/storage.service.ts` (read/write/delete only). Firm delete → rows cascade; stored PDFs stay (same as documents today).
- Web: `useLandRecords.ts` (hooks), `LandResultPanel.tsx` (`source` prop: live or saved), new `LandSavedPanel.tsx`, `LandServiceScreen.tsx` (match prompt, Open saved copies), `LandRecordsView.tsx` (tab).

## Edge cases
- "12 / 3a" vs "12/3A" → same key. Different subdivision, village, land type or service → different copy.
- Fresh fetch of a "no records" page never replaces a good copy. A fetch whose page still parses as a record does replace it (latest wins) — date always shown, "Fetch the latest" always offered.
- Site down: lists come from the site, so the in-search prompt can't show; the Saved copies tab works without the site.
- Storage object missing → 404 "Saved copy not found".
- Other firm → empty list / null match / 404 / delete false.
- Deleting a saved copy doesn't touch copies already filed in matters.

## Acceptance criteria
1. Fetch → saved copy; same land (normalised) finds it with its date; a fresh fetch replaces it (one row). ✅
2. Saved copies list/open without the site, stamped with the fetch date. ✅
3. Other firm cannot find, list, open or delete it. ✅
4. Deleting removes the row and the stored PDF. ✅
5. Normalisation: equivalent survey inputs match; different land doesn't. ✅
6. Applications and "no records" pages are never kept. ✅
