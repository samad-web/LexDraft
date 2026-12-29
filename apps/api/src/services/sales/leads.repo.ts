/**
 * Lead rows and the small queries every sales module needs (sales-pipeline.md).
 * Kept apart so the pipeline, engine and flows modules don't import each other for this.
 */
import type { CameFrom, SalesAccountType, SalesLead, SalesLeadCard, SalesSource, SalesStage, SalesTemperature } from '@lexdraft/types';
import { db } from '../../db/client';
import { channelOfLead } from '../../lib/sales/follow-up';

export type Sql = NonNullable<ReturnType<typeof db>>;

export function sqlOrThrow(): Sql {
  const sql = db();
  if (!sql) throw new Error('Database not configured');
  return sql;
}

export interface LeadRow {
  id: string;
  code: string;
  name: string;
  phone: string;
  email: string | null;
  city: string | null;
  source: SalesSource;
  account_type: SalesAccountType | null;
  stage: SalesStage;
  temperature: SalesTemperature;
  value: string | number | null;
  deal_value: string | number | null;
  lost_reason: string | null;
  won_at: Date | null;
  message_opt_in: boolean;
  assigned_to_id: string | null;
  user_id: string | null;
  firm_id: string | null;
  demo_request_id: string | null;
  next_follow_up_at: Date | null;
  last_contact_at: Date | null;
  last_inbound_at: Date | null;
  note: string | null;
  created_at: Date;
  updated_at: Date;
  /** The linked account's first visit, when the query joins users (findLead, board, lists). */
  came_from?: CameFrom | null;
}

const num = (v: string | number | null) => (v == null ? null : Number(v));
const iso = (d: Date | null) => (d ? d.toISOString() : null);

export function toCard(r: LeadRow): SalesLeadCard {
  return {
    id: r.id, code: r.code, name: r.name, city: r.city, stage: r.stage, temperature: r.temperature,
    source: r.source, accountType: r.account_type, value: num(r.value), assignedToId: r.assigned_to_id,
    nextFollowUpAt: iso(r.next_follow_up_at), lastContactAt: iso(r.last_contact_at),
    channel: channelOfLead(r.came_from, r.source),
  };
}

export function toLead(r: LeadRow): SalesLead {
  return {
    ...toCard(r),
    phone: r.phone, email: r.email, dealValue: num(r.deal_value), lostReason: r.lost_reason, wonAt: iso(r.won_at),
    messageOptIn: r.message_opt_in, userId: r.user_id, firmId: r.firm_id, demoRequestId: r.demo_request_id,
    lastInboundAt: iso(r.last_inbound_at), note: r.note, createdAt: r.created_at.toISOString(), updatedAt: r.updated_at.toISOString(),
  };
}

/** Condition fields read from a lead: `{ stage, temperature, source, accountType, value }`. */
export function conditionContext(r: LeadRow, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { stage: r.stage, temperature: r.temperature, source: r.source, accountType: r.account_type, value: num(r.value), ...extra };
}

export async function findLead(id: string): Promise<LeadRow | null> {
  const sql = db();
  if (!sql) return null;
  const [r] = await sql<LeadRow[]>`select l.*, u.came_from from crm_leads l left join users u on u.id = l.user_id where l.id = ${id}::uuid`;
  return r ?? null;
}

export async function addActivity(leadId: string, a: { type: string; title: string; body?: string | null; userId?: string | null }, tx?: Sql): Promise<string> {
  const sql = tx ?? sqlOrThrow();
  const [row] = await sql<{ id: string }[]>`
    insert into crm_activities (lead_id, user_id, type, title, body)
    values (${leadId}::uuid, ${a.userId ?? null}, ${a.type}, ${a.title.slice(0, 300)}, ${a.body?.slice(0, 2000) ?? null})
    returning id`;
  return row!.id;
}

/** Superadmins: the people who get manager alerts and can own a lead. */
export async function managerIds(): Promise<string[]> {
  const sql = db();
  if (!sql) return [];
  const rows = await sql<{ id: string }[]>`select id from users where is_superadmin and status = 'active' order by created_at`;
  return rows.map((r) => r.id);
}
