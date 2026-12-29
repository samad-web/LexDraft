import type { AttentionGroup, DashboardToday, DayHearing } from '@lexdraft/types';
import { db } from '../db/client';
import { authService } from './auth.service';
import { firmIdForUser } from './tenant';
import { resolveFeatures } from './permissions.service';
import { fyBoundaries, inrLabel } from './firm.service';
import { invoiceStatusSql } from './invoices.service';
import { caseIdVisible, caseVisible, linkedRowVisible } from './case-access';

// =============================================================================
// dashboard-today.service
//
// The "advocate's day" dashboard in one read: today's hearings, the coming
// week, what needs attention, and a few practice figures. Read-only; every
// query is scoped by firm_id. Sections the caller can't see (by feature) come
// back null/omitted rather than zero, so the UI never shows a false "0".
// =============================================================================

/** Local-calendar YYYY-MM-DD (not UTC - see hearings.service isoOfLocal). */
function localIso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function dateOnly(v: string | Date | null): string {
  if (!v) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return v.slice(0, 10);
}

const ATTENTION_SAMPLE = 4;

interface HearingRow {
  id: string;
  case_id: string;
  case_label: string;
  hearing_date: string | Date;
  hearing_time: string;
  court: string;
  purpose: string;
  judge: string | null;
  assignee: string | null;
  advocate: string | null;
}

function emptyToday(date: string): DashboardToday {
  return {
    date,
    user: { name: '', role: '' },
    canSeeFirm: false,
    hearingsToday: [],
    hearingsWeek: [],
    attention: [],
    practice: { activeMatters: 0, totalMatters: 0, revenueFY: null, overdueInvoices: null, openLeads: null },
  };
}

export const dashboardTodayService = {
  async today(userId: string | undefined): Promise<DashboardToday> {
    const now = new Date();
    const todayIso = localIso(now);
    // One 7-day horizon for both the week strip and "limitation due soon".
    const weekEndIso = localIso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7));
    const soonIso = weekEndIso;

    const firmId = await firmIdForUser(userId);
    const sql = db();
    if (!userId || !firmId || !sql) return emptyToday(todayIso);

    // Independent reads run together: each is a remote round trip.
    // ---- Hearings: today through +7 days, with the effective advocate. -----
    const hearingRowsP = sql<HearingRow[]>`
      select h.id, h.case_id, h.case_label, h.hearing_date, h.hearing_time,
             h.court, h.purpose, h.judge,
             a.assignee::text as assignee, au.name as advocate
      from hearings h
      join cases c on c.id = h.case_id and c.deleted_at is null
      -- Effective advocate: per-hearing override, else the matter's lead.
      left join lateral (
        select coalesce(h.assigned_to_user_id, (
          select ca.user_id from case_assignments ca
          where ca.case_id = h.case_id and ca.role_on_case = 'lead'
          limit 1
        )) as assignee
      ) a on true
      left join users au on au.id = a.assignee
      where c.firm_id = ${firmId}::uuid
        and c.deleted_at is null
        and ${caseVisible(sql, 'c')}
        and h.hearing_date between ${todayIso}::date and ${weekEndIso}::date
      order by h.hearing_date, h.hearing_time
      limit 300
    `;

    // ---- Attention + practice counts, one row. ------------------------------
    const countsP = sql<Array<{
      limitations: number; objections: number; no_next_date: number;
      reviews: number; esign: number; overdue_tasks: number;
      active_matters: number; total_matters: number; overdue_inv_count: number; overdue_inv_total: number | string;
      revenue_fy: number | string; open_leads: number;
    }>>`
      select
        (select count(*) from limitations l
          where l.firm_id = ${firmId}::uuid
            and l.deadline between ${todayIso}::date and ${soonIso}::date
            and ${linkedRowVisible(sql, { caseIdCol: 'l.case_id', labelCol: 'l.case_label', firmCol: 'l.firm_id' })})::int as limitations,
        (select count(*) from efiling_filings ef
          where ef.firm_id = ${firmId}::uuid and ef.status = 'objected'
            and ${caseIdVisible(sql, 'ef.case_id')})::int as objections,
        (select count(*) from cases c
          where c.firm_id = ${firmId}::uuid and c.kind = 'matter' and c.deleted_at is null
            and c.status = 'Active'
            and (c.next_hearing is null or c.next_hearing < ${todayIso}::date)
            and ${caseVisible(sql, 'c')})::int as no_next_date,
        (select count(*) from contract_reviews
          where firm_id = ${firmId}::uuid and assigned_to = ${userId}::uuid
            and (decision is null or decision = 'pending'))::int as reviews,
        (select count(*) from esign_requests
          where firm_id = ${firmId}::uuid and status in ('sent', 'partially_signed'))::int as esign,
        (select count(*) from tasks t
          where t.firm_id = ${firmId}::uuid and t.column_name <> 'done'
            and t.due_date is not null and t.due_date < ${todayIso}::date
            and ${linkedRowVisible(sql, { caseIdCol: 't.case_id', labelCol: 't.case_label', firmCol: 't.firm_id' })})::int as overdue_tasks,
        (select count(*) from cases c
          where c.firm_id = ${firmId}::uuid and c.kind = 'matter' and c.deleted_at is null
            and c.status = 'Active' and ${caseVisible(sql, 'c')})::int as active_matters,
        (select count(*) from cases c
          where c.firm_id = ${firmId}::uuid and c.kind = 'matter' and c.deleted_at is null
            and ${caseVisible(sql, 'c')})::int as total_matters,
        (select count(*) from invoices i
          where i.firm_id = ${firmId}::uuid and ${sql.unsafe(invoiceStatusSql('i'))} = 'overdue')::int as overdue_inv_count,
        (select coalesce(sum(i.amount_inr), 0) from invoices i
          where i.firm_id = ${firmId}::uuid and ${sql.unsafe(invoiceStatusSql('i'))} = 'overdue')::bigint as overdue_inv_total,
        (select coalesce(sum(amount_inr), 0) from invoices
          where firm_id = ${firmId}::uuid
            and issued_date between ${fyBoundaries().startCurrent}::date and ${fyBoundaries().endCurrent}::date)::bigint as revenue_fy,
        (select count(*) from leads
          where firm_id = ${firmId}::uuid and stage in ('new', 'qualified', 'proposal'))::int as open_leads
    `;

    const [{ features }, user, hearingRows, [counts]] = await Promise.all([
      resolveFeatures(userId),
      authService.getById(userId),
      hearingRowsP,
      countsP,
    ]);
    const can = (f: string) => features.includes(f);

    const hearings: DayHearing[] = hearingRows.map((r) => ({
      id: r.id,
      caseId: r.case_id,
      case: r.case_label,
      date: dateOnly(r.hearing_date),
      time: r.hearing_time,
      court: r.court,
      purpose: r.purpose,
      judge: r.judge,
      mine: r.assignee === userId,
      unassigned: r.assignee === null,
      advocate: r.advocate ?? null,
    }));

    const n = (v: number | string | null | undefined) => Number(v ?? 0);

    // ---- A few rows per attention group, only for non-empty groups. --------
    // Sample queries run in parallel; `slots` keeps the display order.
    const slots: Array<Promise<AttentionGroup> | AttentionGroup> = [];
    const matterOk = can('matter.view');

    if (matterOk && n(counts?.limitations) > 0) {
      slots.push(sql<Array<{ id: string; case_label: string; filing_type: string; deadline: string | Date }>>`
        select l.id, l.case_label, l.filing_type, l.deadline from limitations l
        where l.firm_id = ${firmId}::uuid
          and l.deadline between ${todayIso}::date and ${soonIso}::date
          and ${linkedRowVisible(sql, { caseIdCol: 'l.case_id', labelCol: 'l.case_label', firmCol: 'l.firm_id' })}
        order by l.deadline limit ${ATTENTION_SAMPLE}
      `.then((rows) => ({
        key: 'limitations', count: n(counts?.limitations), to: '/app/limitation', tone: 'danger',
        items: rows.map((r) => ({
          id: r.id, label: r.case_label, detail: `${r.filing_type} · due ${dateOnly(r.deadline)}`, to: '/app/limitation',
        })),
      })));
    }
    if (matterOk && n(counts?.objections) > 0) {
      slots.push(sql<Array<{ id: string; title: string; objections_raised_at: string | Date | null }>>`
        select ef.id, ef.title, ef.objections_raised_at from efiling_filings ef
        where ef.firm_id = ${firmId}::uuid and ef.status = 'objected'
          and ${caseIdVisible(sql, 'ef.case_id')}
        order by ef.objections_raised_at desc nulls last limit ${ATTENTION_SAMPLE}
      `.then((rows) => ({
        key: 'objections', count: n(counts?.objections), to: '/app/efiling?m=objections', tone: 'danger',
        items: rows.map((r) => ({
          id: r.id, label: r.title,
          detail: r.objections_raised_at ? `Objection raised ${dateOnly(r.objections_raised_at)}` : 'Objection raised',
          to: `/app/efiling?filing=${r.id}`,
        })),
      })));
    }
    if (matterOk && n(counts?.overdue_tasks) > 0) {
      slots.push(sql<Array<{ id: string; title: string; case_label: string; due_date: string | Date }>>`
        select t.id, t.title, t.case_label, t.due_date from tasks t
        where t.firm_id = ${firmId}::uuid and t.column_name <> 'done'
          and t.due_date is not null and t.due_date < ${todayIso}::date
          and ${linkedRowVisible(sql, { caseIdCol: 't.case_id', labelCol: 't.case_label', firmCol: 't.firm_id' })}
        order by t.due_date limit ${ATTENTION_SAMPLE}
      `.then((rows) => ({
        key: 'overdueTasks', count: n(counts?.overdue_tasks), to: '/app/tasks', tone: 'warning',
        items: rows.map((r) => ({
          id: r.id, label: r.title, detail: `${r.case_label} · was due ${dateOnly(r.due_date)}`, to: '/app/tasks',
        })),
      })));
    }
    if (matterOk && n(counts?.no_next_date) > 0) {
      slots.push(sql<Array<{ id: string; title: string; court: string }>>`
        select c.id, c.title, c.court from cases c
        where c.firm_id = ${firmId}::uuid and c.kind = 'matter' and c.deleted_at is null
          and c.status = 'Active'
          and (c.next_hearing is null or c.next_hearing < ${todayIso}::date)
          and ${caseVisible(sql, 'c')}
        order by c.updated_at desc limit ${ATTENTION_SAMPLE}
      `.then((rows) => ({
        key: 'noNextDate', count: n(counts?.no_next_date), to: '/app/cases', tone: 'warning',
        items: rows.map((r) => ({ id: r.id, label: r.title, detail: r.court || undefined, to: `/app/cases/${r.id}` })),
      })));
    }
    if (can('review.comment') && n(counts?.reviews) > 0) {
      slots.push(sql<Array<{ id: string; title: string }>>`
        select id, title from contract_reviews
        where firm_id = ${firmId}::uuid and assigned_to = ${userId}::uuid
          and (decision is null or decision = 'pending')
        order by created_at desc limit ${ATTENTION_SAMPLE}
      `.then((rows) => ({
        key: 'reviews', count: n(counts?.reviews), to: '/app/review-queue', tone: 'info',
        items: rows.map((r) => ({ id: r.id, label: r.title, to: '/app/review-queue' })),
      })));
    }
    if (n(counts?.esign) > 0) {
      slots.push({ key: 'esign', count: n(counts?.esign), to: '/app/documents', tone: 'info', items: [] });
    }

    const attention = await Promise.all(slots);

    const billing = can('billing.view');
    return {
      date: todayIso,
      user: { name: user?.name ?? '', role: user?.role ?? '' },
      canSeeFirm: can('firm.dashboard.view'),
      hearingsToday: hearings.filter((h) => h.date === todayIso),
      hearingsWeek: hearings.filter((h) => h.date !== todayIso),
      attention,
      practice: {
        activeMatters: n(counts?.active_matters),
        totalMatters: n(counts?.total_matters),
        revenueFY: billing ? inrLabel(n(counts?.revenue_fy)) : null,
        overdueInvoices: billing
          ? { count: n(counts?.overdue_inv_count), amount: inrLabel(n(counts?.overdue_inv_total)) }
          : null,
        openLeads: can('leads.view') ? n(counts?.open_leads) : null,
      },
    };
  },
};
