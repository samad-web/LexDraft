/**
 * Per-person numbers for the sales team (GET /api/sales/numbers,
 * build-docs/features/sales-team.md, Phase 2). Contract: SalesNumbers in
 * packages/types/src/sales-team.ts.
 *
 * THE DEFINITIONS (each one has a test in sales-numbers.integration.test.ts)
 *
 * Period: `from` and `to` are YYYY-MM-DD days in India time (IST), both
 * included: from 00:00 IST on `from` up to (not including) 00:00 IST on the
 * day after `to`. Default: the 1st of `to`'s month up to today (so with no
 * dates, this month so far). At most 366 days; anything else is a 400.
 *
 * Who is counted ("the person"):
 * - assigned: crm_lead_assignments rows TO the person with reason manual,
 *   round_robin or demo_booking, made in the period. A lead a rep adds
 *   themselves counts (it is a 'manual' row to them). The same lead given
 *   twice counts twice.
 * - accepted: 'accepted' rows by the person, made in the period.
 * - returned: rows FROM the person with reason returned or accept_timeout,
 *   made in the period (given back, or not accepted in time).
 * - medianAcceptMin: over the "assigned" rows above, the minutes from that
 *   row to the very next hand-over row on the same lead, when that next row
 *   is the person's 'accepted'. Leads that needed no accept (a person who
 *   took it themselves, a superadmin) and leads never accepted are left out.
 *   null when there is nothing to measure.
 * - medianFirstResponseMin: over the same "assigned" rows, the minutes to the
 *   person's first call, note or message on that lead (crm_activities of
 *   type CALL / NOTE / MESSAGE by them), a WhatsApp they sent (crm_messages
 *   OUT, sent_by them) or an after-meeting form they filled in, whichever is
 *   first at or after being given the lead. Leads they never answered are
 *   left out. null when there is nothing to measure.
 * - meetingsBooked: meetings assigned to the person that START in the period
 *   and are SCHEDULED, HELD or NO_SHOW (cancelled ones and the old copy of a
 *   moved one are not counted; the new time is its own meeting).
 * - meetingsHeld / noShows: of those, status HELD / NO_SHOW.
 * - formsMissing: of those, still SCHEDULED with no form after the meeting
 *   ended (start + length before now).
 * - won: leads now in Paid (stage WON) whose won_at is in the period,
 *   counted for the lead's CURRENT assignee (whoever holds the lead now gets
 *   the win; a lead moved to someone else after the win counts for them).
 * - lost: leads now in Lost whose latest move to Lost (the timeline's stage
 *   change row) is in the period, for the current assignee, as for won.
 * - conversion: won / assigned (null when assigned is 0). Not capped: deals
 *   given before the period and won in it can push it over 100%.
 * - wonValue: sum of deal_value of the "won" leads (rupees; missing = 0).
 *
 * People: a rep gets only themselves (a userId that is not them answers 404).
 * Managers and the owner get everyone on the team who is not removed (zeros
 * included), plus anyone else with a number in the period (removed staff,
 * superadmins who had leads), or just one person with ?userId=.
 * total: the sum of the people's rows; its medians are over all of their
 * leads together (not an average of medians).
 *
 * bySource: leads CREATED in the period, by source, with how many of those
 * are in Paid now. byMode: meetings booked (as above) in the period, by type,
 * with held and how many of their leads are in Paid now. Same scope: a rep
 * sees only their own leads and meetings; one person for ?userId=; the whole
 * company otherwise (unassigned leads too).
 */
import type {
  SalesMeetingMode, SalesNumbers, SalesNumbersPerson, SalesNumbersRow, SalesPreferences, SalesSource, SalesViewerRole,
} from '@lexdraft/types';
import { BadRequestError, NotFoundError } from '../../lib/errors';
import { STAGES } from '../../lib/sales/stages';
import { sqlOrThrow, type Sql } from '../sales/leads.repo';
import { MEETING_MODES } from './meetings';
import { isManager, readTeamSettings, type Frag, type Viewer } from './scope';

const IST_MS = 5.5 * 3_600_000;
const DAY_MS = 86_400_000;
export const MAX_DAYS = 366;

export const SOURCE_LABELS: Record<SalesSource, string> = {
  SIGNUP: 'Signed up', DEMO: 'Demo booking', WHATSAPP: 'WhatsApp', WEBSITE: 'Website', REFERRAL: 'Referral', MANUAL: 'Added by hand', OTHER: 'Other',
};
const SOURCES = Object.keys(SOURCE_LABELS) as SalesSource[];

// ---- days in India time ---------------------------------------------------

/** YYYY-MM-DD in IST for an instant. */
export function istDay(d: Date): string {
  return new Date(d.getTime() + IST_MS).toISOString().slice(0, 10);
}
/** 00:00 IST on that day, as an instant. */
export function istStart(day: string): Date {
  return new Date(Date.parse(`${day}T00:00:00Z`) - IST_MS);
}
/** The day `n` days after `day` (YYYY-MM-DD). */
export function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
function validDay(s: string): boolean {
  if (!DAY_RE.test(s)) return false;
  const t = Date.parse(`${s}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s;
}

export interface Period { from: string; to: string; start: Date; end: Date }

/** The period from the query (both days included), or a 400. */
export function parsePeriod(q: { from?: unknown; to?: unknown }, now = new Date()): Period {
  const raw = (x: unknown) => (x === undefined || x === null || x === '' ? undefined : String(x));
  const toIn = raw(q.to);
  const fromIn = raw(q.from);
  const to = toIn ?? istDay(now);
  if (!validDay(to)) throw new BadRequestError('Use a date like 2026-12-31 for "to".', { code: 'bad_date' });
  const from = fromIn ?? `${to.slice(0, 7)}-01`;
  if (!validDay(from)) throw new BadRequestError('Use a date like 2026-12-01 for "from".', { code: 'bad_date' });
  if (from > to) throw new BadRequestError('"from" must be on or before "to".', { code: 'bad_range' });
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;
  if (days > MAX_DAYS) throw new BadRequestError(`Choose at most ${MAX_DAYS} days.`, { code: 'range_too_long' });
  return { from, to, start: istStart(from), end: istStart(addDays(to, 1)) };
}

// ---- the numbers ----------------------------------------------------------

const GIVEN_REASONS = ['manual', 'round_robin', 'demo_booking'];
const LOST_TITLE = `%→ ${STAGES.LOST.label}`;
const BOOKED = ['SCHEDULED', 'HELD', 'NO_SHOW'];

interface MetricRow {
  user_id: string;
  assigned: number; accepted: number; returned: number;
  booked: number; held: number; no_shows: number; forms_missing: number;
  won: number; won_value: string | number | null; lost: number;
}
interface MedianRow { user_id: string | null; total: boolean; med_accept: number | null; med_first: number | null }

const round1 = (x: number | null | undefined) => (x == null ? null : Math.round(Number(x) * 10) / 10);

/**
 * The per-person rows for a period. `ids` = only these people (null = all).
 * Returns a row for everyone with a number, plus medians per person and for
 * all of them together.
 */
async function metrics(sql: Sql, p: Period, ids: string[] | null): Promise<{ rows: MetricRow[]; medians: MedianRow[] }> {
  const only = (col: Frag) => (ids ? sql`${col} = any(${ids}::uuid[])` : sql`${col} is not null`);
  const rows = await sql<MetricRow[]>`
    with
    gv as (
      select a.to_user_id as user_id, count(*)::int as n from crm_lead_assignments a
      where a.reason = any(${GIVEN_REASONS}::text[]) and a.created_at >= ${p.start} and a.created_at < ${p.end} and ${only(sql`a.to_user_id`)}
      group by 1),
    acc as (
      select a.to_user_id as user_id, count(*)::int as n from crm_lead_assignments a
      where a.reason = 'accepted' and a.created_at >= ${p.start} and a.created_at < ${p.end} and ${only(sql`a.to_user_id`)}
      group by 1),
    ret as (
      select a.from_user_id as user_id, count(*)::int as n from crm_lead_assignments a
      where a.reason in ('returned', 'accept_timeout') and a.created_at >= ${p.start} and a.created_at < ${p.end} and ${only(sql`a.from_user_id`)}
      group by 1),
    mt as (
      select m.assigned_to_id as user_id, count(*)::int as booked,
        count(*) filter (where m.status = 'HELD')::int as held,
        count(*) filter (where m.status = 'NO_SHOW')::int as no_shows,
        count(*) filter (where m.status = 'SCHEDULED' and m.outcome is null
          and (m.starts_at + make_interval(mins => m.duration_min) < now() or m.checkout_at is not null))::int as forms_missing
      from crm_meetings m
      where m.status = any(${BOOKED}::text[]) and m.starts_at >= ${p.start} and m.starts_at < ${p.end} and ${only(sql`m.assigned_to_id`)}
      group by 1),
    wn as (
      select l.assigned_to_id as user_id, count(*)::int as n, coalesce(sum(l.deal_value), 0) as value from crm_leads l
      where l.stage = 'WON' and l.won_at >= ${p.start} and l.won_at < ${p.end} and ${only(sql`l.assigned_to_id`)}
      group by 1),
    ls as (
      select l.assigned_to_id as user_id, count(*)::int as n from crm_leads l
      cross join lateral (
        select max(a.created_at) as at from crm_activities a
        where a.lead_id = l.id and a.type = 'STAGE_CHANGE' and a.title like ${LOST_TITLE}) x
      where l.stage = 'LOST' and ${only(sql`l.assigned_to_id`)} and x.at >= ${p.start} and x.at < ${p.end}
      group by 1),
    who as (
      select user_id from gv union select user_id from acc union select user_id from ret
      union select user_id from mt union select user_id from wn union select user_id from ls)
    select w.user_id,
      coalesce(gv.n, 0) as assigned, coalesce(acc.n, 0) as accepted, coalesce(ret.n, 0) as returned,
      coalesce(mt.booked, 0) as booked, coalesce(mt.held, 0) as held, coalesce(mt.no_shows, 0) as no_shows, coalesce(mt.forms_missing, 0) as forms_missing,
      coalesce(wn.n, 0) as won, coalesce(wn.value, 0) as won_value, coalesce(ls.n, 0) as lost
    from who w
    left join gv on gv.user_id = w.user_id left join acc on acc.user_id = w.user_id left join ret on ret.user_id = w.user_id
    left join mt on mt.user_id = w.user_id left join wn on wn.user_id = w.user_id left join ls on ls.user_id = w.user_id`;

  const medians = await sql<MedianRow[]>`
    with given as (
      select a.id, a.lead_id, a.to_user_id as user_id, a.created_at from crm_lead_assignments a
      where a.reason = any(${GIVEN_REASONS}::text[]) and a.created_at >= ${p.start} and a.created_at < ${p.end} and ${only(sql`a.to_user_id`)}
    ),
    timed as (
      select g.user_id,
        (select case when n.reason = 'accepted' and n.to_user_id = g.user_id
                  then (extract(epoch from n.created_at - g.created_at) / 60)::float8 end
           from crm_lead_assignments n
           where n.lead_id = g.lead_id and (n.created_at, n.id) > (g.created_at, g.id)
           order by n.created_at, n.id limit 1) as accept_min,
        (extract(epoch from least(
          (select min(x.created_at) from crm_activities x
             where x.lead_id = g.lead_id and x.user_id = g.user_id and x.type in ('CALL', 'NOTE', 'MESSAGE') and x.created_at >= g.created_at),
          (select min(c.created_at) from crm_messages c
             where c.lead_id = g.lead_id and c.sent_by = g.user_id and c.direction = 'OUT' and c.created_at >= g.created_at),
          (select min(m.outcome_at) from crm_meetings m
             where m.lead_id = g.lead_id and m.outcome_by_id = g.user_id and m.outcome_at >= g.created_at)
        ) - g.created_at) / 60)::float8 as first_min
      from given g
    )
    select user_id, (grouping(user_id) = 1) as total,
      percentile_cont(0.5) within group (order by accept_min) as med_accept,
      percentile_cont(0.5) within group (order by first_min) as med_first
    from timed group by grouping sets ((user_id), ())`;
  return { rows, medians };
}

const ZERO: SalesNumbersRow = {
  assigned: 0, accepted: 0, returned: 0, medianAcceptMin: null, medianFirstResponseMin: null,
  meetingsBooked: 0, meetingsHeld: 0, noShows: 0, formsMissing: 0, won: 0, lost: 0, conversion: null, wonValue: 0,
};

function toRow(m: MetricRow | undefined, med: MedianRow | undefined): SalesNumbersRow {
  if (!m) return { ...ZERO, medianAcceptMin: round1(med?.med_accept), medianFirstResponseMin: round1(med?.med_first) };
  return {
    assigned: m.assigned, accepted: m.accepted, returned: m.returned,
    medianAcceptMin: round1(med?.med_accept), medianFirstResponseMin: round1(med?.med_first),
    meetingsBooked: m.booked, meetingsHeld: m.held, noShows: m.no_shows, formsMissing: m.forms_missing,
    won: m.won, lost: m.lost, conversion: m.assigned ? m.won / m.assigned : null, wonValue: Number(m.won_value ?? 0),
  };
}

function sumRows(rows: SalesNumbersRow[], med: MedianRow | undefined): SalesNumbersRow {
  const t = { ...ZERO };
  for (const r of rows) {
    t.assigned += r.assigned; t.accepted += r.accepted; t.returned += r.returned;
    t.meetingsBooked += r.meetingsBooked; t.meetingsHeld += r.meetingsHeld; t.noShows += r.noShows; t.formsMissing += r.formsMissing;
    t.won += r.won; t.lost += r.lost; t.wonValue += r.wonValue;
  }
  t.conversion = t.assigned ? t.won / t.assigned : null;
  t.medianAcceptMin = round1(med?.med_accept);
  t.medianFirstResponseMin = round1(med?.med_first);
  return t;
}

/** Who the numbers are about: [me] for a rep, [userId] or null (everyone) for a manager. */
async function scopeIds(sql: Sql, v: Viewer, userId?: string | null): Promise<string[] | null> {
  if (!isManager(v)) {
    if (userId && userId !== v.id) throw new NotFoundError('Person not found');
    return [v.id];
  }
  if (!userId) return null;
  const [u] = await sql<{ id: string }[]>`
    select u.id from users u where u.id = ${userId}::uuid and (u.sales_role is not null or u.is_superadmin)`;
  if (!u) throw new NotFoundError('Person not found');
  return [u.id];
}

export async function salesNumbers(v: Viewer, q: { from?: unknown; to?: unknown; userId?: string | null }, now = new Date()): Promise<SalesNumbers> {
  const p = parsePeriod(q, now);
  const sql = sqlOrThrow();
  const ids = await scopeIds(sql, v, q.userId);
  const { rows, medians } = await metrics(sql, p, ids);

  // Everyone shown: the asked-for people, or the team (not removed) plus anyone with a number.
  const shown = ids ?? [...new Set([
    ...(await sql<{ id: string }[]>`
      select u.id from users u join sales_staff s on s.user_id = u.id where u.sales_role is not null and s.removed_at is null`).map((r) => r.id),
    ...rows.map((r) => r.user_id),
  ])];
  const users = shown.length ? await sql<{ id: string; name: string; sales_role: 'rep' | 'manager' | null }[]>`
    select id, name, sales_role from users where id = any(${shown}::uuid[])` : [];
  const people: SalesNumbersPerson[] = users.map((u) => ({
    userId: u.id, name: u.name, role: (u.sales_role ?? 'owner') as SalesViewerRole,
    ...toRow(rows.find((r) => r.user_id === u.id), medians.find((m) => !m.total && m.user_id === u.id)),
  }));
  // Busiest first (deals given, then won), then by name.
  people.sort((a, b) => b.assigned - a.assigned || b.won - a.won || a.name.localeCompare(b.name) || a.userId.localeCompare(b.userId));
  const total = sumRows(people, medians.find((m) => m.total));

  const [bySource, byMode] = await Promise.all([sourceBreakdown(sql, p, ids), modeBreakdown(sql, p, ids)]);
  return { from: p.from, to: p.to, people, total, bySource, byMode };
}

async function sourceBreakdown(sql: Sql, p: Period, ids: string[] | null): Promise<SalesNumbers['bySource']> {
  const scope = ids ? sql`l.assigned_to_id = any(${ids}::uuid[])` : sql`true`;
  const rows = await sql<{ source: SalesSource; leads: number; won: number }[]>`
    select l.source, count(*)::int as leads, count(*) filter (where l.stage = 'WON')::int as won
    from crm_leads l where l.created_at >= ${p.start} and l.created_at < ${p.end} and ${scope}
    group by 1`;
  return SOURCES.flatMap((source) => {
    const r = rows.find((x) => x.source === source);
    if (!r) return [];
    return [{ source, label: SOURCE_LABELS[source], leads: r.leads, won: r.won, conversion: r.leads ? r.won / r.leads : null }];
  }).sort((a, b) => b.leads - a.leads);
}

async function modeBreakdown(sql: Sql, p: Period, ids: string[] | null): Promise<SalesNumbers['byMode']> {
  // As meetingScope: their own meetings, and the unowned ones on their own leads.
  const scope = ids
    ? sql`(m.assigned_to_id = any(${ids}::uuid[]) or (m.assigned_to_id is null and l.assigned_to_id = any(${ids}::uuid[])))`
    : sql`true`;
  const rows = await sql<{ mode: SalesMeetingMode; booked: number; held: number; won: number }[]>`
    select m.mode, count(*)::int as booked, count(*) filter (where m.status = 'HELD')::int as held,
      count(distinct m.lead_id) filter (where l.stage = 'WON')::int as won
    from crm_meetings m join crm_leads l on l.id = m.lead_id
    where m.status = any(${BOOKED}::text[]) and m.starts_at >= ${p.start} and m.starts_at < ${p.end} and ${scope}
    group by 1`;
  return MEETING_MODES.flatMap(({ key, label }) => {
    const r = rows.find((x) => x.mode === key);
    return r ? [{ mode: key, label, booked: r.booked, held: r.held, won: r.won }] : [];
  });
}

// ---- preferences (GET/PATCH /me/preferences) ------------------------------

export async function preferences(v: Viewer): Promise<SalesPreferences> {
  const teamMorningEmail = (await readTeamSettings()).morningEmail;
  if (v.role === 'owner') return { morningEmail: false, teamMorningEmail };
  const sql = sqlOrThrow();
  const [r] = await sql<{ morning_email: boolean }[]>`
    select morning_email from sales_staff where user_id = ${v.id}::uuid and removed_at is null`;
  return { morningEmail: !!r?.morning_email, teamMorningEmail };
}

export async function setPreferences(v: Viewer, patch: { morningEmail?: boolean }): Promise<SalesPreferences> {
  if (v.role === 'owner') throw new BadRequestError('Only sales staff have a morning email', { code: 'staff_only' });
  const sql = sqlOrThrow();
  if (patch.morningEmail !== undefined) {
    const done = await sql`
      update sales_staff set morning_email = ${patch.morningEmail} where user_id = ${v.id}::uuid and removed_at is null returning user_id`;
    if (!done.length) throw new BadRequestError('Only sales staff have a morning email', { code: 'staff_only' });
  }
  return preferences(v);
}
