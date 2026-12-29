/**
 * Migration 0138 (code review items 15 and 9):
 *  - diary entries are linked to their case (picked, or filled from the
 *    CNR / title), and a rename carries them by case id
 *  - a next date written in the diary adds the case's hearing (source
 *    'diary', kept by the eCourts sync), never twice on one day, and moves
 *    the case's next date (never to a past date)
 *  - "Adjourned to <date>": marks the hearing, adds the next one, moves the
 *    next date and leaves a diary entry; the case page shows the diary
 */

import { beforeAll, describe, expect, it, vi } from 'vitest';

const lookupByCnr = vi.fn();
vi.mock('../ecourts.service', async (orig) => ({
  ...(await orig<typeof import('../ecourts.service')>()),
  lookupByCnr: (...args: unknown[]) => lookupByCnr(...args),
}));

import { casesService } from '../cases.service';
import { diaryService } from '../diary.service';
import { hearingsService, materializeCaseHearings } from '../hearings.service';
import { casePipelineService } from '../case-pipeline.service';
import { syncCaseFromEcourts } from '../case-sync.service';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, type SeededFirm } from '../../__tests__/integration-fixtures';

let firm: SeededFirm;
let other: SeededFirm;
let cnrSeq = 0;
const matter = (title: string, over: Record<string, unknown> = {}) => ({
  cnr: `TEST/DA/${++cnrSeq}`, title, court: 'City Civil Court', stage: 'Pleadings', client: 'Client',
  status: 'Active' as const, next: '', type: 'civil', visibleToClient: false, ...over,
});
/** A local YYYY-MM-DD `days` from today. */
function day(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const entry = (caseLabel: string, over: Record<string, unknown> = {}) => ({
  date: day(0), time: '11:00', kind: 'hearing' as const, caseLabel, cnr: '', detail: 'Arguments heard',
  forum: 'City Civil Court, Hall 4', bench: '', ...over,
});

async function hearingsOf(caseId: string) {
  return getIntegrationSql()<Array<{ d: string; source: string; outcome: string | null }>>`
    select to_char(hearing_date, 'YYYY-MM-DD') as d, source, outcome
    from hearings where case_id = ${caseId}::uuid order by hearing_date, created_at`;
}
async function nextDateOf(caseId: string): Promise<string | null> {
  const [r] = await getIntegrationSql()<Array<{ d: string | null }>>`
    select to_char(next_hearing, 'YYYY-MM-DD') as d from cases where id = ${caseId}::uuid`;
  return r?.d ?? null;
}

/**
 * The case page's timeline. It reads its parts with Promise.all; the test
 * Postgres used here can serve every connection from one backend, where
 * parallel queries collide, so the reads run one after another here
 * (postgres.js queries only start when awaited).
 */
async function timelineOf(caseId: string, scope: 'advocate' | 'portal') {
  const spy = vi.spyOn(Promise, 'all').mockImplementation((async (items: Iterable<unknown>) => {
    const out: unknown[] = [];
    for (const it of items) out.push(await it);
    return out;
  }) as never);
  try {
    return await casePipelineService.timeline(caseId, firm.id, scope);
  } finally {
    spy.mockRestore();
  }
}

beforeAll(async () => {
  firm = await seedFirm('Diary Adjourn Firm');
  other = await seedFirm('Diary Adjourn Elsewhere');
});

describe('diary entries are linked to their case', () => {
  it('fills case_id from a unique title or CNR, never from an ambiguous title', async () => {
    const sql = getIntegrationSql();
    const a = await casesService.create(matter('Linked Diary Case', { cnr: 'TEST/DA/CNR-1' }), firm.id);
    await casesService.create(matter('Twin Title'), firm.id);
    await casesService.create(matter('Twin Title'), firm.id);

    const byTitle = await diaryService.create(entry(' linked diary case '), firm.id);
    const byCnr = await diaryService.create(entry('Some other wording', { cnr: 'test/da/cnr-1' }), firm.id);
    const twin = await diaryService.create(entry('Twin Title'), firm.id);
    expect(byTitle.caseId).toBe(a.id);
    expect(byCnr.caseId).toBe(a.id);
    expect(twin.caseId).toBeNull();

    // The column, index and trigger exist (re-runnable migration).
    const [col] = await sql`select 1 from information_schema.columns where table_name = 'diary_entries' and column_name = 'case_id'`;
    expect(col).toBeTruthy();
  });

  it('keeps a picked case, and refuses a case from another firm or a deleted one', async () => {
    const t1 = await casesService.create(matter('Picked Twin'), firm.id);
    await casesService.create(matter('Picked Twin'), firm.id);
    const e = await diaryService.create(entry('Picked Twin', { caseId: t1.id }), firm.id);
    expect(e.caseId).toBe(t1.id);

    const theirs = await casesService.create(matter('Their Case'), other.id);
    await expect(diaryService.create(entry('Their Case', { caseId: theirs.id }), firm.id)).rejects.toMatchObject({ status: 404 });

    const gone = await casesService.create(matter('Gone Case'), firm.id);
    await casesService.remove(gone.id, firm.id);
    await expect(diaryService.create(entry('Gone Case', { caseId: gone.id }), firm.id)).rejects.toMatchObject({ status: 404 });
  });

  it('a rename carries linked entries by case id, even onto a shared title', async () => {
    const sql = getIntegrationSql();
    // Two cases share the old title, so the old label-only carry skipped them.
    const a = await casesService.create(matter('Dup Old Title'), firm.id);
    await casesService.create(matter('Dup Old Title'), firm.id);
    const e = await diaryService.create(entry('Dup Old Title', { caseId: a.id }), firm.id);

    await casesService.update(a.id, { title: 'Fresh New Title' }, firm.id);
    let [row] = await sql<Array<{ case_label: string; case_id: string | null }>>`
      select case_label, case_id from diary_entries where id = ${e.id}::uuid`;
    expect(row).toEqual({ case_label: 'Fresh New Title', case_id: a.id });

    // Renamed onto a title another case already has: still linked to this one.
    await casesService.create(matter('Taken Title'), firm.id);
    await casesService.update(a.id, { title: 'Taken Title' }, firm.id);
    [row] = await sql<Array<{ case_label: string; case_id: string | null }>>`
      select case_label, case_id from diary_entries where id = ${e.id}::uuid`;
    expect(row).toEqual({ case_label: 'Taken Title', case_id: a.id });
  });
});

describe('a next date in the diary reaches the Calendar', () => {
  it('adds the hearing and moves the case next date', async () => {
    const c = await casesService.create(matter('Diary Next Date Case'), firm.id);
    const e = await diaryService.create(entry(c.title, { caseId: c.id, nextHearingDate: day(9) }), firm.id);
    expect(e.nextHearingDate).toBe(day(9));
    expect(await hearingsOf(c.id)).toEqual([{ d: day(9), source: 'diary', outcome: null }]);
    expect(await nextDateOf(c.id)).toBe(day(9));

    const month = await hearingsService.listForDay(firm.id, day(9));
    expect(month.some((h) => h.caseId === c.id)).toBe(true);
  });

  it('never adds a second hearing on a day that has one, and keeps an earlier next date', async () => {
    const c = await casesService.create(matter('Busy Day Case', { next: day(4) }), firm.id);
    await materializeCaseHearings(firm.id, c.id);
    await hearingsService.create({ case: c.title, caseId: c.id, time: '11:00', court: 'X', purpose: 'Mention', status: 'upcoming', date: day(12) }, firm.id);
    await diaryService.create(entry(c.title, { caseId: c.id, nextHearingDate: day(12) }), firm.id);
    const rows = await hearingsOf(c.id);
    expect(rows.filter((r) => r.d === day(12))).toHaveLength(1);
    // day(4) is still to come and earlier than day(12).
    expect(await nextDateOf(c.id)).toBe(day(4));
  });

  it("today's hearing is done once the diary records the next date", async () => {
    const c = await casesService.create(matter('Heard Today Case', { next: day(0) }), firm.id);
    await diaryService.create(entry(c.title, { caseId: c.id, date: day(0), nextHearingDate: day(14) }), firm.id);
    expect(await nextDateOf(c.id)).toBe(day(14));
  });

  it('a past next date adds nothing and never moves the case date back', async () => {
    const c = await casesService.create(matter('Old Entry Case', { next: day(6) }), firm.id);
    await diaryService.create(entry(c.title, { caseId: c.id, date: day(-20), nextHearingDate: day(-10) }), firm.id);
    expect((await hearingsOf(c.id)).some((r) => r.d === day(-10))).toBe(false);
    expect(await nextDateOf(c.id)).toBe(day(6));
  });

  it('an unlinked entry adds no hearing', async () => {
    const sql = getIntegrationSql();
    const e = await diaryService.create(entry('Nobody By This Name', { nextHearingDate: day(8) }), firm.id);
    expect(e.caseId).toBeNull();
    const rows = await sql`select 1 from hearings where diary_entry_id = ${e.id}::uuid`;
    expect(rows.length).toBe(0);
  });

  it('correcting the next date moves the hearing; deleting the entry removes it', async () => {
    const c = await casesService.create(matter('Corrected Date Case'), firm.id);
    const e = await diaryService.create(entry(c.title, { caseId: c.id, nextHearingDate: day(10) }), firm.id);
    await diaryService.update(e.id, { nextHearingDate: day(11) }, firm.id);
    expect(await hearingsOf(c.id)).toEqual([{ d: day(11), source: 'diary', outcome: null }]);
    expect(await nextDateOf(c.id)).toBe(day(11));

    // Editing something else leaves the hearing alone.
    await diaryService.update(e.id, { detail: 'Typo fixed' }, firm.id);
    expect(await hearingsOf(c.id)).toEqual([{ d: day(11), source: 'diary', outcome: null }]);

    expect(await diaryService.remove(e.id, firm.id)).toBe(true);
    expect(await hearingsOf(c.id)).toEqual([]);
    expect(await nextDateOf(c.id)).toBeNull();
  });

  it('the eCourts sync keeps diary and adjourned hearings', async () => {
    const c = await casesService.create(matter('Synced Diary Case', { cnr: 'TSTD010000012026' }), firm.id);
    // An eCourts row from an earlier sync, adjourned by the advocate.
    const sql = getIntegrationSql();
    const [ec] = await sql<Array<{ id: string }>>`
      insert into hearings (case_id, firm_id, case_label, hearing_time, court, purpose, status, hearing_date, source)
      values (${c.id}::uuid, ${firm.id}::uuid, ${c.title}, '10:30', 'City Civil Court', 'Evidence', 'upcoming', ${day(2)}::date, 'ecourts')
      returning id`;
    await hearingsService.adjourn(ec!.id, { to: day(16), reason: 'Witness absent' }, firm.id);
    await diaryService.create(entry(c.title, { caseId: c.id, nextHearingDate: day(30) }), firm.id);

    lookupByCnr.mockResolvedValue({
      court_name: 'City Civil Court',
      purpose_name: 'Evidence',
      date_next_list: day(16),
      historyOfCaseHearing: [{ todays_date1: day(2), purpose: 'Evidence', judge_name: 'Court 4' }],
    });
    await syncCaseFromEcourts(c.id, firm.id);

    const rows = await hearingsOf(c.id);
    expect(rows).toEqual([
      { d: day(2), source: 'manual', outcome: 'adjourned' },
      { d: day(16), source: 'manual', outcome: null },
      { d: day(30), source: 'diary', outcome: null },
    ]);
  });
});

describe('Adjourned to <date>', () => {
  it('marks the hearing, adds the next one, moves the next date and logs a diary entry', async () => {
    const sql = getIntegrationSql();
    const c = await casesService.create(matter('Adjourned Case', { next: day(0) }), firm.id);
    const h = await hearingsService.create({ case: c.title, caseId: c.id, time: '11:15', court: 'Hall 2', purpose: 'Evidence', status: 'today', date: day(0) }, firm.id);

    const res = await hearingsService.adjourn(h.id!, { to: day(21), reason: 'Counsel unwell' }, firm.id);
    expect(res.hearing).toMatchObject({ outcome: 'adjourned', adjournedTo: day(21), outcomeNote: 'Counsel unwell' });
    expect(res.next).toMatchObject({ date: day(21), time: '11:15', court: 'Hall 2', purpose: 'Evidence', status: 'upcoming' });
    expect(await nextDateOf(c.id)).toBe(day(21));

    const diary = await sql<Array<{ case_id: string; detail: string; next: string }>>`
      select case_id, detail, to_char(next_hearing_date, 'YYYY-MM-DD') as next
      from diary_entries where case_id = ${c.id}::uuid`;
    expect(diary).toHaveLength(1);
    expect(diary[0]!.detail).toMatch(/^Adjourned to .*Reason: Counsel unwell$/);
    expect(diary[0]!.next).toBe(day(21));

    // The day view shows it as adjourned.
    const today = await hearingsService.listForDay(firm.id, day(0));
    expect(today.find((x) => x.id === h.id)).toMatchObject({ outcome: 'adjourned', adjournedTo: day(21) });

    // The case page: the hearing says adjourned, and the diary is there.
    const timeline = await timelineOf(c.id, 'advocate');
    const ev = timeline.find((x) => x.id === `hearing:${h.id}`);
    expect(ev).toMatchObject({ adjournedTo: day(21), hearingId: h.id });
    expect(ev!.title).toContain('Adjourned to');
    expect(timeline.some((x) => x.kind === 'diary')).toBe(true);
    const portal = await timelineOf(c.id, 'portal');
    expect(portal.some((x) => x.kind === 'diary')).toBe(false);
    expect(portal.find((x) => x.id === `hearing:${h.id}`)!.body).not.toContain('Counsel unwell');
  });

  it('refuses a second adjournment, a date not after the hearing, and a past date', async () => {
    const c = await casesService.create(matter('Adjourn Rules Case'), firm.id);
    const h = await hearingsService.create({ case: c.title, caseId: c.id, time: '10:30', court: 'X', purpose: 'Hearing', status: 'upcoming', date: day(5) }, firm.id);
    await expect(hearingsService.adjourn(h.id!, { to: day(5) }, firm.id)).rejects.toMatchObject({ status: 400 });
    await expect(hearingsService.adjourn(h.id!, { to: day(3) }, firm.id)).rejects.toMatchObject({ status: 400 });

    const past = await hearingsService.create({ case: c.title, caseId: c.id, time: '10:30', court: 'X', purpose: 'Hearing', status: 'past', date: day(-9) }, firm.id);
    await expect(hearingsService.adjourn(past.id!, { to: day(-2) }, firm.id)).rejects.toMatchObject({ status: 400 });

    await hearingsService.adjourn(h.id!, { to: day(8) }, firm.id);
    await expect(hearingsService.adjourn(h.id!, { to: day(9) }, firm.id)).rejects.toMatchObject({ status: 409 });
    // Another firm can't touch it.
    await expect(hearingsService.adjourn(h.id!, { to: day(9) }, other.id)).rejects.toMatchObject({ status: 404 });
  });

  it("an adjourned hearing no longer counts as the case's next date", async () => {
    const c = await casesService.create(matter('Next Date After Adjourn'), firm.id);
    const h = await hearingsService.create({ case: c.title, caseId: c.id, time: '10:30', court: 'X', purpose: 'Hearing', status: 'upcoming', date: day(3) }, firm.id);
    await hearingsService.adjourn(h.id!, { to: day(17) }, firm.id);
    // Any later hearing change recomputes the date without the adjourned day.
    const extra = await hearingsService.create({ case: c.title, caseId: c.id, time: '10:30', court: 'X', purpose: 'Mention', status: 'upcoming', date: day(25) }, firm.id);
    await hearingsService.remove(extra.id!, firm.id);
    expect(await nextDateOf(c.id)).toBe(day(17));
  });
});
