# judgments-live (Stage 1) — DRAFT

## Purpose
Drafts and research need real judgments. Code exists (0098/0099, `scripts/ingest-judgments.ts`, `scripts/embed-judgments.ts`, `services/judgments.service.ts`); the data is not on prod.

## Architecture
- Source: AWS Open Data `indian-supreme-court-judgments` + `indian-high-court-judgments` (CC-BY-4.0; attribution shown on judgment views).
- Store: separate corpus server Postgres (pgvector) via CORPUS_DATABASE_URL, read-only API role + statement_timeout (plan 2026-12-04, D1); never Supabase / live app DB. Public reference data, no firm_id.
- Two tiers (2026-12-04): Tier 1 full text (SC + Madras first, D2 adds HCs); Tier 2 catalogue of all 25 HCs (metadata, no paragraphs). Opening a Tier-2 judgment fetches its PDF, extracts paragraphs and promotes it to Tier 1.
- `withheld` flag (court-ordered removal / victim identity) hides a judgment from search and citation.
- Admin console tile: last run, added, failed, source lag; alert when a source adds nothing for 7 days.
- Order: SC 1950→ → all-HC catalogue → Madras HC full text (newest years first) → HCs chosen by owner.
- Weekly re-scan of the last 30 days for late uploads.
- Nightly incremental ingest (cron on VPS), resumable by `source_key`; embeddings in batches with a CPU/IO cap, off-peak.
- Search stays capped (1,500 FTS candidates, NN-200) + statement_timeout.

## Impact map
- Migrations 0098/0099 on prod (owner's go); VPS disk.
- Readers of the corpus — each re-checked once real data is present: `judgments.service.ts`, `lib/compose-authorities.ts`, `lib/draft-guards.ts`, `draft-review.service.ts`, `draft-revise.service.ts`, `mock-arguments.service.ts`, `diary-assistant.service.ts`, `intake-compose.service.ts`, `intake.service.ts`.
- Embed service load. Risk: ingest slowing the live app → off-peak, throttled, separate DB role with its own timeout.

## Edge cases
- Scanned PDFs with no text → metadata only, marked "text not available", never cited.
- Duplicates across sets → upsert on `source_key`.
- Embed service down → FTS-only rows, re-embedded later (already designed).
- Ingest killed mid-run → resumes; a judgment and its paragraphs are written in one transaction.

## Acceptance criteria
- SC + Madras HC counts on prod match the source manifest (unreadable PDFs listed).
- Judgment search p95 < 2 s; app API p95 unchanged during nightly ingest.
- Re-running ingest adds 0 duplicates.
- Tier-2 open on demand returns numbered paragraphs in < 10 s; promoted row then found by full-text search.
- Withheld judgments never appear in search, reader links or citation checks.
