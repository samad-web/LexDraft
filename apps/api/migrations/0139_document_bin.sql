-- =============================================================================
-- 0139_document_bin.sql
-- =============================================================================
-- Code review fixes, 2026-12-29 (items 10, 16, 19):
--
--   1. documents.deleted_at - deleting a document moves it to the Bin. It can
--      be restored, or deleted forever (only then is the stored file removed).
--      Binned rows are purged after 30 days by the documents.bin.purge job.
--   2. matter.delete - deleting a case is its own feature. Every role that
--      could open cases gets it, except the Munshi (clerk) role and firm roles
--      built on it.
--   3. ecourts_order_documents - which eCourts orders were already filed into
--      a case's Documents, so a re-sync never adds a second copy (and an order
--      deleted from Documents does not come back on the next sync).
--   4. Matter Intelligence uploads that never reached Documents get a
--      documents row that points at the same stored file (no second copy).
--
-- ADDITIVE and safe to re-run: new column / table / feature rows use
-- "if not exists" / "on conflict do nothing", and the backfill only touches
-- uploads that are still unlinked.
-- =============================================================================

-- ---- 1. The Bin --------------------------------------------------------------
alter table documents add column if not exists deleted_at timestamptz;

create index if not exists documents_binned_idx
  on documents (firm_id, deleted_at)
  where deleted_at is not null;

-- ---- 2. matter.delete ------------------------------------------------------------
insert into features (key, name, description, domain, default_baseline) values
  ('matter.delete', 'Delete cases', 'Delete a case (recoverable for 30 days).', 'matter', false)
on conflict (key) do nothing;

-- Every plan that can open cases can delete them.
insert into plan_features (plan_tier, feature_key, enabled)
select pf.plan_tier, 'matter.delete', true
from plan_features pf
where pf.feature_key = 'matter.create' and pf.enabled = true
on conflict do nothing;

-- Every role that can open cases, except the clerk. Firm custom roles built on
-- Munshi inherit from it through base_role_id, so they stay without it too.
insert into role_features (role_id, feature_key, enabled)
select rf.role_id, 'matter.delete', true
from role_features rf
join roles r on r.id = rf.role_id
left join roles b on b.id = r.base_role_id
where rf.feature_key = 'matter.create'
  and rf.enabled = true
  and r.name <> 'Munshi'
  and coalesce(b.name, '') <> 'Munshi'
on conflict do nothing;

-- ---- 3. eCourts orders filed into Documents --------------------------------------
create table if not exists ecourts_order_documents (
  case_id      uuid not null references cases(id) on delete cascade,
  firm_id      uuid not null references firms(id) on delete cascade,
  -- eCourts' file path for the order (CaseOrder.filename), unique per case.
  order_key    text not null,
  -- null until the PDF was saved, and again after the document is deleted
  -- forever (the row stays so the order is not filed a second time).
  document_id  uuid references documents(id) on delete set null,
  attempts     integer not null default 0,
  last_error   text,
  filed_at     timestamptz,
  created_at   timestamptz not null default now(),
  primary key (case_id, order_key)
);

-- ---- 4. Matter Intelligence uploads -> Documents ---------------------------------
-- An upload becomes a pull of the new documents row (source_type
-- 'matter_document'), exactly like a file brought in from Documents: the
-- documents row now owns the stored file. Only live, real cases (not quick
-- studies), and only when the case has no live document with the same file
-- name and size already.
with ins as (
  insert into documents (firm_id, case_label, case_id, name, type, updated_label,
                         created_by, storage_key, file_name, file_mime, file_size, created_at)
  select md.firm_id, c.title, c.id, md.file_name, 'Case paper', 'just now',
         md.ingested_by, md.storage_ref, md.file_name, md.mime_type, md.file_size_bytes, md.ingested_at
  from matter_documents md
  join cases c on c.id = md.case_id
  where md.source_type = 'upload'
    and md.storage_ref is not null
    and c.deleted_at is null
    and c.kind = 'matter'
    and not exists (
      select 1 from documents d
      where d.case_id = md.case_id and d.deleted_at is null
        and (d.storage_key = md.storage_ref
             or (d.file_name = md.file_name and d.file_size = md.file_size_bytes))
    )
  returning id, case_id, storage_key
)
update matter_documents md
   set source_type = 'matter_document', source_document_id = ins.id, updated_at = now()
  from ins
 where md.case_id = ins.case_id
   and md.storage_ref = ins.storage_key
   and md.source_type = 'upload';
