/**
 * Superadmin command center (build-docs/features/admin-command-center.md).
 * GET /admin/command-center: what needs the owner today, with deep links,
 * plus the lead counts and sign-up channels the Overview shows.
 *
 * Read-only. Every bucket runs on its own and is tolerant: if its table is
 * missing (another branch not deployed yet) or the query fails, the bucket
 * comes back `unavailable` and the rest still answer.
 */
import type {
  AdminCommandCenter, CameFrom, CommandBucket, CommandBucketKey, CommandItem, CommandSeverity, LeadResponseTime,
  MetaAdsSpend, MetaAdsSpendInput, TrafficChannel, UnpaidSignup,
} from '@lexdraft/types';
import { db } from '../db/client';
import { logger } from '../logger';
import { FREE_NOW, PAID_NOW } from '../lib/paid-now';
import { dateOnly, istDateOnly } from '../lib/date-only';
import { serverFaultSql } from './error-log.service';
import { internalDemo, internalFirm, internalLead, internalLists, paidNowReal, realInvoice, realPlanPayment } from '../lib/internal-accounts';
import { leadHasFreeAccount, leadLastPersonContact, leadNotContacted, personContactActivity } from '../lib/sales/person-contact';
import { DEMO_ACTION_LABELS, demoActionReasonSql, type DemoActionReason } from '../lib/demo-action';
import { firmCustomerStatus, firmOwnerJoin, firmStatusColumns } from '../lib/firm-status';
import { CHANNEL_LABELS, channelOfCameFrom } from '../lib/traffic-channel';
import { BOARD_STAGES, CLOSED_STAGES, STAGES } from '../lib/sales/stages';
import { planName } from './firm360.service';
import { istLastDays, signupsIn } from '../lib/signups';

type Sql = NonNullable<ReturnType<typeof db>>;

export const SOURCE_LABELS: Record<string, string> = {
  SIGNUP: 'Sign-up', DEMO: 'Demo booking', WHATSAPP: 'WhatsApp', WEBSITE: 'Website',
  REFERRAL: 'Referral', MANUAL: 'Added by hand', OTHER: 'Other',
};

const PAYMENT_PROBLEM: Record<string, string> = {
  payment_failed: 'Payment failed',
  on_hold: 'Subscription on hold',
  payment_mismatch: 'Paid amount did not match',
};

const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
const iso = (d: Date | string | null | undefined) => (d == null ? null : new Date(d).toISOString());

interface BucketMeta { label: string; hint: string; to: string; severity: CommandSeverity }

/** The Error log filtered like the "New errors (24 hours)" bucket: last 24 hours, unresolved, server faults. */
export const ERRORS_24H_LINK = '/admin/errors?hours=24&resolved=false&kind=faults';
/** The 403s of the last 24 hours, unresolved (the bucket's second line). */
export const FORBIDDEN_24H_LINK = '/admin/errors?hours=24&resolved=false&kind=user&status=403';

/** Fixed order on screen: money and people first, housekeeping last. */
export const BUCKETS: Record<CommandBucketKey, BucketMeta> = {
  payment_not_reflected: { label: 'Payment not reflected', hint: 'A real plan payment or GST invoice in the last 35 days, but the firm is not counted as paying (no running paid plan or no monthly revenue recorded). Check the firm’s plan: the payment may not have been applied.', to: '/admin/billing?focus=payment_not_reflected', severity: 'urgent' },
  payment_problems:     { label: 'Payment problems', hint: 'Failed, on hold or wrong amount in the last 30 India days, not paid since.', to: '/admin/billing?focus=payment_problems', severity: 'urgent' },
  leads_uncontacted:    { label: 'Leads nobody has contacted', hint: 'Open leads (any stage before Paid) that came in over 24 hours ago and nobody at DifAi has reached: no call that got through, no message by a person, and no person moved them to Contacted or later or marked their demo contacted, done or won (a message from them, an automation or a call with no answer does not count).', to: '/admin/sales/leads?contact=none', severity: 'urgent' },
  followups_due:        { label: 'Follow-ups due', hint: 'Open leads whose follow-up is overdue or due today (leads with a free account running count as converted).', to: '/admin/sales/leads?followUp=due', severity: 'today' },
  sales_tasks:          { label: 'Sales tasks due', hint: 'Open tasks that are overdue or due today.', to: '/admin/sales/tasks', severity: 'today' },
  demos_action:         { label: 'Demos needing action', hint: 'Booked demos whose time passed over an hour ago with no outcome marked, and requests with no time booked that are still new after 24 hours. Internal / test bookings left out.', to: '/admin/demo-requests?action=1', severity: 'today' },
  demos:                { label: 'Demo calls', hint: 'Booked demos today and in the next 7 days.', to: '/admin/demo-requests', severity: 'today' },
  plans_ending:         { label: 'Plans ending in 7 days', hint: 'Paid plans running now that end in 7 days: remind them to renew before access stops.', to: '/admin/billing?focus=plans_ending', severity: 'today' },
  free_accounts:        { label: 'Free accounts', hint: 'Free accounts given by DifAi, running now. Check each is still meant to be free.', to: '/admin/complimentary', severity: 'info' },
  templates_unapproved: { label: 'WhatsApp messages without an approved template', hint: 'They can only go out within 24 hours of the person’s last message until a Meta-approved template is linked.', to: '/admin/sales/templates', severity: 'info' },
  errors_24h:           { label: 'New errors (24 hours)', hint: 'Unresolved server faults (5xx and background jobs) in the last 24 hours, grouped by message. Normal messages to users (4xx, e.g. "Agree to the Terms") are not counted; access denied (403) is shown apart.', to: ERRORS_24H_LINK, severity: 'info' },
};
export const BUCKET_ORDER = Object.keys(BUCKETS) as CommandBucketKey[];

interface BucketData { count: number; items: CommandItem[]; hint?: string; severity?: CommandSeverity; extra?: CommandBucket['extra'] }

/** End of today in India, as a timestamptz expression is awkward to share; compute it in JS. */
export function endOfTodayIst(now = new Date()): Date {
  const IST = 5.5 * 3600_000;
  const local = new Date(now.getTime() + IST);
  const end = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + 1);
  return new Date(end - IST);
}

/** Start of an India calendar day, `offsetDays` from today (0 = today 00:00 IST). */
export function istDayStart(offsetDays = 0, now = new Date()): Date {
  const IST = 5.5 * 3600_000;
  const local = new Date(now.getTime() + IST);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + offsetDays) - IST);
}

const total = (rows: Array<{ total?: number }>) => (rows.length ? Number(rows[0]!.total ?? 0) : 0);

async function attempt<T>(what: string, fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (err) {
    logger.warn({ err, what }, 'admin command center: part unavailable');
    return null;
  }
}

// ---- buckets ------------------------------------------------------------------

/** `limit`: items to return (the Overview shows 5; a Billing focus list asks for all, FOCUS_LIMIT). */
const readers: Record<CommandBucketKey, (sql: Sql, endOfToday: Date, limit?: number) => Promise<BucketData>> = {
  async leads_uncontacted(sql) {
    const rows = await sql<{ id: string; name: string; source: string; city: string | null; created_at: Date; total: number }[]>`
      select l.id, l.name, l.source, l.city, l.created_at, count(*) over()::int as total
      from crm_leads l
      where ${leadNotContacted(sql, 'l')} and not ${internalLead(sql, 'l')}
      order by l.created_at asc limit 5`;
    return {
      count: total(rows),
      items: rows.map((r) => ({
        id: r.id, title: r.name, at: iso(r.created_at), to: `/admin/sales?lead=${r.id}`,
        detail: [SOURCE_LABELS[r.source] ?? r.source, r.city].filter(Boolean).join(' · '),
      })),
    };
  },

  async followups_due(sql, endOfToday) {
    const rows = await sql<{ id: string; name: string; stage: string; next_follow_up_at: Date; total: number; overdue: number }[]>`
      select l.id, l.name, l.stage, l.next_follow_up_at,
             count(*) over()::int as total,
             (count(*) filter (where l.next_follow_up_at < now()) over())::int as overdue
      from crm_leads l
      where l.next_follow_up_at is not null and l.next_follow_up_at < ${endOfToday}
        and l.stage <> all(${CLOSED_STAGES}::text[]) and not ${internalLead(sql, 'l')}
        -- A free account given by DifAi counts as converted (lib/sales/person-contact).
        and not ${leadHasFreeAccount(sql, 'l')}
      order by l.next_follow_up_at asc limit 5`;
    const overdue = rows.length ? Number(rows[0]!.overdue) : 0;
    const now = Date.now();
    return {
      count: total(rows),
      severity: overdue > 0 ? 'urgent' : 'today',
      hint: overdue > 0 ? `${overdue} overdue, the rest due today.` : undefined,
      items: rows.map((r) => ({
        id: r.id, title: r.name, at: iso(r.next_follow_up_at), to: `/admin/sales?lead=${r.id}`,
        detail: `${new Date(r.next_follow_up_at).getTime() < now ? 'Overdue' : 'Due today'} · ${STAGES[r.stage as keyof typeof STAGES]?.label ?? r.stage}`,
      })),
    };
  },

  async sales_tasks(sql, endOfToday) {
    const rows = await sql<{ id: string; title: string; due_at: Date; priority: string; lead_id: string | null; lead_name: string | null; total: number }[]>`
      select t.id, t.title, t.due_at, t.priority, t.lead_id, l.name as lead_name, count(*) over()::int as total
      from crm_tasks t left join crm_leads l on l.id = t.lead_id
      where not t.done and t.due_at < ${endOfToday}
        -- Tasks for internal / test leads or firms are left out (lib/internal-accounts).
        and (l.id is null or not ${internalLead(sql, 'l')})
        and not exists (select 1 from firms tf where tf.id = t.firm_id and ${internalFirm(sql, 'tf')})
      order by (t.priority = 'HIGH') desc, t.due_at asc limit 5`;
    const now = Date.now();
    return {
      count: total(rows),
      items: rows.map((r) => ({
        id: r.id, title: r.title, at: iso(r.due_at),
        to: r.lead_id ? `/admin/sales?lead=${r.lead_id}` : '/admin/sales/tasks',
        // Overdue: "Late since 27 Dec" (the card reads detail then time).
        detail: [r.lead_name, r.priority === 'HIGH' ? 'High priority' : null, new Date(r.due_at).getTime() < now ? 'Late since' : null]
          .filter(Boolean).join(' · ') || null,
      })),
    };
  },

  async demos_action(sql, _endOfToday, limit = 5) {
    // lib/demo-action: the time passed (over 1 h) with no outcome, or no time booked and still new after 24 h.
    const rows = await sql<{ id: string; name: string; firm_name: string | null; scheduled_at: Date | null; submitted_at: Date; reason: DemoActionReason; total: number; passed: number }[]>`
      select x.*, count(*) over()::int as total, (count(*) filter (where x.reason = 'time_passed') over())::int as passed
      from (
        select d.id, d.name, d.firm_name, d.scheduled_at, d.submitted_at, ${demoActionReasonSql(sql, 'd')} as reason
        from demo_requests d where not ${internalDemo(sql, 'd')}
      ) x
      where x.reason is not null
      order by (x.reason = 'time_passed') desc, coalesce(x.scheduled_at, x.submitted_at) asc limit ${limit}`;
    const count = total(rows);
    const passed = rows.length ? Number(rows[0]!.passed) : 0;
    return {
      count,
      hint: count ? `${passed} with the time passed and no outcome, ${count - passed} not scheduled yet.` : undefined,
      items: rows.map((r) => ({
        id: r.id, title: r.name, to: '/admin/demo-requests?action=1',
        detail: [DEMO_ACTION_LABELS[r.reason], r.firm_name].filter(Boolean).join(' · '),
        at: iso(r.reason === 'time_passed' ? r.scheduled_at : r.submitted_at),
      })),
    };
  },

  async demos(sql, endOfToday) {
    const rows = await sql<{ id: string; name: string; firm_name: string | null; scheduled_at: Date; total: number; today: number }[]>`
      select d.id, d.name, d.firm_name, d.scheduled_at,
             count(*) over()::int as total,
             (count(*) filter (where d.scheduled_at < ${endOfToday}) over())::int as today
      from demo_requests d
      where d.scheduled_at is not null and d.scheduled_at >= now() - interval '1 hour'
        and d.scheduled_at < now() + interval '7 days' and d.status in ('new', 'contacted')
        and not ${internalDemo(sql, 'd')}
      order by d.scheduled_at asc limit 5`;
    const today = rows.length ? Number(rows[0]!.today) : 0;
    const count = total(rows);
    return {
      count,
      severity: today > 0 ? 'today' : 'info',
      hint: count ? `${today} today, ${count - today} later this week.` : undefined,
      items: rows.map((r) => ({ id: r.id, title: r.name, detail: r.firm_name, at: iso(r.scheduled_at), to: '/admin/demo-requests' })),
    };
  },

  async plans_ending(sql, _endOfToday, limit = 5) {
    // Same rule as Billing "Renewal due": paid and running now (PAID_NOW), real
    // customers only. Free accounts ending in 14 days are their own line.
    const [paid, free] = await Promise.all([
      sql<{ id: string; name: string; selected_plan: string | null; custom_plan_name: string | null; renews_at: Date; mrr: number; total: number }[]>`
        select f.id, f.name, f.selected_plan, f.custom_plan_name, f.renews_at, coalesce(f.mrr_inr, 0)::int as mrr,
               count(*) over()::int as total
        from firms f
        where ${paidNowReal(sql)} and f.renews_at <= now() + interval '7 days'
        order by f.renews_at asc limit ${limit}`,
      sql<{ id: string; name: string; selected_plan: string | null; custom_plan_name: string | null; until: Date; total: number }[]>`
        select f.id, f.name, f.selected_plan, f.custom_plan_name, f.complimentary_until as until, count(*) over()::int as total
        from firms f
        where ${sql.unsafe(FREE_NOW)} and f.complimentary_until <= now() + interval '14 days' and not ${internalFirm(sql, 'f')}
        order by f.complimentary_until asc limit ${limit}`,
    ]);
    const freeN = total(free);
    return {
      count: total(paid),
      items: paid.map((r) => ({
        id: r.id, title: r.name, at: dateOnly(r.renews_at), to: `/admin/firms/${r.id}`,
        detail: `${planName(r.selected_plan, r.custom_plan_name, false)} · ${inr(r.mrr)} a month`,
      })),
      extra: freeN ? {
        label: 'Free accounts ending in 14 days (not counted above)',
        count: freeN,
        to: '/admin/complimentary',
        items: free.map((r) => ({
          id: `free:${r.id}`, title: r.name, at: istDateOnly(r.until), to: `/admin/firms/${r.id}`,
          detail: `Free account ends · ${planName(r.selected_plan, r.custom_plan_name, false)}`,
        })),
      } : undefined,
    };
  },

  async payment_problems(sql, _endOfToday, limit = 5) {
    // The last 30 India calendar days (lib/signups istLastDays), like every other day count.
    const rows = await sql<{ id: string; firm_id: string; name: string; kind: string; amount_inr: number | null; created_at: Date; total: number }[]>`
      with p as (
        select distinct on (e.firm_id) e.id, e.firm_id, e.kind, e.amount_inr, e.created_at
        from billing_events e
        where e.kind in ('payment_failed', 'on_hold', 'payment_mismatch') and e.created_at >= ${istLastDays(30).start}
          and not exists (select 1 from billing_events s where s.firm_id = e.firm_id
                          and s.kind in ('subscription_active', 'renewed', 'plan_changed') and s.created_at > e.created_at)
        order by e.firm_id, e.created_at desc
      )
      select p.id, p.firm_id, f.name, p.kind, p.amount_inr, p.created_at, count(*) over()::int as total
      from p join firms f on f.id = p.firm_id
      where not ${internalFirm(sql, 'f')}
      order by p.created_at desc limit ${limit}`;
    return {
      count: total(rows),
      items: rows.map((r) => ({
        id: r.id, title: r.name, at: iso(r.created_at), to: `/admin/firms/${r.firm_id}`,
        detail: [PAYMENT_PROBLEM[r.kind] ?? r.kind, r.amount_inr ? inr(r.amount_inr) : null].filter(Boolean).join(' · '),
      })),
    };
  },

  async payment_not_reflected(sql, _endOfToday, limit = 5) {
    // Money self-check: a real plan payment (realPlanPayment) or a real GST invoice (realInvoice) in the
    // last 35 India days by a real firm that is NOT counted as paying (PAID_NOW). Expected 0: it catches a
    // payment hook that did not set the plan / mrr_inr. Not flagged: the plan ran its course after the
    // payment (renews_at after the payment and passed), it was cancelled / expired after the payment,
    // or the firm is suspended (an owner decision).
    const since = istLastDays(35).start;
    const rows = await sql<{ id: string; name: string; paid_at: Date; paise: string | number | null; mrr: number | null; total: number }[]>`
      with pay as (
        select e.firm_id, e.created_at as at, coalesce(e.amount_paise, e.amount_inr * 100) as paise
        from billing_events e join firms f on f.id = e.firm_id
        where e.created_at >= ${since} and ${realPlanPayment(sql, 'e', 'f')}
        union all
        select i.firm_id, i.issued_at, i.total_paise
        from subscription_invoices i where i.issued_at >= ${since} and ${realInvoice(sql, 'i')}
      ), last as (
        select distinct on (firm_id) firm_id, at, paise from pay order by firm_id, at desc
      )
      select f.id, f.name, last.at as paid_at, last.paise, f.mrr_inr as mrr, count(*) over()::int as total
      from last join firms f on f.id = last.firm_id
      where not ${internalFirm(sql, 'f')} and not (${sql.unsafe(PAID_NOW)}) and f.status <> 'suspended'
        and not (f.renews_at is not null and f.renews_at > last.at and f.renews_at <= now())
        and not exists (select 1 from billing_events x where x.firm_id = f.id and x.kind in ('cancelled', 'expired') and x.created_at > last.at)
      order by last.at desc limit ${limit}`;
    return {
      count: total(rows),
      items: rows.map((r) => ({
        id: `pnr:${r.id}`, title: r.name, at: iso(r.paid_at), to: `/admin/firms/${r.id}`,
        detail: [r.paise != null ? `${inr(Number(r.paise) / 100)} paid` : 'Paid', `not counted as paying (MRR ${inr(Number(r.mrr ?? 0))})`].join(' · '),
      })),
    };
  },

  async free_accounts(sql) {
    // One rule with Billing, the plan table and the Free accounts page:
    // FREE_NOW (marked complimentary, running, not ended). A ₹0 plan that is
    // not a free account (e.g. a ₹1 test-code plan) is not counted. Internal left out.
    const rows = await sql<{ id: string; name: string; selected_plan: string | null; custom_plan_name: string | null; until: Date | null; total: number }[]>`
      select f.id, f.name, f.selected_plan, f.custom_plan_name, f.complimentary_until as until, count(*) over()::int as total
      from firms f
      where ${sql.unsafe(FREE_NOW)} and not ${internalFirm(sql, 'f')}
      order by f.complimentary_until asc nulls last limit 5`;
    return {
      count: total(rows),
      items: rows.map((r) => ({
        id: r.id, title: r.name, at: istDateOnly(r.until), to: `/admin/firms/${r.id}`,
        detail: `${planName(r.selected_plan, r.custom_plan_name, false)} · ${r.until ? 'free until' : 'free, no end date'}`,
      })),
    };
  },

  async templates_unapproved(sql) {
    const rows = await sql<{ id: string; name: string; key: string; total: number }[]>`
      select t.id, t.name, t.key, count(*) over()::int as total
      from crm_message_templates t
      where t.active and coalesce(btrim(t.wasi_template), '') = ''
      order by t.name asc limit 5`;
    return {
      count: total(rows),
      // The template's name only: its key (signup_day0) means nothing to a person.
      items: rows.map((r) => ({ id: r.id, title: r.name, detail: null, at: null, to: '/admin/sales/templates' })),
    };
  },

  async errors_24h(sql) {
    // Access denied (403) is a message to the user, not a server fault: shown as a second line so a
    // broken screen (everyone refused) is not hidden; the main count keeps its definition.
    const forbidden = await sql<{ path: string; n: number; last_at: Date; total: number }[]>`
      select coalesce(e.path, '—') as path, count(*)::int as n, max(e.occurred_at) as last_at, (sum(count(*)) over())::int as total
      from error_log e
      where e.occurred_at > now() - interval '24 hours' and e.resolved_at is null and e.status = 403
      group by coalesce(e.path, '—')
      order by n desc, last_at desc limit 5`;
    const forbiddenN = total(forbidden);
    const extra: CommandBucket['extra'] = forbiddenN ? {
      label: 'access denied (403) in 24 h, not in the count above', count: forbiddenN, to: FORBIDDEN_24H_LINK, plus: true,
      items: forbidden.map((r, i) => ({
        id: `403:${i}`, title: r.path, at: iso(r.last_at), to: FORBIDDEN_24H_LINK, detail: r.n === 1 ? 'once' : `${r.n} times`,
      })),
    } : undefined;
    const rows = await sql<{ id: string; error_name: string; message: string; n: number; last_at: Date; total: number }[]>`
      select min(e.id::text) as id, e.error_name, left(e.error_message, 140) as message,
             count(*)::int as n, max(e.occurred_at) as last_at, (sum(count(*)) over())::int as total
      from error_log e
      where e.occurred_at > now() - interval '24 hours' and e.resolved_at is null
        and ${serverFaultSql(sql, 'e')}
      group by e.error_name, left(e.error_message, 140)
      order by n desc, last_at desc limit 5`;
    return {
      count: total(rows),
      items: rows.map((r) => ({
        id: r.id, title: r.message || r.error_name, at: iso(r.last_at), to: ERRORS_24H_LINK,
        detail: `${r.error_name} · ${r.n === 1 ? 'once' : `${r.n} times`}`,
      })),
      extra,
    };
  },
};

// ---- leads + sign-up channels ------------------------------------------------

async function readLeads(sql: Sql): Promise<AdminCommandCenter['leads']> {
  // Leads linked to an internal / test account are left out (lib/internal-accounts).
  const real = sql`not ${internalLead(sql, 'l')}`;
  const [bySource, byStage, totals] = await Promise.all([
    sql<{ source: string; n: number }[]>`
      select l.source, count(*)::int as n from crm_leads l where l.stage <> 'DISQUALIFIED' and ${real} group by l.source order by n desc`,
    sql<{ stage: string; n: number; value: number }[]>`
      select l.stage, count(*)::int as n, coalesce(sum(l.value), 0)::float8 as value from crm_leads l where ${real} group by l.stage`,
    sql<{ total: number; new7: number }[]>`
      select (count(*) filter (where l.stage <> 'DISQUALIFIED'))::int as total,
             -- The last 7 India calendar days, today included (like every other day count).
             (count(*) filter (where l.created_at >= ${istDayStart(-6)} and l.stage <> 'DISQUALIFIED'))::int as new7
      from crm_leads l where ${real}`,
  ]);
  const stageRow = new Map(byStage.map((r) => [r.stage, r]));
  return {
    total: Number(totals[0]?.total ?? 0),
    newLast7Days: Number(totals[0]?.new7 ?? 0),
    bySource: bySource.map((r) => ({ key: r.source, label: SOURCE_LABELS[r.source] ?? r.source, count: Number(r.n) })),
    byStage: BOARD_STAGES.map((s) => ({
      key: s, label: STAGES[s].label, count: Number(stageRow.get(s)?.n ?? 0), value: Number(stageRow.get(s)?.value ?? 0),
    })),
  };
}

/** Group came_from values by channel; null = not recorded. */
export function groupSignupChannels(rows: Array<{ came_from: CameFrom | null }>, days: number): NonNullable<AdminCommandCenter['signupChannels']> {
  const counts = new Map<TrafficChannel, number>();
  let unknown = 0;
  for (const r of rows) {
    const ch = channelOfCameFrom(r.came_from);
    if (!ch) { unknown += 1; continue; }
    counts.set(ch, (counts.get(ch) ?? 0) + 1);
  }
  return {
    days,
    total: rows.length,
    unknown,
    rows: [...counts.entries()]
      .map(([channel, count]) => ({ channel, label: CHANNEL_LABELS[channel], count }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
  };
}

async function readSignupChannels(sql: Sql, days = 30, now = new Date()): Promise<AdminCommandCenter['signupChannels']> {
  // The one sign-up set (lib/signups): the founder of each real firm, the last
  // 30 India days, accounts DifAi made itself left out. Same people as the
  // Overview "Sign-ups" tile and Billing "Sign-ups".
  const w = istLastDays(days, now);
  const rows = await sql<{ came_from: CameFrom | null }[]>`select s.came_from from (${signupsIn(sql, w.start, w.end)}) s`;
  return groupSignupChannels(rows, days);
}

// ---- signed up, not paid: the call list --------------------------------------------

const PAID_PLANS = new Set(['advocate', 'chambers', 'law_firm', 'enterprise']);

/** Whole India calendar days between two instants (so "Yesterday" means the IST day before). */
export function istDaysBetween(from: Date, to: Date): number {
  const IST = 5.5 * 3600_000;
  const day = (d: Date) => Math.floor((d.getTime() + IST) / 86_400_000);
  return Math.max(0, day(to) - day(from));
}

/** Firm statuses that count as "Not paid yet" (lib/firm-status): never paid,
 *  trial running, trial ended, payment failed. Same set on the Overview tile,
 *  its breakdown, the Firms list link and the call list. */
export const NOT_PAID_STATUSES = ['unpaid', 'trial', 'trial_ended', 'past_due'] as const;
export type NotPaidStatus = (typeof NOT_PAID_STATUSES)[number];

/** Pure: "Never paid" split by how far they got: left at the payment page (opened it at least once),
 *  picked a paid plan but never opened the payment page, or never picked a plan. Adds up to the input. */
export function neverPaidSplit(rows: Array<{ checkoutStarted: boolean; planPicked: boolean }>): { checkout: number; planNoCheckout: number; noPlan: number } {
  const out = { checkout: 0, planNoCheckout: 0, noPlan: 0 };
  for (const r of rows) {
    if (r.checkoutStarted) out.checkout += 1;
    else if (r.planPicked) out.planNoCheckout += 1;
    else out.noPlan += 1;
  }
  return out;
}

/** Pure: the bucket's leads that are not on the call list, by why (D2: the bucket counts leads,
 *  the call list sign-ups, so a demo booker who never signed up is only in the bucket). */
export function offListReasons(leads: Array<{ id: string; user_id: string | null; demo_request_id: string | null; source: string }>, onList: Set<string>):
  { demoNoSignup: number; noSignup: number; signedUpNotListed: number } {
  const out = { demoNoSignup: 0, noSignup: 0, signedUpNotListed: 0 };
  for (const l of leads) {
    if (onList.has(l.id)) continue;
    if (l.user_id) out.signedUpNotListed += 1;
    else if (l.demo_request_id || l.source === 'DEMO') out.demoNoSignup += 1;
    else out.noSignup += 1;
  }
  return out;
}

async function readUnpaidSignups(sql: Sql, now: Date, days = 90): Promise<AdminCommandCenter['unpaidSignups']> {
  // "Not paid yet": real firms (internal / test left out, lib/internal-accounts)
  // that signed up in the last 90 days and whose one status (lib/firm-status,
  // the Firms list rule) is never paid, trial running, trial ended or payment
  // failed. Free accounts, the free launch plan, paying firms, ended plans,
  // suspended firms and firms with no users are not in it. The first user of
  // each firm signed it up.
  const lists = internalLists();
  const rows = await sql<{
    firm_id: string; status: string | null; plan_status: string | null; free_plan: boolean | null; complimentary: boolean | null;
    complimentary_until: Date | null; complimentary_ended_at: Date | null; complimentary_note: string | null; renews_at: Date | null;
    mrr_inr: number | null; trial_ends_at: Date | null; owner_onboarded_at: Date | null; created_at: Date; payment_problem: boolean;
    user_count: number; internal: boolean;
    user_id: string | null; name: string | null; email: string | null; phone: string | null; selected_plan: string | null;
    custom_plan_name: string | null; checkout_started: boolean; lead_id: string | null; last_contact_at: Date | null; not_contacted: boolean;
  }[]>`
    select f.id as firm_id, f.status, f.plan_status, f.free_plan, f.renews_at, f.mrr_inr, f.created_at,
           f.selected_plan, f.custom_plan_name, ${firmStatusColumns(sql)}, ${internalFirm(sql, 'f', lists)} as internal,
           su.id as user_id, su.name, su.email, coalesce(su.phone, l.phone) as phone,
           -- Last contact by a person (last_contact_at, or an older person-contact row on the timeline).
           l.id as lead_id, ${leadLastPersonContact(sql, 'l')} as last_contact_at,
           -- The bucket's rule exactly (incl. internal leads left out), so this is a part of the bucket.
           coalesce(${leadNotContacted(sql, 'l')} and not ${internalLead(sql, 'l', lists)}, false) as not_contacted,
           exists (select 1 from billing_events e where e.firm_id = f.id and e.kind = 'checkout_started') as checkout_started
    from firms f ${firmOwnerJoin(sql)}
    left join lateral (select u.id, u.name, u.email, u.phone from users u where u.firm_id = f.id order by u.created_at asc limit 1) su on true
    left join lateral (select l.* from crm_leads l where l.user_id = su.id order by l.created_at desc limit 1) l on true
    -- The last 90 India calendar days (today and the 89 before), like every other day count.
    where f.created_at >= ${istLastDays(days, now).start}
    order by f.created_at desc`;
  const notPaid = rows
    .map((r) => ({ r, st: firmCustomerStatus({ ...r, internal: r.internal }, now).status }))
    .filter((x): x is { r: (typeof rows)[number]; st: NotPaidStatus } => (NOT_PAID_STATUSES as readonly string[]).includes(x.st) && !!x.r.user_id);
  const byStatus = Object.fromEntries(NOT_PAID_STATUSES.map((k) => [k, notPaid.filter((x) => x.st === k).length])) as Record<NotPaidStatus, number>;
  // "Never paid", split by how far they got (review round 5).
  const neverPaid = notPaid.filter((x) => x.st === 'unpaid').map((x) => x.r);
  const unpaidSplit = neverPaidSplit(neverPaid.map((r) => ({ checkoutStarted: !!r.checkout_started, planPicked: !!r.selected_plan && PAID_PLANS.has(r.selected_plan) })));
  // The bucket's leads, to say why some of them are not on this list of sign-ups.
  const waiting = await sql<{ id: string; user_id: string | null; demo_request_id: string | null; source: string }[]>`
    select l.id, l.user_id, l.demo_request_id, l.source from crm_leads l
    where ${leadNotContacted(sql, 'l')} and not ${internalLead(sql, 'l', lists)}`;
  const onList = new Set(notPaid.filter((x) => x.r.not_contacted && x.r.lead_id).map((x) => x.r.lead_id!));
  return {
    days,
    total: notPaid.length,
    // The "Leads nobody has contacted" rule (lib/sales/person-contact) on each sign-up's lead.
    uncontacted: notPaid.filter((x) => x.r.not_contacted).length,
    uncontactedLeads: waiting.length,
    uncontactedOffList: offListReasons(waiting, onList),
    byStatus,
    unpaidSplit,
    items: notPaid.slice(0, 25).map(({ r, st }): UnpaidSignup => ({
      userId: r.user_id!,
      firmId: r.firm_id,
      name: r.name ?? '',
      email: r.email ?? '',
      phone: r.phone,
      planPicked: r.selected_plan && PAID_PLANS.has(r.selected_plan) ? planName(r.selected_plan, r.custom_plan_name, false) : null,
      checkoutStarted: !!r.checkout_started,
      signedUpAt: new Date(r.created_at).toISOString(),
      daysSince: istDaysBetween(new Date(r.created_at), now),
      leadId: r.lead_id,
      lastContactAt: iso(r.last_contact_at),
      status: st,
    })),
  };
}

/** Hours from a lead coming in to the first call or message by a person (lib/sales/person-contact: automated
 *  sends and calls with no answer do not count). "Waiting" = the "Leads nobody has contacted" rule, all open leads. */
async function readResponseTime(sql: Sql, days = 90): Promise<LeadResponseTime> {
  const [[r], [w]] = await Promise.all([
    sql<{ leads: number; contacted: number; median_hours: number | null; within24: number; aged24: number }[]>`
    with l as (
      select l.created_at,
             (select min(a.created_at) from crm_activities a
               where a.lead_id = l.id and ${personContactActivity(sql, 'a')}) as first_at
      from crm_leads l
      -- The last 90 India calendar days (lib/signups istLastDays).
      where l.created_at >= ${istLastDays(days).start} and l.stage <> 'DISQUALIFIED'
        and not ${internalLead(sql, 'l')}
    )
    select count(*)::int as leads, count(first_at)::int as contacted,
           (percentile_cont(0.5) within group (order by extract(epoch from (first_at - created_at)) / 3600)
              filter (where first_at is not null))::float8 as median_hours,
           (count(*) filter (where created_at <= now() - interval '24 hours'
                             and first_at is not null and first_at - created_at <= interval '24 hours'))::int as within24,
           (count(*) filter (where created_at <= now() - interval '24 hours'))::int as aged24
    from l`,
    sql<{ waiting: number }[]>`
      select count(*)::int as waiting from crm_leads l where ${leadNotContacted(sql, 'l')} and not ${internalLead(sql, 'l')}`,
  ]);
  return { ...responseTimeOf(days, r), waiting: Number(w?.waiting ?? 0) };
}

/** Pure: "within 24 h" is a share of the leads at least 24 hours old (a lead
 *  from an hour ago has not had its 24 hours yet). */
export function responseTimeOf(days: number, r: { leads: number; contacted: number; median_hours: number | null; within24: number; aged24: number } | undefined): LeadResponseTime {
  const leads = Number(r?.leads ?? 0);
  const contacted = Number(r?.contacted ?? 0);
  const aged = Number(r?.aged24 ?? 0);
  return {
    days,
    leads,
    contacted,
    uncontacted: leads - contacted,
    medianHours: r?.median_hours == null ? null : Math.round(Number(r.median_hours) * 10) / 10,
    within24hRate: aged ? Number(r?.within24 ?? 0) / aged : 0,
    leadsOver24h: aged,
  };
}

// ---- Meta ads spend (typed in by hand) -----------------------------------------------

export const META_ADS_KEY = 'meta_ads_spend';

async function readMetaAds(sql: Sql): Promise<MetaAdsSpend | null> {
  const [r] = await sql<{ value: MetaAdsSpendInput; updated_at: Date }[]>`
    select value, updated_at from platform_settings where key = ${META_ADS_KEY}`;
  if (!r) return null;
  return { dailyInr: Number(r.value.dailyInr) || 0, startedOn: r.value.startedOn, endedOn: r.value.endedOn ?? null, updatedAt: iso(r.updated_at) };
}

// ---- the call -------------------------------------------------------------------

/** Buckets Billing can show in full (?focus=…). */
export const FOCUS_BUCKETS = ['payment_problems', 'plans_ending', 'payment_not_reflected'] as const;
export type FocusBucketKey = (typeof FOCUS_BUCKETS)[number];
export const FOCUS_LIMIT = 200;

export const adminCommandService = {
  async overview(now = new Date()): Promise<AdminCommandCenter> {
    const sql = db();
    const at = now.toISOString();
    if (!sql) {
      return {
        at, buckets: BUCKET_ORDER.map((k) => ({ key: k, ...BUCKETS[k], count: 0, items: [], unavailable: true })),
        unpaidSignups: null, responseTime: null, metaAds: null, leads: null, signupChannels: null,
      };
    }
    const endOfToday = endOfTodayIst(now);
    const [buckets, leads, signupChannels, unpaidSignups, responseTime, metaAds] = await Promise.all([
      Promise.all(BUCKET_ORDER.map(async (key): Promise<CommandBucket> => {
        const meta = BUCKETS[key];
        const data = await attempt(key, () => readers[key](sql, endOfToday));
        if (!data) return { key, ...meta, count: 0, items: [], unavailable: true };
        return { key, label: meta.label, to: meta.to, hint: data.hint ?? meta.hint, severity: data.severity ?? meta.severity, count: data.count, items: data.items,
          ...(data.extra ? { extra: data.extra } : {}) };
      })),
      attempt('leads', () => readLeads(sql)),
      attempt('signup channels', () => readSignupChannels(sql, 30, now)),
      attempt('unpaid sign-ups', () => readUnpaidSignups(sql, now)),
      attempt('response time', () => readResponseTime(sql)),
      attempt('meta ads', () => readMetaAds(sql)),
    ]);
    return { at, buckets, unpaidSignups, responseTime, metaAds, leads, signupChannels };
  },

  /** One to-do bucket with all its items (up to FOCUS_LIMIT): the filtered Billing views the
   *  Overview's "Payment problems" and "Plans ending in 7 days" open. Same rule, same count. */
  async bucket(key: FocusBucketKey, now = new Date()): Promise<CommandBucket> {
    const meta = BUCKETS[key];
    const sql = db();
    if (!sql) return { key, ...meta, count: 0, items: [], unavailable: true };
    const data = await readers[key](sql, endOfTodayIst(now), FOCUS_LIMIT);
    return { key, label: meta.label, to: meta.to, hint: data.hint ?? meta.hint, severity: data.severity ?? meta.severity, count: data.count, items: data.items,
      ...(data.extra ? { extra: data.extra } : {}) };
  },

  async metaAds(): Promise<MetaAdsSpend | null> {
    const sql = db();
    return sql ? readMetaAds(sql) : null;
  },

  async setMetaAds(input: MetaAdsSpendInput, actorId: string): Promise<MetaAdsSpend> {
    const sql = db();
    if (!sql) return { ...input, updatedAt: null };
    const value = { dailyInr: input.dailyInr, startedOn: input.startedOn, endedOn: input.endedOn };
    const [r] = await sql<{ updated_at: Date }[]>`
      insert into platform_settings (key, value, updated_at, updated_by)
      values (${META_ADS_KEY}, ${sql.json(value as never)}, now(), ${actorId}::uuid)
      on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = excluded.updated_by
      returning updated_at`;
    return { ...value, updatedAt: iso(r?.updated_at) };
  },
};
