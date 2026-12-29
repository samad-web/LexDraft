-- =============================================================================
-- 0148_manual_flow_step.sql
-- =============================================================================
-- Manual step in WhatsApp flows (build-docs/features/sales-pipeline.md,
-- "Manual step"): when a run reaches it, a task is made for the lead's owner
-- with the message filled in. They send it from their own phone (one tap opens
-- WhatsApp) and mark the task done; the flow then carries on.
--
--   crm_tasks.kind             TASK (as before) | MANUAL_MESSAGE
--   crm_tasks.message          the filled-in message to send by hand
--   crm_tasks.flow_run_id      the run waiting for it
--   crm_tasks.flow_node_id     the Manual step in that run's flow
--   crm_tasks.flow_resumed_at  set when the run moves on (done or timed out),
--                              so a later pass never takes an old task as done
--
-- Additive and idempotent. Existing tasks become kind TASK.
-- =============================================================================

alter table crm_tasks add column if not exists kind text not null default 'TASK';
alter table crm_tasks add column if not exists message text;
alter table crm_tasks add column if not exists flow_run_id uuid references wa_flow_runs(id) on delete set null;
alter table crm_tasks add column if not exists flow_node_id text;
alter table crm_tasks add column if not exists flow_resumed_at timestamptz;

do $$ begin
  alter table crm_tasks add constraint crm_tasks_kind_check check (kind in ('TASK', 'MANUAL_MESSAGE'));
exception when duplicate_object then null; end $$;

create index if not exists crm_tasks_flow_run_idx on crm_tasks (flow_run_id, flow_node_id) where flow_run_id is not null;
