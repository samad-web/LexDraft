-- =============================================================================
-- 0141_share_link_document_expense_relink.sql
-- =============================================================================
-- Code review follow-ups, 2026-12-29:
--
--   1. share_links.document_id - which document a secure link was made from.
--      Each link holds its own copy of the file (migration 0111), so binning
--      a document never broke its links: they kept opening until they
--      expired. Now binning the document revokes its links (revoked_reason =
--      'document_binned'). A revoked link's copy is swept a day later, so
--      restoring the document does not bring its links back; the advocate
--      makes a new one. Links made before this change have no document_id and
--      are not touched.
--   2. Expenses count on a case by expenses.case_id (profitability report, the
--      case's Billing tab) instead of by case name. Re-run the 0089 backfill
--      once for expenses still unlinked whose case name now names exactly one
--      live case (e.g. logged before the case was added).
--
-- ADDITIVE and safe to re-run: "if not exists" columns / index, and the
-- backfill only writes case_id where it is still null.
-- =============================================================================

-- ---- 1. Secure links know their document ---------------------------------------
alter table share_links
  add column if not exists document_id uuid references documents(id) on delete set null;
alter table share_links
  add column if not exists revoked_reason text;

create index if not exists share_links_document_idx
  on share_links (document_id)
  where document_id is not null;

-- ---- 2. Expenses: link the ones that can be linked now -------------------------
-- Same rule as 0089 (matter_id_for_label: exactly one live case of that name in
-- the firm). The updated_at trigger is paused so only case_id changes.
alter table expenses disable trigger trg_expenses_updated;
update expenses set case_id = matter_id_for_label(firm_id, case_label)
 where case_id is null
   and nullif(trim(case_label), '') is not null
   and matter_id_for_label(firm_id, case_label) is not null;
alter table expenses enable trigger trg_expenses_updated;
