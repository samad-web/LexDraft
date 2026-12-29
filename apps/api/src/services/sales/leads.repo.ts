/**
 * Lead rows and the small queries every sales module needs (sales-pipeline.md).
 * Kept apart so the pipeline, engine and flows modules don't import each other for this.
 */
import type { CameFrom, SalesAccountType, SalesLead, SalesLeadCard, SalesSource, SalesStage, SalesTemperature } from '@lexdraft/types';
import { db } from '../../db/client';
import { hasMarketingConsent } from '../../lib/sales/consent';
import { channelOfLead } from '../../lib/sales/follow-up';
import { storedCameFrom } from '../../lib/came-from';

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
  // Nurture v2 (migration 0146).
  whatsapp_consent_at?: Date | null;
  whatsapp_consent_source?: string | null;
  marketing_opt_out_at?: Date | null;
  channel?: string | null;
  topic?: string | null;
  paused_until?: Date | null;
  student_waitlist_at?: Date | null;
  /** The linked account's first visit, else the demo booking's (leadCameFrom: findLead, board, lists). Old rows may hold a JSON string: read with storedCameFrom. */
  came_from?: CameFrom | string | null;
  /** Linked to an internal / test account (lib/internal-accounts), when the query reads it (leads list). */
  internal?: boolean;
}

/**
 * Where a lead came from, as one `came_from` column: the linked account's
 * first visit, else the demo booking's (same rule as the analytics pages,
 * so a demo-booking lead no longer reads "Not recorded"). Use with
 * leadCameFromJoins on `crm_leads l`.
 */
export const leadCameFrom = (sql: Sql) => sql`coalesce(nullif(u.came_from, 'null'::jsonb), d.came_from) as came_from`;
export const leadCameFromJoins = (sql: Sql) =>
  sql`left join users u on u.id = l.user_id left join demo_requests d on d.id = l.demo_request_id`;

const num = (v: string | number | null) => (v == null ? null : Number(v));
const iso = (d: Date | null) => (d ? d.toISOString() : null);

export function toCard(r: LeadRow): SalesLeadCard {
  return {
    id: r.id, code: r.code, name: r.name, city: r.city, stage: r.stage, temperature: r.temperature,
    source: r.source, accountType: r.account_type, value: num(r.value), assignedToId: r.assigned_to_id,
    nextFollowUpAt: iso(r.next_follow_up_at), lastContactAt: iso(r.last_contact_at),
    channel: channelOfLead(storedCameFrom(r.came_from), r.source),
    ...(r.internal ? { internal: true } : {}),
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

/**
 * Condition fields read from the lead row: stage, temperature, source,
 * accountType, value, channel, topic, whatsappConsent. With `facts`
 * (leadFacts), also hasDemo, drafts, draftsSincePaid, casesWithCnr.
 */
export function conditionContext(r: LeadRow, extra: Record<string, unknown> = {}, facts?: LeadFacts): Record<string, unknown> {
  return {
    stage: r.stage, temperature: r.temperature, source: r.source, accountType: r.account_type, value: num(r.value),
    channel: r.channel ?? null, topic: r.topic ?? null, whatsappConsent: hasMarketingConsent(r) ? 'yes' : 'no',
    ...(facts ? { hasDemo: facts.hasDemo ? 'yes' : 'no', drafts: facts.drafts, draftsSincePaid: facts.draftsSincePaid, casesWithCnr: facts.casesWithCnr } : {}),
    ...extra,
  };
}

export interface LeadFacts { hasDemo: boolean; drafts: number; draftsSincePaid: number; casesWithCnr: number }

/**
 * What the lead has done in DifAi, in one query: a demo (booked or done, not
 * lost), drafts made by their firm (since paying too), and the firm's cases
 * with a real eCourts CNR (4 letters + 12 digits).
 */
export async function leadFacts(lead: Pick<LeadRow, 'id'>): Promise<LeadFacts> {
  const sql = db();
  if (!sql) return { hasDemo: false, drafts: 0, draftsSincePaid: 0, casesWithCnr: 0 };
  const [f] = await sql<{ has_demo: boolean; drafts: number; drafts_since_paid: number; cases_with_cnr: number }[]>`
    select
      (l.demo_request_id is not null and d.id is not null and d.status <> 'lost') as has_demo,
      coalesce(dr.total, 0)::int as drafts,
      coalesce(dr.since_paid, 0)::int as drafts_since_paid,
      coalesce(cs.with_cnr, 0)::int as cases_with_cnr
    from crm_leads l
    left join demo_requests d on d.id = l.demo_request_id
    left join lateral (
      select count(*) as total, count(*) filter (where l.won_at is not null and x.created_at >= l.won_at) as since_paid
      from drafts x where l.firm_id is not null and x.firm_id = l.firm_id and x.deleted_at is null
    ) dr on true
    left join lateral (
      select count(*) as with_cnr from cases c
      where l.firm_id is not null and c.firm_id = l.firm_id and c.deleted_at is null and upper(btrim(c.cnr)) ~ '^[A-Z]{4}[0-9]{12}$'
    ) cs on true
    where l.id = ${lead.id}::uuid`;
  return { hasDemo: !!f?.has_demo, drafts: f?.drafts ?? 0, draftsSincePaid: f?.drafts_since_paid ?? 0, casesWithCnr: f?.cases_with_cnr ?? 0 };
}

const FACT_FIELDS = new Set(['hasDemo', 'drafts', 'draftsSincePaid', 'casesWithCnr']);

/**
 * conditionContext with the facts, for start conditions, condition steps and
 * rules. Pass the conditions to skip the facts query when none of them needs it.
 */
export async function conditionContextFor(r: LeadRow, extra: Record<string, unknown> = {}, conditions?: Array<{ field: string }>): Promise<Record<string, unknown>> {
  if (conditions && !conditions.some((c) => FACT_FIELDS.has(c.field))) return conditionContext(r, extra);
  return conditionContext(r, extra, await leadFacts(r));
}

export async function findLead(id: string): Promise<LeadRow | null> {
  const sql = db();
  if (!sql) return null;
  const [r] = await sql<LeadRow[]>`select l.*, ${leadCameFrom(sql)} from crm_leads l ${leadCameFromJoins(sql)} where l.id = ${id}::uuid`;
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
