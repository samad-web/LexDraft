-- =============================================================================
-- 0137_invoice_case_link.sql
-- =============================================================================
-- Link each invoice to the case it bills, and record when it was paid.
--
-- Until now an invoice carried only the client's name (invoices.client), so
-- the case page listed every invoice of that client and the practice-area /
-- per-case analytics joined invoices to cases by client name - an invoice of
-- a client with three cases was counted three times.
--
-- ADDITIVE ONLY:
--   - invoices.case_id: nullable, `on delete set null` (removing a case never
--     removes an invoice - invoices are tax records)
--   - invoices.paid_date: nullable; set by "Mark paid" (the GST export already
--     reads it when present)
--   - a one-time backfill of case_id where it is UNAMBIGUOUS: the invoice's
--     client has exactly one live case (not deleted, kind 'matter') in the same
--     firm, client name compared case- and space-insensitively. Invoices of a
--     client with no case or with several cases stay unlinked.
-- No existing column is modified, no row is deleted. Safe to re-run: the
-- backfill only writes rows whose case_id is still null.
-- =============================================================================

alter table invoices add column if not exists case_id uuid references cases(id) on delete set null;
alter table invoices add column if not exists paid_date date;

create index if not exists invoices_case_id_idx on invoices (case_id) where case_id is not null;

-- Backfill. The updated_at trigger is paused so existing invoices keep their
-- timestamps (only case_id changes).
alter table invoices disable trigger trg_invoices_updated;

update invoices i
   set case_id = m.case_id
  from (
    select inv.id as invoice_id, min(c.id::text)::uuid as case_id
      from invoices inv
      join cases c
        on c.firm_id = inv.firm_id
       and c.deleted_at is null
       and c.kind = 'matter'
       and lower(trim(c.client)) = lower(trim(inv.client))
     where inv.case_id is null
       and inv.firm_id is not null
       and nullif(trim(inv.client), '') is not null
     group by inv.id
    having count(*) = 1
  ) m
 where i.id = m.invoice_id
   and i.case_id is null;

alter table invoices enable trigger trg_invoices_updated;
