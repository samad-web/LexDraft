-- =============================================================================
-- 0144_case_access.sql
-- =============================================================================
-- Who can see a case inside a firm (approved by the owner 2026-12-29).
--
-- Two controls, both OFF by default, so nothing changes for a firm until an
-- admin turns one on:
--
--   1. cases.is_private - a firm admin (feature `matter.private`) marks a case
--      private. Only the people ON the case see it: its creator, the people in
--      case_assignments (lead / collaborator / observer), and anyone assigned
--      a task on it by an admin or by someone on the case. Other admins do not
--      see it unless they are on it.
--   2. firms.own_cases_only - "Advocates see only their own cases". When on,
--      a member without `matter.private` sees only the cases they are on;
--      admins still see every case that is not private.
--
-- The rule lives in the API (src/services/case-access.ts) as one SQL
-- predicate; the two functions below are the parts it needs from the
-- database so the answer is computed once per query (InitPlan), not per row.
--
-- ADDITIVE ONLY: two new columns with defaults, one feature key, two stable
-- functions, one index. Safe to re-run.
-- =============================================================================

alter table cases add column if not exists is_private boolean not null default false;
alter table firms add column if not exists own_cases_only boolean not null default false;

create index if not exists cases_private_idx on cases (firm_id) where is_private;

-- ---- feature key -------------------------------------------------------------
insert into features (key, name, description, domain, default_baseline) values
  ('matter.private', 'Private cases and case visibility',
   'Mark a case private and choose whether advocates see only their own cases.',
   'matter', false)
on conflict (key) do nothing;

-- The same plans and roles that manage members (admin.users): Firm Admin
-- (which Managing Partner maps to) on the plans that include member admin.
insert into plan_features (plan_tier, feature_key, enabled)
select pf.plan_tier, 'matter.private', true
from plan_features pf
where pf.feature_key = 'admin.users' and pf.enabled = true
on conflict do nothing;

insert into role_features (role_id, feature_key, enabled)
select rf.role_id, 'matter.private', true
from role_features rf
where rf.feature_key = 'admin.users' and rf.enabled = true
on conflict do nothing;

-- ---- is this user a case admin? ------------------------------------------------
-- Mirrors permissions.service resolveFeatures for the one key `matter.private`:
--   plan has it AND (grant override OR (role / base role has it AND no deny)).
create or replace function user_is_case_admin(p_user uuid)
returns boolean
language sql
stable
as $$
  select exists (
    select 1
      from users u
      join firms f on f.id = u.firm_id
     where u.id = p_user
       and coalesce(u.status, 'active') = 'active'
       and exists (select 1 from plan_features pf
                    where pf.plan_tier = f.plan_tier
                      and pf.feature_key = 'matter.private' and pf.enabled)
       and (
         exists (select 1 from user_feature_overrides o
                  where o.user_id = u.id and o.feature_key = 'matter.private'
                    and o.decision = 'grant')
         or (
           exists (select 1 from role_features rf
                    where rf.feature_key = 'matter.private' and rf.enabled
                      and rf.role_id in (
                        select u.role_id
                        union
                        select r.base_role_id from roles r
                         where r.id = u.role_id and r.base_role_id is not null))
           and not exists (select 1 from user_feature_overrides o
                            where o.user_id = u.id and o.feature_key = 'matter.private'
                              and o.decision = 'deny')
         )
       )
  );
$$;

-- ---- does any visibility rule apply to this user at all? -----------------------
-- False when the user's firm has no private case and either the firm setting
-- is off or the user is an admin: then every case of the firm is visible and
-- the predicate short-circuits, so a firm with both controls off behaves
-- exactly as before. An unknown user gets true (the full check), never a pass.
create or replace function case_filter_applies(p_user uuid)
returns boolean
language sql
stable
as $$
  select coalesce((
    select exists (select 1 from cases c where c.firm_id = u.firm_id and c.is_private)
           or (f.own_cases_only and not user_is_case_admin(u.id))
      from users u
      join firms f on f.id = u.firm_id
     where u.id = p_user
  ), true);
$$;

-- ---- does "Advocates see only their own cases" apply to this user? -------------
-- True when the firm setting is on and the user is not a case admin. An
-- unknown user gets true.
create or replace function user_sees_own_cases_only(p_user uuid)
returns boolean
language sql
stable
as $$
  select coalesce((
    select f.own_cases_only and not user_is_case_admin(u.id)
      from users u
      join firms f on f.id = u.firm_id
     where u.id = p_user
  ), true);
$$;
