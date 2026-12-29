/**
 * The caller's day, the manager's "what slipped" view, the team list and
 * GET /me for the sales dashboard (sales-team.md).
 */
import type {
  SalesAssignee, SalesMe, SalesMissed, SalesSource, SalesStaffMember, SalesToday, SalesTodayItem,
} from '@lexdraft/types';
import { CALL_OUTCOMES, endOfIstDay } from '../../lib/sales/follow-up';
import { STAGES, STAGE_KEYS } from '../../lib/sales/stages';
import { sqlOrThrow, type Sql } from '../sales/leads.repo';
import { RETURN_REASONS } from './assignment';
import { cardsWhere, MEETING_ENDED_NO_OUTCOME, OPEN_STAGES, tasksWhere } from './leads';
import { MEETING_MODES, OBJECTIONS, meetingsWhere } from './meetings';
import { readTeamSettings, requireManager, type Viewer } from './scope';
import { visitsWithoutCheckIn } from './visits';

const SOURCE_LABELS: Record<SalesSource, string> = {
  SIGNUP: 'Signed up', DEMO: 'Demo booking', WHATSAPP: 'WhatsApp', WEBSITE: 'Website', REFERRAL: 'Referral', MANUAL: 'Added by hand', OTHER: 'Other',
};
const HOUR = 3_600_000;

/**
 * The lead wrote after the last time a person called or messaged them
 * (automated flow messages do not count as an answer). On crm_leads `l`.
 */
export const UNANSWERED = (sql: Sql) => sql`l.last_inbound_at is not null and l.last_inbound_at > coalesce((
  select max(a.created_at) from crm_activities a
  where a.lead_id = l.id and a.type in ('CALL', 'MESSAGE') and a.user_id is not null), '-infinity'::timestamptz)`;

export async function today(v: Viewer, now = new Date()): Promise<SalesToday> {
  const sql = sqlOrThrow();
  // Own items only, for managers too (the team view is /missed).
  const me: Viewer = { id: v.id, role: 'rep' };
  const end = endOfIstDay(now);
  const start = new Date(end.getTime() - 24 * HOUR);
  const [meetings, tasks, followUps, replies, accepts] = await Promise.all([
    meetingsWhere(me, sql`m.status = 'SCHEDULED' and m.starts_at >= ${start} and m.starts_at < ${end}`),
    tasksWhere(me, sql`not t.done and t.due_at < ${end}`, 200),
    cardsWhere(me, sql`l.stage = any(${OPEN_STAGES}::text[]) and l.next_follow_up_at < ${end}`, 200),
    cardsWhere(me, sql`l.stage = any(${OPEN_STAGES}::text[]) and ${UNANSWERED(sql)}`, 200),
    cardsWhere(me, sql`l.accepted_at is null and l.accept_due_at is not null`, 200),
  ]);
  const t = now.getTime();
  const items: SalesTodayItem[] = [
    ...meetings.map((m): SalesTodayItem => ({
      kind: 'meeting', at: m.startsAt, leadId: m.leadId, leadName: m.leadName, phoneMasked: null,
      title: `${MEETING_MODES.find((x) => x.key === m.mode)?.label ?? m.mode} with ${m.leadName}`, meeting: m, overdue: m.outcomeMissing,
    })),
    ...tasks.map((k): SalesTodayItem => ({
      kind: 'task', at: k.dueAt, leadId: k.leadId, leadName: k.leadName, phoneMasked: k.leadPhone, title: k.title, task: k,
      overdue: new Date(k.dueAt).getTime() < t,
    })),
    ...followUps.map((l): SalesTodayItem => ({
      kind: 'follow_up', at: l.nextFollowUpAt!, leadId: l.id, leadName: l.name, phoneMasked: l.phoneMasked, title: `Follow up ${l.name}`,
      overdue: new Date(l.nextFollowUpAt!).getTime() < t,
    })),
    ...replies.map((l): SalesTodayItem => ({
      kind: 'reply', at: l.lastInboundAt!, leadId: l.id, leadName: l.name, phoneMasked: l.phoneMasked, title: `${l.name} wrote on WhatsApp`,
      overdue: new Date(l.lastInboundAt!).getTime() < t - 2 * HOUR,
    })),
    ...accepts.map((l): SalesTodayItem => ({
      kind: 'accept', at: l.acceptDueAt!, leadId: l.id, leadName: l.name, phoneMasked: l.phoneMasked, title: `Accept ${l.name}`,
      overdue: new Date(l.acceptDueAt!).getTime() < t,
    })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  return {
    items,
    counts: {
      meetings: meetings.length, tasks: tasks.length, followUps: followUps.length, replies: replies.length, accept: accepts.length,
      overdue: items.filter((i) => i.overdue).length,
    },
  };
}

/** Managers: what slipped across the team. */
export async function missed(v: Viewer, now = new Date()): Promise<SalesMissed> {
  requireManager(v);
  const sql = sqlOrThrow();
  const twoHoursAgo = new Date(now.getTime() - 2 * HOUR);
  const [notAccepted, noOutcome, overdueTasks, unanswered, unassigned, noCheckIn] = await Promise.all([
    cardsWhere(v, sql`l.assigned_to_id is not null and l.accepted_at is null and l.accept_due_at is not null`),
    meetingsWhere(v, sql`${MEETING_ENDED_NO_OUTCOME(sql)} and m.starts_at + make_interval(mins => m.duration_min) < ${twoHoursAgo}`, 100),
    tasksWhere(v, sql`not t.done and t.due_at < ${now}`, 100),
    cardsWhere(v, sql`l.stage = any(${OPEN_STAGES}::text[]) and ${UNANSWERED(sql)} and l.last_inbound_at < ${twoHoursAgo}
      and l.last_inbound_at > ${new Date(now.getTime() - 14 * 24 * HOUR)}`),
    cardsWhere(v, sql`l.stage = any(${OPEN_STAGES}::text[]) and l.assigned_to_id is null`),
    // Phase 2: visits that ended in the last 7 days with no check-in (visits.ts).
    visitsWithoutCheckIn(v, sql, now),
  ]);
  return { notAccepted, noOutcome, overdueTasks, unanswered, unassigned, noCheckIn };
}

interface StaffRow {
  id: string; name: string; email: string; role: 'rep' | 'manager'; status: string; mfa: boolean; last_seen_at: Date | null;
  phone: string | null; city: string | null; languages: string[] | null; available: boolean; invited_at: Date; password_set_at: Date | null;
  open_leads: number; pending: number; meetings_today: number;
}

/** Managers: everyone on the team (not removed), with their load. */
export async function team(v: Viewer, now = new Date()): Promise<SalesStaffMember[]> {
  requireManager(v);
  const sql = sqlOrThrow();
  const end = endOfIstDay(now);
  const start = new Date(end.getTime() - 24 * HOUR);
  const rows = await sql<StaffRow[]>`
    select u.id, u.name, u.email, u.sales_role as role, u.status,
      (u.totp_secret is not null and u.mfa_enrolled_at is not null) as mfa, u.last_seen_at,
      s.phone, s.city, s.languages, s.available, s.invited_at, s.password_set_at,
      (select count(*)::int from crm_leads l where l.assigned_to_id = u.id and l.stage = any(${OPEN_STAGES}::text[])) as open_leads,
      (select count(*)::int from crm_leads l where l.assigned_to_id = u.id and l.accepted_at is null and l.accept_due_at is not null) as pending,
      (select count(*)::int from crm_meetings m where m.assigned_to_id = u.id and m.status = 'SCHEDULED'
         and m.starts_at >= ${start} and m.starts_at < ${end}) as meetings_today
    from users u join sales_staff s on s.user_id = u.id
    where u.sales_role is not null and s.removed_at is null
    order by u.name, u.id`;
  return rows.map((r) => ({
    id: r.id, name: r.name, email: r.email, role: r.role, phone: r.phone, city: r.city, languages: r.languages ?? [],
    available: r.available,
    status: r.status === 'suspended' ? 'paused' : !r.password_set_at ? 'invited' : 'active',
    invitedAt: r.invited_at.toISOString(), passwordSetAt: r.password_set_at?.toISOString() ?? null,
    mfaEnrolled: !!r.mfa, lastSeenAt: r.last_seen_at?.toISOString() ?? null,
    openLeads: r.open_leads, pendingAccept: r.pending, meetingsToday: r.meetings_today,
  }));
}

/** Everyone a lead or meeting can go to: active staff (not removed), then the superadmins. */
export async function assignees(): Promise<SalesAssignee[]> {
  const sql = sqlOrThrow();
  const rows = await sql<{ id: string; name: string; sales_role: 'rep' | 'manager' | null; available: boolean | null }[]>`
    select u.id, u.name, u.sales_role, s.available
    from users u left join sales_staff s on s.user_id = u.id
    where u.status = 'active'
      and ((u.sales_role is not null and s.user_id is not null and s.removed_at is null) or u.is_superadmin)
    order by (u.sales_role is null), u.name, u.id`;
  return rows.map((r) => ({ id: r.id, name: r.name, role: r.sales_role ?? 'owner', available: r.sales_role ? !!r.available : true }));
}

export async function me(v: Viewer): Promise<SalesMe> {
  const sql = sqlOrThrow();
  const [u] = await sql<{ name: string; email: string; available: boolean | null }[]>`
    select u.name, u.email, s.available from users u left join sales_staff s on s.user_id = u.id and s.removed_at is null
    where u.id = ${v.id}::uuid`;
  const [team, settings] = await Promise.all([assignees(), readTeamSettings()]);
  return {
    id: v.id, name: u?.name ?? '', email: u?.email ?? '', role: v.role,
    // The owner has no sales_staff row: always available.
    available: v.role === 'owner' ? true : u?.available ?? true,
    team, settings,
    labels: {
      stages: STAGE_KEYS.map((key) => ({ key, label: STAGES[key].label })),
      sources: (Object.keys(SOURCE_LABELS) as SalesSource[]).map((key) => ({ key, label: SOURCE_LABELS[key] })),
      callOutcomes: (Object.keys(CALL_OUTCOMES) as Array<keyof typeof CALL_OUTCOMES>).map((key) => ({ key, label: CALL_OUTCOMES[key].label })),
      meetingModes: MEETING_MODES,
      objections: OBJECTIONS,
      returnReasons: RETURN_REASONS,
    },
  };
}

export async function setAvailable(v: Viewer, available: boolean): Promise<SalesMe> {
  if (v.role !== 'owner') {
    const sql = sqlOrThrow();
    await sql`update sales_staff set available = ${available} where user_id = ${v.id}::uuid and removed_at is null`;
  }
  return me(v);
}
