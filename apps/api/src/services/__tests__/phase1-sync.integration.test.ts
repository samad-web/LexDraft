/**
 * phase1: things saved in one place showing up everywhere else.
 *
 *  - editing a matter with no next date (and clearing a date) works
 *  - a rename carries hearings, tasks, deadlines, expenses and diary entries
 *  - the hearing form matches a typed matter name the way people type it,
 *    never a deleted matter, and only adds a new matter when none matches
 *  - a deleted matter's hearings leave the Calendar
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { casesService } from '../cases.service';
import { hearingsService } from '../hearings.service';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, type SeededFirm } from '../../__tests__/integration-fixtures';

let firm: SeededFirm;

let cnrSeq = 0;
const matter = (title: string, over: Record<string, unknown> = {}) => ({
  cnr: `TEST/P1/${++cnrSeq}`, title, court: 'City Civil Court', stage: 'Pleadings', client: 'Client',
  status: 'Active' as const, next: '', type: 'civil', visibleToClient: false, ...over,
});

/** A local YYYY-MM-DD `days` from today. */
function day(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const hearing = (over: Record<string, unknown>) => ({
  case: '', time: '10:30', court: 'City Civil Court', purpose: 'Arguments', status: 'upcoming' as const,
  date: day(3), ...over,
});

beforeAll(async () => {
  firm = await seedFirm('Phase1 Sync Firm');
});

describe('editing a matter without a next date', () => {
  it('saves when next is blank, and a blank next clears an existing date', async () => {
    const c = await casesService.create(matter('No Date Matter'), firm.id);
    const edited = await casesService.update(c.id, { court: 'High Court', next: '' }, firm.id);
    expect(edited).toMatchObject({ court: 'High Court', next: '' });

    const dated = await casesService.update(c.id, { next: day(10) }, firm.id);
    expect(dated?.next).toBe(day(10));
    const cleared = await casesService.update(c.id, { next: '' }, firm.id);
    expect(cleared?.next).toBe('');
  });

  it('leaves the date alone when next is not sent', async () => {
    const c = await casesService.create(matter('Keep Date Matter', { next: day(12) }), firm.id);
    const edited = await casesService.update(c.id, { court: 'Another Court' }, firm.id);
    expect(edited?.next).toBe(day(12));
  });

  it('a rename with a blank next works too', async () => {
    const c = await casesService.create(matter('Rename No Date'), firm.id);
    const edited = await casesService.update(c.id, { title: 'Renamed No Date', next: '' }, firm.id);
    expect(edited).toMatchObject({ title: 'Renamed No Date', next: '' });
  });
});

describe('a rename carries everything filed under the matter', () => {
  it('relabels hearings, tasks, deadlines, expenses and diary entries', async () => {
    const sql = getIntegrationSql();
    const c = await casesService.create(matter('Iyer v. Port Trust'), firm.id);
    const h = await hearingsService.create(hearing({ case: 'Iyer v. Port Trust', caseId: c.id }), firm.id);
    await sql`insert into tasks (firm_id, case_label, title, assignee) values (${firm.id}::uuid, 'Iyer v. Port Trust', 'File reply', 'A')`;
    await sql`insert into limitations (firm_id, case_label, filing_type, deadline) values (${firm.id}::uuid, 'iyer v. port trust', 'Appeal', ${day(30)}::date)`;
    await sql`insert into expenses (firm_id, expense_no, expense_date, description, category, case_label) values (${firm.id}::uuid, ${`EXP-${cnrSeq}`}, current_date, 'Court fee', 'Fees', 'Iyer v. Port Trust')`;
    await sql`insert into diary_entries (firm_id, entry_date, kind, case_label) values (${firm.id}::uuid, current_date, 'hearing', 'Iyer v. Port Trust')`;

    await casesService.update(c.id, { title: 'Iyer v. Mumbai Port Authority' }, firm.id);

    const [hr] = await sql<Array<{ case_label: string }>>`select case_label from hearings where id = ${h.id!}::uuid`;
    expect(hr?.case_label).toBe('Iyer v. Mumbai Port Authority');
    for (const table of ['tasks', 'limitations', 'expenses']) {
      const rows = await sql<Array<{ case_label: string; case_id: string | null }>>`
        select case_label, case_id from ${sql(table)} where firm_id = ${firm.id}::uuid and case_id = ${c.id}::uuid`;
      expect(rows.map((r) => r.case_label), table).toEqual(['Iyer v. Mumbai Port Authority']);
    }
    const diary = await sql<Array<{ case_label: string }>>`
      select case_label from diary_entries where firm_id = ${firm.id}::uuid and case_label like 'Iyer%'`;
    expect(diary.map((r) => r.case_label)).toEqual(['Iyer v. Mumbai Port Authority']);
  });

  it("leaves another matter's unlinked rows alone when two matters shared the old title", async () => {
    const sql = getIntegrationSql();
    const a = await casesService.create(matter('Twin Diary Title'), firm.id);
    await casesService.create(matter('Twin Diary Title'), firm.id);
    await sql`insert into diary_entries (firm_id, entry_date, kind, case_label) values (${firm.id}::uuid, current_date, 'filing', 'Twin Diary Title')`;
    await casesService.update(a.id, { title: 'Twin Diary Renamed' }, firm.id);
    const diary = await sql<Array<{ case_label: string }>>`
      select case_label from diary_entries where firm_id = ${firm.id}::uuid and case_label like 'Twin Diary%'`;
    expect(diary.map((r) => r.case_label)).toEqual(['Twin Diary Title']);
  });
});

describe('the hearing form matches a typed matter name', () => {
  it('matches case and spaces ignored, without making a TEMP- matter', async () => {
    const sql = getIntegrationSql();
    const c = await casesService.create(matter('Kapoor v. Kapoor'), firm.id);
    await hearingsService.create(hearing({ case: '  KAPOOR v. kapoor ' }), firm.id);
    const [h] = await sql<Array<{ case_id: string }>>`select case_id from hearings where case_label = '  KAPOOR v. kapoor '`;
    expect(h?.case_id).toBe(c.id);
    const temps = await sql`select 1 from cases where firm_id = ${firm.id}::uuid and title ilike '%kapoor%' and cnr like 'TEMP-%'`;
    expect(temps.length).toBe(0);
  });

  it('matches a typed CNR', async () => {
    const sql = getIntegrationSql();
    const c = await casesService.create(matter('By CNR Matter', { cnr: 'MHMM010012342026' }), firm.id);
    await hearingsService.create(hearing({ case: 'mhmm010012342026' }), firm.id);
    const [h] = await sql<Array<{ case_id: string }>>`select case_id from hearings where case_label = 'mhmm010012342026'`;
    expect(h?.case_id).toBe(c.id);
  });

  it('never attaches to a deleted matter: a new one is added instead', async () => {
    const sql = getIntegrationSql();
    const gone = await casesService.create(matter('Deleted Hearing Matter'), firm.id);
    await sql`update cases set deleted_at = now() where id = ${gone.id}::uuid`;
    await hearingsService.create(hearing({ case: 'Deleted Hearing Matter' }), firm.id);
    const [h] = await sql<Array<{ case_id: string }>>`select case_id from hearings where case_label = 'Deleted Hearing Matter'`;
    expect(h?.case_id).not.toBe(gone.id);
    await expect(hearingsService.create(hearing({ case: 'x', caseId: gone.id }), firm.id)).rejects.toMatchObject({ status: 404 });
  });

  it('an edit that keeps the matter name keeps the hearing on its matter', async () => {
    const sql = getIntegrationSql();
    const a = await casesService.create(matter('Same Name Twin'), firm.id);
    await casesService.create(matter('Same Name Twin'), firm.id); // newer twin
    const h = await hearingsService.create(hearing({ case: 'Same Name Twin', caseId: a.id }), firm.id);
    await hearingsService.update(h.id!, hearing({ case: 'Same Name Twin', purpose: 'Evidence' }), firm.id);
    const [row] = await sql<Array<{ case_id: string; purpose: string }>>`select case_id, purpose from hearings where id = ${h.id!}::uuid`;
    expect(row).toMatchObject({ case_id: a.id, purpose: 'Evidence' });
  });
});

describe("a deleted matter's hearings leave the Calendar", () => {
  it('week, day and range reads skip them', async () => {
    const sql = getIntegrationSql();
    const c = await casesService.create(matter('Calendar Deleted Matter'), firm.id);
    const date = day(2);
    await hearingsService.create(hearing({ case: c.title, caseId: c.id, date }), firm.id);
    const before = await hearingsService.listForDay(firm.id, date);
    expect(before.some((h) => h.case === c.title)).toBe(true);

    await sql`update cases set deleted_at = now() where id = ${c.id}::uuid`;
    expect((await hearingsService.listForDay(firm.id, date)).some((h) => h.case === c.title)).toBe(false);
    expect((await hearingsService.week(firm.id, date)).hearings.some((h) => h.case === c.title)).toBe(false);
    expect((await hearingsService.listRange(firm.id, date, date)).some((h) => h.case === c.title)).toBe(false);
  });
});
