import type { CalendarHearing, CalendarMonth, CalendarWeek, Hearing } from '@lexdraft/types';
import type { ISql, TransactionSql } from 'postgres';
import { db } from '../db/client';
import { logger } from '../logger';
import { SEED_HEARINGS } from '../data/seed';
import { caseVisible } from './case-access';

interface HearingRow {
  id: string;
  case_label: string;
  hearing_time: string;
  court: string;
  purpose: string;
  status: Hearing['status'];
  judge: string | null;
  /** migration 0138; absent on reads that don't select them. */
  outcome?: string | null;
  adjourned_to?: string | Date | null;
  outcome_note?: string | null;
}

interface HearingDateRow extends HearingRow {
  hearing_date: string | Date | null;
  /** Present when the read selects it (Cause List), so rows can open the matter. */
  case_id?: string | null;
}

const memory: Hearing[] = SEED_HEARINGS.map((h, i) => ({ ...h, id: `h${i + 1}` }));

function dateOnly(v: string | Date | null): string {
  if (!v) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return v.slice(0, 10);
}

/**
 * Formats a *locally-constructed* Date (e.g. `new Date(year, month, day)` or
 * `new Date()`) as a local-calendar YYYY-MM-DD string. Unlike
 * `.toISOString().slice(0, 10)` - which converts to UTC first - this reads
 * the Date's local year/month/date fields directly, so it doesn't shift the
 * result backwards by the server's UTC offset (e.g. Asia/Kolkata, UTC+5:30).
 * Use this for any Date built with the local-time constructor; `dateOnly()`
 * above remains correct for DB-sourced DATE values, which the driver already
 * parses as UTC midnight.
 */
function isoOfLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function fromRow(r: HearingRow): Hearing {
  return {
    id: r.id,
    case: r.case_label,
    time: r.hearing_time,
    court: r.court,
    purpose: r.purpose,
    status: r.status,
    judge: r.judge,
    // Only when an outcome is recorded, so existing payloads keep their shape.
    ...(r.outcome === 'adjourned'
      ? { outcome: 'adjourned' as const, adjournedTo: r.adjourned_to ? dateOnly(r.adjourned_to) : null, outcomeNote: r.outcome_note ?? null }
      : {}),
  };
}

function fromDateRow(r: HearingDateRow): CalendarHearing {
  return {
    ...fromRow(r),
    date: dateOnly(r.hearing_date),
    ...(r.case_id ? { caseId: r.case_id } : {}),
  };
}

function startOfWeek(iso: string): Date {
  const d = new Date(iso + 'T00:00:00');
  const dow = (d.getDay() + 6) % 7; // Mon=0..Sun=6
  d.setDate(d.getDate() - dow);
  d.setHours(0, 0, 0, 0);
  return d;
}

const WEEKDAY_LABELS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] as const;

function placeholderCnr(): string {
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `TEMP-${today}-${rand}`;
}

/**
 * Resolve the case_id for a hearing payload, creating a placeholder case in
 * the caller's firm when none exists yet. Hearings *must* have a parent case
 * row so per-firm reads (which join through cases.firm_id) can find them - so
 * if the user types a brand-new matter title we materialise a thin case
 * record they can flesh out from the Cases tab later. This lets lawyers
 * schedule hearings for prospects, walk-ins, or matters that haven't been
 * formally filed without the form rejecting them.
 */
/**
 * Recomputes `cases.next_hearing` as the earliest today-or-future hearing
 * date for this case, after any hearing create/update/delete.
 *
 * Without this, `cases.next_hearing` only ever got set once - when a hearing
 * created a brand-new placeholder case (see ensureCaseId) - and was frozen
 * from then on for every existing case. That field is what the Calendar's
 * "next hearing" display AND the daily hearing-reminder scan both read, so
 * manually-added hearings on an existing case silently never surfaced there
 * or triggered a reminder. eCourts syncs don't have this gap - they write
 * next_hearing directly from eCourts' own "next hearing" field - this closes
 * the same gap for manually-entered hearings.
 */
export async function syncCaseNextHearing(sql: ISql<{}>, caseId: string): Promise<void> {
  await sql`
    update cases set next_hearing = (
      select min(hearing_date) from hearings
      where case_id = ${caseId}::uuid and hearing_date >= current_date
        and outcome is distinct from 'adjourned'
    )
    where id = ${caseId}::uuid
  `;
}

/**
 * Day rollover: a case whose next date has passed but which already has a
 * later hearing on record moves on to that hearing. Without this the case
 * kept showing yesterday's date (Cases "Date passed", Home "No next date")
 * while its Hearings tab and the Cause List showed the next one (walk 16).
 * Cases with no later hearing keep their passed date, so they still ask the
 * advocate to post the next date. "Today" is India's date, not the server's.
 * Idempotent; returns how many cases moved.
 */
export async function rolloverPastNextHearings(sql: ISql<{}>): Promise<number> {
  const rows = await sql<{ id: string }[]>`
    with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
    nxt as (
      select h.case_id, min(h.hearing_date) as d
        from hearings h, today
       where h.hearing_date >= today.d
         and h.outcome is distinct from 'adjourned'
       group by h.case_id
    )
    update cases c set next_hearing = nxt.d
      from nxt, today
     where c.id = nxt.case_id
       and c.deleted_at is null
       and c.next_hearing is not null
       and c.next_hearing < today.d
    returning c.id
  `;
  return rows.length;
}

type Tx = TransactionSql<{}>;

/**
 * Moves a case's next date forward to a date just recorded (a diary next date,
 * or the date a hearing was adjourned to), sensibly:
 *  - the new next date is the earliest of: that date, any other hearing of the
 *    case still to come, and the case's current next date if still to come;
 *  - "still to come" means today or later AND after `after` (the day the
 *    diary entry or the adjourned hearing was about - that day's business is
 *    done), and never an adjourned hearing;
 *  - it never moves to a past date and never clears the date.
 */
export async function advanceCaseNextHearing(tx: Tx, caseId: string, date: string, after: string | null): Promise<void> {
  const floor = after ?? '0001-01-01';
  await tx`
    update cases c set next_hearing = x.d
    from (
      select min(u.d) as d from (
        select h.hearing_date as d from hearings h
         where h.case_id = ${caseId}::uuid
           and h.hearing_date >= current_date and h.hearing_date > ${floor}::date
           and h.outcome is distinct from 'adjourned'
        union all
        select ${date}::date where ${date}::date >= current_date
        union all
        select c2.next_hearing from cases c2
         where c2.id = ${caseId}::uuid
           and c2.next_hearing >= current_date and c2.next_hearing > ${floor}::date
           and not exists (
             select 1 from hearings h2
              where h2.case_id = c2.id and h2.hearing_date = c2.next_hearing and h2.outcome = 'adjourned')
      ) u
    ) x
    where c.id = ${caseId}::uuid and x.d is not null and c.next_hearing is distinct from x.d
  `;
}

/**
 * Adds a hearing for a case on `date` unless the case already has one that
 * day (any source), the case is deleted / in another firm, or the date is
 * past (unless allowPast). Returns the new row's id, or null when nothing
 * was added. Does not touch cases.next_hearing (see advanceCaseNextHearing).
 */
export async function addHearingOnDate(tx: Tx, input: {
  firmId: string;
  caseId: string;
  date: string;
  time?: string | null;
  court?: string | null;
  purpose?: string | null;
  judge?: string | null;
  /** 'diary' (made from a diary next date) or 'manual'. Neither is deleted by
   *  the eCourts sync, which only replaces 'ecourts' / 'next-date' rows. */
  source: 'diary' | 'manual';
  diaryEntryId?: string | null;
  /** Add it even when the date has passed (a Court Mode next date sent from
   *  the phone days later); it is stored with status 'past'. */
  allowPast?: boolean;
}): Promise<string | null> {
  const rows = await tx<Array<{ id: string }>>`
    insert into hearings (case_id, firm_id, case_label, hearing_time, court, purpose, status,
                          hearing_date, judge, source, diary_entry_id)
    select c.id, c.firm_id,
           coalesce(nullif(trim(c.title), ''), c.cnr, 'Case'),
           coalesce(nullif(trim(${input.time ?? ''}), ''), '10:30'),
           coalesce(nullif(trim(${input.court ?? ''}), ''), c.court, ''),
           coalesce(nullif(trim(${input.purpose ?? ''}), ''), nullif(trim(c.stage), ''), 'Hearing'),
           (case when ${input.date}::date = current_date then 'today'
                 when ${input.date}::date < current_date then 'past'
                 else 'upcoming' end)::hearing_status,
           ${input.date}::date,
           nullif(trim(${input.judge ?? ''}), ''),
           ${input.source},
           ${input.diaryEntryId ?? null}::uuid
    from cases c
    where c.id = ${input.caseId}::uuid
      and c.firm_id = ${input.firmId}::uuid
      and c.deleted_at is null
      and (${input.allowPast ?? false} or ${input.date}::date >= current_date)
      and not exists (
        select 1 from hearings h where h.case_id = c.id and h.hearing_date = ${input.date}::date
      )
    returning id
  `;
  return rows[0]?.id ?? null;
}

function prettyDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${Number(m[3])} ${months[Number(m[2]) - 1]} ${m[1]}`;
}

/**
 * A matter's next hearing date (cases.next_hearing - typed when the matter
 * is added or edited, or set by the eCourts sync) becomes a real hearing row,
 * so it shows on Hearings / Calendar and in reminders. Only adds what is
 * missing: an active matter with a today-or-later date and no hearing on
 * that date. The eCourts sync replaces a case's hearings with its own full
 * history, so a derived row never duplicates a synced one. Deleting the row
 * recomputes next_hearing (syncCaseNextHearing), so it doesn't come back.
 *
 * Firm-wide runs (before each Hearings read) are throttled per firm.
 */
const lastMaterialized = new Map<string, number>();
const MATERIALIZE_EVERY_MS = 60_000;

export async function materializeCaseHearings(firmId: string | null, caseId?: string, opts: { force?: boolean } = {}): Promise<number> {
  if (!firmId) return 0;
  const sql = db();
  if (!sql) return 0;
  if (!caseId && !opts.force) {
    const last = lastMaterialized.get(firmId) ?? 0;
    if (Date.now() - last < MATERIALIZE_EVERY_MS) return 0;
    lastMaterialized.set(firmId, Date.now());
  }
  if (!caseId) lastMaterialized.set(firmId, Date.now());
  try {
    const rows = await sql<Array<{ id: string }>>`
      insert into hearings (case_id, firm_id, case_label, hearing_time, court, purpose, status, hearing_date, source)
      select c.id, c.firm_id,
             coalesce(nullif(trim(c.title), ''), c.cnr, 'Matter'),
             '10:30',
             coalesce(c.court, ''),
             coalesce(nullif(trim(c.stage), ''), 'Hearing'),
             (case when c.next_hearing = current_date then 'today' else 'upcoming' end)::hearing_status,
             c.next_hearing,
             'next-date'
      from cases c
      where c.firm_id = ${firmId}::uuid
        and c.deleted_at is null
        and c.status in ('Active', 'Pending')
        and c.next_hearing is not null
        and c.next_hearing >= current_date
        and (${caseId ?? null}::text is null or c.id::text = ${caseId ?? null}::text)
        and not exists (
          select 1 from hearings h where h.case_id = c.id and h.hearing_date = c.next_hearing
        )
      returning id
    `;
    return rows.length;
  } catch (err) {
    // Never break a Hearings read or a matter save over this.
    logger.warn({ err, firmId, caseId }, 'hearings: could not add hearing rows from matter dates');
    return 0;
  }
}

async function ensureCaseId(
  sql: NonNullable<ReturnType<typeof db>>,
  firmId: string,
  input: { case: string; court: string; date?: string; caseId?: string },
): Promise<string> {
  if (input.caseId) {
    const [byId] = await sql<Array<{ id: string }>>`
      select c.id from cases c
      where c.id::text = ${input.caseId} and c.firm_id = ${firmId}::uuid and c.deleted_at is null
        and ${caseVisible(sql, 'c')}
      limit 1
    `;
    if (!byId) {
      throw Object.assign(new Error('That matter was not found or has been deleted'), { status: 404 });
    }
    return byId.id;
  }

  // phase1: match a typed name the way people type it (case and spaces
  // ignored, or the matter's CNR), live matters only. An exact-title-only
  // match used to miss "abc vs xyz" for "ABC vs XYZ" and quietly create a
  // TEMP- duplicate matter, or attach the hearing to a deleted one.
  // 0144: only a matter the user can see (a hidden one with the same name
  // is never written to; a new matter is made as for an unknown name).
  const [byTitle] = await sql<Array<{ id: string }>>`
    select id from cases c
    where firm_id = ${firmId}::uuid and deleted_at is null
      and ${caseVisible(sql, 'c')}
      and nullif(trim(${input.case}), '') is not null
      and (lower(trim(title)) = lower(trim(${input.case}))
           or upper(trim(cnr)) = upper(trim(${input.case})))
    order by (lower(trim(title)) = lower(trim(${input.case}))) desc,
             (kind = 'matter') desc, created_at desc
    limit 1
  `;
  if (byTitle) return byTitle.id;

  // No existing case - create a placeholder so the hearing can attach. CNR
  // gets a TEMP- prefix that the user can later replace with a real eCourts
  // CNR. Client is left blank: lawyers can fill it in once they have one.
  const [created] = await sql<Array<{ id: string }>>`
    insert into cases (firm_id, cnr, title, court, stage, client, status, next_hearing, type)
    values (${firmId}::uuid, ${placeholderCnr()}, ${input.case},
            ${input.court || ''}, 'Filing', '', 'Active',
            ${input.date || null}, 'Other')
    returning id
  `;
  if (!created) {
    throw Object.assign(new Error('Could not create matter for this hearing'), { status: 500 });
  }
  return created.id;
}

type AdjournRow = HearingDateRow & { case_id: string; cnr: string | null; title: string; today_iso: string };

/** The case's live (not adjourned) hearing on a day, if any. */
async function hearingOn(tx: Tx, caseId: string, date: string): Promise<CalendarHearing | null> {
  const [next] = await tx<HearingDateRow[]>`
    select id, case_id, case_label, hearing_time, court, purpose, status,
           hearing_date, judge, outcome, adjourned_to, outcome_note
    from hearings
    where case_id = ${caseId}::uuid and hearing_date = ${date}::date
      and outcome is distinct from 'adjourned'
    order by created_at
    limit 1
  `;
  return next ? fromDateRow(next) : null;
}

/**
 * The "Adjourned to" write, on a hearing row already locked by the caller:
 * mark it adjourned, add the hearing on the new date, move the case's next
 * date, and log the diary entry. Shared by the "Adjourned to" action and
 * Court Mode's next date. The caller checks the dates.
 */
async function adjournLocked(
  tx: Tx,
  firmId: string,
  h: AdjournRow,
  input: { to: string; reason?: string; time?: string; court?: string; purpose?: string },
  opts: { allowPast?: boolean } = {},
): Promise<{ hearing: CalendarHearing; next: CalendarHearing | null }> {
  const reason = (input.reason ?? '').trim().slice(0, 500);
  const heardOn = h.hearing_date ? dateOnly(h.hearing_date) : null;
  const [marked] = await tx<HearingDateRow[]>`
    update hearings set
      outcome      = 'adjourned',
      adjourned_to = ${input.to}::date,
      outcome_note = ${reason || null},
      source       = case when source in ('ecourts', 'next-date') then 'manual' else source end
    where id = ${h.id}::uuid
    returning id, case_id, case_label, hearing_time, court, purpose, status,
              hearing_date, judge, outcome, adjourned_to, outcome_note
  `;

  await addHearingOnDate(tx, {
    firmId, caseId: h.case_id, date: input.to,
    time: input.time || h.hearing_time,
    court: input.court?.trim() || h.court,
    purpose: input.purpose?.trim() || h.purpose,
    judge: h.judge,
    source: 'manual',
    allowPast: opts.allowPast,
  });
  await advanceCaseNextHearing(tx, h.case_id, input.to, heardOn ?? h.today_iso);

  // The record on the case: a diary entry for the day of the hearing.
  const cnr = (h.cnr ?? '').trim();
  await tx`
    insert into diary_entries
      (firm_id, case_id, entry_date, entry_time, kind, case_label, cnr, detail, forum, bench, next_hearing_date)
    values
      (${firmId}::uuid, ${h.case_id}::uuid, ${heardOn ?? h.today_iso}::date, ${h.hearing_time ?? ''}, 'hearing',
       ${h.title || h.case_label}, ${cnr.startsWith('TEMP-') ? '' : cnr},
       ${`Adjourned to ${prettyDate(input.to)}${reason ? `. Reason: ${reason}` : ''}`},
       ${h.court ?? ''}, ${h.judge ?? ''}, ${input.to}::date)
  `;

  return { hearing: fromDateRow(marked!), next: await hearingOn(tx, h.case_id, input.to) };
}

/**
 * `hearings` doesn't carry firm_id directly - it joins to `cases.firm_id`
 * via `case_id`. Hearings without a `case_id` are orphans (legacy / loose
 * entries) and are excluded from per-firm reads to prevent cross-tenant
 * disclosure. The cause-list view renders hearings with case_label even when
 * case_id is null - but only when they belong to a case in the same firm.
 */
export const hearingsService = {
  /**
   * The case id of a hearing of the firm the user can see, or null (no such
   * hearing, another firm's, or its case is hidden from the user - 0144).
   * For by-id routes that must answer 404 for all of these.
   */
  async visibleCaseIdOf(id: string, firmId: string | null): Promise<string | null> {
    if (!firmId) return null;
    const sql = db();
    if (!sql) return null;
    const [row] = await sql<Array<{ case_id: string }>>`
      select h.case_id from hearings h
      join cases c on c.id = h.case_id
      where h.id = ${id}::uuid and c.firm_id = ${firmId}::uuid
        and ${caseVisible(sql, 'c')}
      limit 1
    `;
    return row?.case_id ?? null;
  },

  /**
   * Hearings listed for today's local date. `assignedToUserId` is the
   * effective advocate: the per-hearing override, else the matter's lead. `status` is only set when a
   * hearing is saved and never rolls forward, so it can't be trusted on its
   * own - a hearing saved last week as 'upcoming' for today would be missed.
   * The date decides; `status = 'today'` only counts for undated rows.
   */
  async listToday(firmId: string | null): Promise<Hearing[]> {
    if (!firmId) return [];
    await materializeCaseHearings(firmId);
    const sql = db();
    if (sql) {
      const todayIso = isoOfLocal(new Date());
      const rows = await sql<Array<HearingRow & { case_id: string; assigned_to_user_id: string | null }>>`
        select h.id, h.case_label, h.hearing_time, h.court, h.purpose, h.status, h.judge,
               h.outcome, h.adjourned_to, h.outcome_note,
               h.case_id,
               -- An unassigned hearing belongs to the matter's lead (see assignments.service).
               coalesce(h.assigned_to_user_id, (
                 select ca.user_id from case_assignments ca
                 where ca.case_id = h.case_id and ca.role_on_case = 'lead'
                 limit 1
               )) as assigned_to_user_id
        from hearings h
        join cases c on c.id = h.case_id and c.deleted_at is null
        where c.firm_id = ${firmId}::uuid
          and ${caseVisible(sql, 'c')}
          and (h.hearing_date = ${todayIso}::date
               or (h.hearing_date is null and h.status = 'today'))
        order by h.hearing_time
      `;
      return rows.map((r) => ({
        ...fromRow(r),
        status: 'today' as const,
        caseId: r.case_id,
        assignedToUserId: r.assigned_to_user_id,
      }));
    }
    return memory.filter((h) => h.status === 'today');
  },

  async listUpcoming(firmId: string | null): Promise<Hearing[]> {
    if (!firmId) return [];
    await materializeCaseHearings(firmId);
    const sql = db();
    if (sql) {
      const rows = await sql<HearingRow[]>`
        select h.id, h.case_label, h.hearing_time, h.court, h.purpose, h.status, h.judge,
               h.outcome, h.adjourned_to, h.outcome_note
        from hearings h
        join cases c on c.id = h.case_id and c.deleted_at is null
        where c.firm_id = ${firmId}::uuid
          and ${caseVisible(sql, 'c')}
        order by h.status desc, h.hearing_time
      `;
      return rows.map(fromRow);
    }
    return memory;
  },

  async week(firmId: string | null, weekStartIso?: string): Promise<CalendarWeek> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayIso = isoOfLocal(today);
    const start = startOfWeek(weekStartIso ?? todayIso);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    const startStr = isoOfLocal(start);
    const endStr = isoOfLocal(end);

    const days: CalendarWeek['days'] = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const iso = isoOfLocal(d);
      return {
        date: iso,
        weekday: WEEKDAY_LABELS[i]!,
        count: 0,
        isToday: iso === todayIso,
      };
    });

    if (!firmId) return { weekStart: startStr, days, hearings: [] };
    await materializeCaseHearings(firmId);
    const sql = db();
    if (!sql) {
      return { weekStart: startStr, days, hearings: [] };
    }

    const rows = await sql<HearingDateRow[]>`
      select h.id, h.case_id, h.case_label, h.hearing_time, h.court, h.purpose, h.status,
             h.hearing_date, h.judge, h.outcome, h.adjourned_to, h.outcome_note
      from hearings h
      join cases c on c.id = h.case_id and c.deleted_at is null
      where h.hearing_date between ${startStr}::date and ${endStr}::date
        and c.firm_id = ${firmId}::uuid
        and ${caseVisible(sql, 'c')}
      order by h.hearing_date asc, h.hearing_time asc
    `;
    const hearings = rows.map(fromDateRow);
    for (const h of hearings) {
      const day = days.find((x) => x.date === h.date);
      if (day) day.count += 1;
    }
    return { weekStart: startStr, days, hearings };
  },

  async month(firmId: string | null, year: number, month: number): Promise<CalendarMonth> {
    const monthIndex = month - 1; // JS Date months are 0-based
    const first = new Date(year, monthIndex, 1);
    first.setHours(0, 0, 0, 0);
    const last = new Date(year, monthIndex + 1, 0);
    last.setHours(0, 0, 0, 0);
    const startStr = isoOfLocal(first);
    const endStr = isoOfLocal(last);
    const todayIso = (() => {
      const t = new Date(); t.setHours(0, 0, 0, 0);
      return isoOfLocal(t);
    })();

    const days: CalendarMonth['days'] = [];
    for (let d = 1; d <= last.getDate(); d++) {
      const dt = new Date(year, monthIndex, d);
      const iso = isoOfLocal(dt);
      const dow = ((dt.getDay() + 6) % 7) as 0 | 1 | 2 | 3 | 4 | 5 | 6;
      days.push({ date: iso, weekdayIndex: dow, count: 0, isToday: iso === todayIso });
    }

    if (!firmId) return { year, month, monthStart: startStr, days, hearings: [] };
    await materializeCaseHearings(firmId);
    const sql = db();
    if (!sql) return { year, month, monthStart: startStr, days, hearings: [] };

    const rows = await sql<HearingDateRow[]>`
      select h.id, h.case_id, h.case_label, h.hearing_time, h.court, h.purpose, h.status,
             h.hearing_date, h.judge, h.outcome, h.adjourned_to, h.outcome_note
      from hearings h
      join cases c on c.id = h.case_id and c.deleted_at is null
      where h.hearing_date between ${startStr}::date and ${endStr}::date
        and c.firm_id = ${firmId}::uuid
        and ${caseVisible(sql, 'c')}
      order by h.hearing_date asc, h.hearing_time asc
    `;
    const hearings = rows.map(fromDateRow);
    for (const h of hearings) {
      const cell = days.find((x) => x.date === h.date);
      if (cell) cell.count += 1;
    }
    return { year, month, monthStart: startStr, days, hearings };
  },

  async listForDay(firmId: string | null, iso: string): Promise<CalendarHearing[]> {
    if (!firmId) return [];
    await materializeCaseHearings(firmId);
    const sql = db();
    if (!sql) return [];
    const rows = await sql<HearingDateRow[]>`
      select h.id, h.case_id, h.case_label, h.hearing_time, h.court, h.purpose, h.status,
             h.hearing_date, h.judge, h.outcome, h.adjourned_to, h.outcome_note
      from hearings h
      join cases c on c.id = h.case_id and c.deleted_at is null
      where h.hearing_date = ${iso}::date and c.firm_id = ${firmId}::uuid
        and ${caseVisible(sql, 'c')}
      order by h.hearing_time asc
    `;
    return rows.map(fromDateRow);
  },

  /** Every dated hearing between two days (inclusive) - the Cause List's
   *  Today / Upcoming / Past views. Live matters only. */
  async listRange(firmId: string | null, fromIso: string, toIso: string): Promise<CalendarHearing[]> {
    if (!firmId) return [];
    await materializeCaseHearings(firmId);
    const sql = db();
    if (!sql) return [];
    const rows = await sql<HearingDateRow[]>`
      select h.id, h.case_id, h.case_label, h.hearing_time, h.court, h.purpose, h.status,
             h.hearing_date, h.judge, h.outcome, h.adjourned_to, h.outcome_note
      from hearings h
      join cases c on c.id = h.case_id
      where h.hearing_date between ${fromIso}::date and ${toIso}::date
        and c.firm_id = ${firmId}::uuid
        and c.deleted_at is null
        and ${caseVisible(sql, 'c')}
      order by h.hearing_date asc, h.hearing_time asc
    `;
    return rows.map(fromDateRow);
  },

  async create(input: {
    case: string;
    time: string;
    court: string;
    purpose: string;
    status: Hearing['status'];
    date?: string;
    judge?: string;
    /** Required so we can constrain the new row to a case in the caller's firm. */
    caseId?: string;
  }, firmId: string | null): Promise<CalendarHearing> {
    if (!firmId) {
      throw Object.assign(new Error('No firm attached - cannot create hearing'), { status: 422 });
    }
    const sql = db();
    if (!sql) {
      const fallback: CalendarHearing = {
        id: `h${memory.length + 1}`,
        case: input.case,
        time: input.time,
        court: input.court,
        purpose: input.purpose,
        status: input.status,
        date: input.date ?? '',
        judge: input.judge || null,
      };
      memory.push(fallback);
      return fallback;
    }
    const caseId = await ensureCaseId(sql, firmId, input);
    // firm_id is NOT NULL on this table (migration 0043_tenant_invariants.sql,
    // the cross-tenant-exposure fix) - this INSERT predates that migration
    // and was never updated, so every manually-added hearing since then has
    // thrown a constraint violation at the DB. eCourts-synced hearings never
    // hit this because case-sync.service.ts's own INSERT already sets it.
    const rows = await sql<HearingDateRow[]>`
      insert into hearings (case_id, firm_id, case_label, hearing_time, court, purpose, status, hearing_date, judge)
      values (${caseId}::uuid, ${firmId}::uuid, ${input.case}, ${input.time}, ${input.court}, ${input.purpose},
              ${input.status}::hearing_status, ${input.date || null},
              ${input.judge || null})
      returning id, case_label, hearing_time, court, purpose, status,
                hearing_date, judge
    `;
    await syncCaseNextHearing(sql, caseId);
    return fromDateRow(rows[0]!);
  },

  async update(
    id: string,
    input: {
      case: string;
      time: string;
      court: string;
      purpose: string;
      status: Hearing['status'];
      date?: string;
      judge?: string;
      /** Pins re-resolution to this exact case row; falls back to a
       *  title-match lookup (newest case wins) only when absent. */
      caseId?: string;
    },
    firmId: string | null,
  ): Promise<CalendarHearing> {
    if (!firmId) {
      throw Object.assign(new Error('No firm attached - cannot update hearing'), { status: 422 });
    }
    const sql = db();
    if (!sql) {
      const idx = memory.findIndex((h) => h.id === id);
      if (idx === -1) {
        throw Object.assign(new Error('Hearing not found'), { status: 404 });
      }
      const next: CalendarHearing = {
        id,
        case: input.case,
        time: input.time,
        court: input.court,
        purpose: input.purpose,
        status: input.status,
        date: input.date ?? (memory[idx] as Hearing & { date?: string }).date ?? '',
        judge: input.judge || (memory[idx]?.judge ?? null),
      };
      memory[idx] = next;
      return next;
    }
    // Capture the hearing's CURRENT case before any change, so a moved or
    // retimed hearing recomputes next_hearing on both the old case (which
    // may have lost its soonest hearing) and the new one.
    const [before] = await sql<Array<{ case_id: string; case_label: string }>>`
      select h.case_id, h.case_label from hearings h join cases c on c.id = h.case_id
      where h.id = ${id}::uuid and c.firm_id = ${firmId}::uuid
        and ${caseVisible(sql, 'c')}
    `;
    // 0144: a hearing on a case hidden from the user is "not found".
    if (!before) throw Object.assign(new Error('Hearing not found'), { status: 404 });

    // If the matter label changed, re-resolve (or auto-create) the case so we
    // never reattach a hearing to a case belonging to a different firm.
    // phase1: an edit that keeps the same matter name stays on the same
    // matter instead of being re-matched by title (which could move it).
    const sameMatter = !input.caseId && before
      && before.case_label.trim().toLowerCase() === input.case.trim().toLowerCase();
    const caseId = sameMatter ? before.case_id : await ensureCaseId(sql, firmId, input);
    const rows = await sql<HearingDateRow[]>`
      update hearings h
      set case_id      = ${caseId}::uuid,
          case_label   = ${input.case},
          hearing_time = ${input.time},
          court        = ${input.court},
          purpose      = ${input.purpose},
          status       = ${input.status}::hearing_status,
          hearing_date = ${input.date || null},
          judge        = ${input.judge || null}
      from cases c
      where h.case_id = c.id
        and h.id = ${id}::uuid
        and c.firm_id = ${firmId}::uuid
        and ${caseVisible(sql, 'c')}
      returning h.id, h.case_label, h.hearing_time, h.court, h.purpose, h.status,
                h.hearing_date, h.judge, h.outcome, h.adjourned_to, h.outcome_note
    `;
    const row = rows[0];
    if (!row) {
      throw Object.assign(new Error('Hearing not found'), { status: 404 });
    }
    await syncCaseNextHearing(sql, caseId);
    if (before && before.case_id !== caseId) await syncCaseNextHearing(sql, before.case_id);
    return fromDateRow(row);
  },

  async remove(id: string, firmId: string | null): Promise<void> {
    if (!firmId) {
      throw Object.assign(new Error('No firm attached - cannot delete hearing'), { status: 422 });
    }
    const sql = db();
    if (!sql) {
      const idx = memory.findIndex((h) => h.id === id);
      if (idx === -1) {
        throw Object.assign(new Error('Hearing not found'), { status: 404 });
      }
      memory.splice(idx, 1);
      return;
    }
    const rows = await sql<Array<{ id: string; case_id: string }>>`
      delete from hearings h
      using cases c
      where h.case_id = c.id
        and h.id = ${id}::uuid
        and c.firm_id = ${firmId}::uuid
        and ${caseVisible(sql, 'c')}
      returning h.id, h.case_id
    `;
    if (rows.length === 0) {
      throw Object.assign(new Error('Hearing not found'), { status: 404 });
    }
    await syncCaseNextHearing(sql, rows[0]!.case_id);
  },

  /**
   * "Adjourned to <date>": marks the hearing adjourned (with an optional
   * reason), adds the hearing on the new date (unless the case already has
   * one that day), moves the case's next date, and logs a diary entry on the
   * case. One transaction.
   *
   * A hearing the eCourts sync wrote becomes a 'manual' row here, so the
   * next sync keeps the recorded outcome instead of re-inserting it blank.
   */
  async adjourn(
    id: string,
    input: { to: string; reason?: string; time?: string },
    firmId: string | null,
  ): Promise<{ hearing: CalendarHearing; next: CalendarHearing | null }> {
    if (!firmId) {
      throw Object.assign(new Error('No firm attached - cannot update hearing'), { status: 422 });
    }
    const sql = db();
    if (!sql) throw Object.assign(new Error('Database not configured'), { status: 503 });
    return sql.begin(async (tx) => {
      const [h] = await tx<AdjournRow[]>`
        select h.id, h.case_id, h.case_label, h.hearing_time, h.court, h.purpose, h.status,
               h.hearing_date, h.judge, h.outcome, h.adjourned_to, h.outcome_note,
               c.cnr, c.title, to_char(current_date, 'YYYY-MM-DD') as today_iso
        from hearings h
        join cases c on c.id = h.case_id and c.deleted_at is null
        where h.id = ${id}::uuid and c.firm_id = ${firmId}::uuid
          and ${caseVisible(tx, 'c')}
        for update of h
      `;
      if (!h) throw Object.assign(new Error('Hearing not found'), { status: 404 });
      if (h.outcome === 'adjourned') {
        const to = h.adjourned_to ? prettyDate(dateOnly(h.adjourned_to)) : 'another date';
        throw Object.assign(new Error(`This hearing is already marked adjourned to ${to}`), { status: 409 });
      }
      const heardOn = h.hearing_date ? dateOnly(h.hearing_date) : null;
      if (heardOn && input.to <= heardOn) {
        throw Object.assign(new Error('The new date must be after the hearing date'), { status: 400 });
      }
      if (input.to < h.today_iso) {
        throw Object.assign(new Error('The new date must be today or later'), { status: 400 });
      }
      return adjournLocked(tx, firmId, h, input);
    });
  },

  /**
   * Court Mode's "Next date" (code review item 2): the advocate, in court,
   * enters the next date for a case - often with no signal, so the phone's
   * outbox sends it later, possibly days later. The hearing of the day in
   * court (`heardOn`, the phone's date when it was written; or `hearingId`)
   * is recorded as adjourned to that date, exactly as the "Adjourned to"
   * action does (adjournLocked). Safe to send again:
   *  - already adjourned to the same date: nothing changes ('already');
   *  - no hearing that day, already adjourned to another date, or a next date
   *    not after that day: the hearing on the next date is just added, as
   *    Court Mode did before ('added').
   * A next date that has passed by the time it is sent is still recorded.
   */
  async recordNextDate(
    caseId: string,
    input: {
      to: string; heardOn: string; hearingId?: string | null;
      time?: string; court?: string; purpose?: string; note?: string;
    },
    firmId: string | null,
  ): Promise<{ mode: 'adjourned' | 'already' | 'added'; hearing: CalendarHearing | null; next: CalendarHearing | null }> {
    if (!firmId) {
      throw Object.assign(new Error('No firm attached - cannot update hearing'), { status: 422 });
    }
    const sql = db();
    if (!sql) throw Object.assign(new Error('Database not configured'), { status: 503 });
    const reason = (input.note ?? '').trim().slice(0, 500);
    return sql.begin(async (tx) => {
      const [c] = await tx<Array<{ id: string }>>`
        select c.id from cases c
        where c.id::text = ${caseId} and c.firm_id = ${firmId}::uuid and c.deleted_at is null
          and ${caseVisible(tx, 'c')}
      `;
      if (!c) throw Object.assign(new Error('Case not found'), { status: 404 });

      // The hearing the advocate was in court for: the one named, else the
      // case's hearing on that day (one not yet adjourned first).
      const hearingId = input.hearingId ?? null;
      const [h] = await tx<AdjournRow[]>`
        select h.id, h.case_id, h.case_label, h.hearing_time, h.court, h.purpose, h.status,
               h.hearing_date, h.judge, h.outcome, h.adjourned_to, h.outcome_note,
               c.cnr, c.title, to_char(current_date, 'YYYY-MM-DD') as today_iso
        from hearings h
        join cases c on c.id = h.case_id
        where h.case_id = ${c.id}::uuid
          and ((${hearingId}::uuid is not null and h.id = ${hearingId}::uuid)
               or h.hearing_date = ${input.heardOn}::date)
        order by (h.id = ${hearingId}::uuid) desc nulls last,
                 (h.outcome is not distinct from 'adjourned'),
                 h.created_at
        limit 1
        for update of h
      `;
      const heardOn = h?.hearing_date ? dateOnly(h.hearing_date) : null;
      if (h && h.outcome !== 'adjourned' && (!heardOn || input.to > heardOn)) {
        // The next hearing keeps this hearing's court (Court Mode only knows
        // the case's court, or the placeholder 'Court').
        const r = await adjournLocked(tx, firmId, h, {
          to: input.to, reason, time: input.time, purpose: input.purpose,
        }, { allowPast: true });
        return { mode: 'adjourned' as const, ...r };
      }
      if (h && h.outcome === 'adjourned' && h.adjourned_to && dateOnly(h.adjourned_to) === input.to) {
        return { mode: 'already' as const, hearing: fromDateRow(h), next: await hearingOn(tx, c.id, input.to) };
      }
      await addHearingOnDate(tx, {
        firmId, caseId: c.id, date: input.to,
        time: input.time, court: input.court, purpose: input.purpose,
        source: 'manual', allowPast: true,
      });
      await advanceCaseNextHearing(tx, c.id, input.to, input.heardOn);
      return { mode: 'added' as const, hearing: null, next: await hearingOn(tx, c.id, input.to) };
    });
  },
};
