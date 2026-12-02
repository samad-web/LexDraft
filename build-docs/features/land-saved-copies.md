# Feature: Saved land records (copies on the case)

Status: **planned 2026-12-02, awaiting approval.**

## Purpose
- When a portal is down or slow, the advocate still has the last record they fetched. Results are filed as documents today, but nothing finds them again by land (state + village + survey no.).

## Architecture
- Every successful fetch creates a `land_records` row pointing to the filed government PDF (existing documents row, encrypted as all documents are).
- Before a live fetch, the screen shows "Saved copy from 12 Nov 2026" if the firm already has this record; advocate chooses Open saved / Fetch fresh.
- When the portal is down (see land-portal-status), the saved copy is offered automatically.
- Only records this firm fetched for its own matters. Never shared across firms, never searchable by owner name.

## Data (additive migration)
- `land_records(id uuid pk, firm_id, case_id null, user_id, state_code, service_key, lgd_village_code int null, location jsonb /* portal labels */, land_ref jsonb /* survey, subdivision, khata… */, document_id → documents, fetched_at, summary jsonb null)`; index `(firm_id, state_code, service_key, lgd_village_code)` + a normalised land_ref key.

## Impact map
- `routes/land-records.routes.ts` file-to-case path → also writes `land_records`.
- `documents` (read only; delete of a document → `land_records` row deleted by FK cascade).
- `title_report_searches` link unchanged.
- Web: `LandServiceScreen.tsx` (saved-copy prompt), `LandResultPanel.tsx` (date stamp).

## Edge cases
- Survey typed differently ("12/3A" vs "12 / 3a") → normalised key.
- Document deleted → saved copy disappears with it.
- Record changed at the government since (mutation) → date shown prominently; "Fetch fresh" always available; never claimed to be current.
- Case removed → row kept on the firm (case_id null), like documents.
- User in another firm → never sees it (firm_id filter on every query, tested).

## Acceptance criteria
1. Fetch → `land_records` row + document; second search for the same land shows "Saved copy from <date>".
2. Portal marked down → saved copy offered with the date.
3. Other firm cannot see or open it (403/empty).
4. Deleting the document removes the saved copy.
5. Normalisation: equivalent survey inputs match; different ones don't.
