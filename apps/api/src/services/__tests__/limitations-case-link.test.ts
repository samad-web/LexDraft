/**
 * Owner 2026-12-30: a limitation deadline says which case it is for. A case
 * picked in the form (caseId) files the deadline to that case by id; it must
 * be a live matter of the firm that the signed-in user can see. Without
 * caseId (older apps) nothing changes: the 0089 trigger links by CNR / title.
 *
 * Unit test with a fake tagged-template db: it records each query and answers
 * the case lookup from `h.cases`. The real trigger and visibility rules are
 * covered by limitations-case-link.integration.test.ts (needs Postgres).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

interface Q { text: string; values: unknown[] }
const h = vi.hoisted(() => ({
  queries: [] as Array<{ text: string; values: unknown[] }>,
  cases: [] as Array<{ id: string; title: string; cnr: string; court: string }>,
  /** case_id the next limitations write returns (what the trigger left). */
  returnedCaseId: null as string | null,
  /** case_id the update returns before the fix-up (trigger re-link). */
  updateCaseId: undefined as string | null | undefined,
}));

vi.mock('../../db/client', () => {
  const row = (caseId: string | null, label = 'L') => ({
    id: '11111111-1111-4111-8111-111111111111', case_label: label, cnr: '', filing_type: 'Appeal', forum: '',
    deadline: '2027-01-30', filed_by: '', matter_type: null, basis_statute: null, basis_section: null,
    computed_from: null, case_id: caseId,
  });
  const fake = (strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.reduce((acc, s, i) => {
      const v = values[i - 1] as { __unsafe?: string } | undefined;
      return acc + (v && typeof v === 'object' && '__unsafe' in v ? v.__unsafe : i > 0 ? '$' : '') + s;
    });
    const plain = values.filter((v) => !(v && typeof v === 'object' && '__unsafe' in (v as object)));
    h.queries.push({ text, values: plain });
    if (text.includes('from cases c')) {
      const [id, firm] = plain as [string, string];
      return Promise.resolve(h.cases.filter((c) => c.id === id && firm === 'f0000000-0000-4000-8000-000000000001'));
    }
    if (text.includes('insert into limitations')) {
      const label = plain[1] as string;
      return Promise.resolve([row((plain[plain.length - 1] as string | null) ?? h.returnedCaseId, label)]);
    }
    if (text.includes('update limitations set case_id =')) {
      return Promise.resolve([row(plain[0] as string)]);
    }
    if (text.includes('update limitations')) {
      return Promise.resolve([row(h.updateCaseId === undefined ? h.returnedCaseId : h.updateCaseId)]);
    }
    throw new Error(`unexpected query: ${text}`);
  };
  const sql = Object.assign(fake, {
    unsafe: (t: string) => ({ __unsafe: t }),
    begin: async (fn: (tx: unknown) => unknown) => fn(sql),
  });
  return { db: () => sql };
});

import { limitationsService } from '../limitations.service';
import { runAsViewer } from '../case-access';

const FIRM = 'f0000000-0000-4000-8000-000000000001';
const OTHER_FIRM = 'f0000000-0000-4000-8000-000000000002';
const CASE = { id: 'c0000000-0000-4000-8000-00000000000a', title: 'Ravi v. State', cnr: 'KAHC010001232024', court: 'High Court of Karnataka' };
const VIEWER = 'a0000000-0000-4000-8000-0000000000aa';

const base = {
  caseLabel: 'typed name', cnr: '', filingType: 'Appeal against decree', forum: '',
  deadline: '2027-01-30', filedBy: 'RM',
};

const limitationWrites = (): Q[] => h.queries.filter((q) => /(insert into|update) limitations/.test(q.text));
const caseLookups = (): Q[] => h.queries.filter((q) => q.text.includes('from cases c'));

beforeEach(() => {
  h.queries.length = 0;
  h.cases = [CASE];
  h.returnedCaseId = null;
  h.updateCaseId = undefined;
});

describe('create with a picked case', () => {
  it('files the deadline to that case by id, with its title, CNR and court', async () => {
    const row = await limitationsService.create({ ...base, caseId: CASE.id }, FIRM);
    expect(row.caseId).toBe(CASE.id);
    expect(row.caseLabel).toBe(CASE.title);
    const ins = limitationWrites()[0]!;
    expect(ins.text).toContain('computed_from, case_id');
    expect(ins.values).toContain(CASE.id);
    expect(ins.values).toContain(CASE.cnr);
    expect(ins.values).toContain(CASE.court);
    expect(ins.values).not.toContain('typed name');
  });

  it("the case's CNR wins over another CNR in the form (e.g. left from a case picked first); a typed forum is kept", async () => {
    await limitationsService.create({ ...base, caseId: CASE.id, cnr: 'OTHER-CASE-CNR', forum: 'District Court' }, FIRM);
    const ins = limitationWrites()[0]!;
    expect(ins.values.slice(1, 5)).toEqual([CASE.title, CASE.cnr, base.filingType, 'District Court']);
    expect(ins.values).not.toContain('OTHER-CASE-CNR');
  });

  it('a case with no CNR keeps the CNR typed in the form', async () => {
    h.cases = [{ ...CASE, cnr: '' }];
    await limitationsService.create({ ...base, caseId: CASE.id, cnr: 'TYPED/1' }, FIRM);
    expect(limitationWrites()[0]!.values.slice(1, 5)).toEqual([CASE.title, 'TYPED/1', base.filingType, CASE.court]);
  });

  it('looks the case up by uuid (any letter case, primary key), not by text', async () => {
    await limitationsService.create({ ...base, caseId: CASE.id }, FIRM);
    const q = caseLookups()[0]!;
    expect(q.text).toContain('c.id = $::uuid');
    expect(q.text).not.toContain('c.id::text');
  });

  it("refuses another firm's case: 404 and nothing saved", async () => {
    await expect(limitationsService.create({ ...base, caseId: CASE.id }, OTHER_FIRM))
      .rejects.toMatchObject({ status: 404, message: 'Case not found' });
    expect(limitationWrites()).toHaveLength(0);
  });

  it('refuses a case hidden from the advocate (private / not theirs): 404 and nothing saved', async () => {
    h.cases = []; // the visibility clause leaves the case out for this viewer
    await expect(runAsViewer(VIEWER, () => limitationsService.create({ ...base, caseId: CASE.id }, FIRM)))
      .rejects.toMatchObject({ status: 404 });
    expect(limitationWrites()).toHaveLength(0);
    // The lookup checks the firm, a live matter, and the 0144 visibility rule for this viewer.
    const q = caseLookups()[0]!;
    expect(q.text).toContain('c.firm_id = $::uuid');
    expect(q.text).toContain('c.deleted_at is null');
    expect(q.text).toContain("c.kind = 'matter'");
    expect(q.text).toContain('case_filter_applies');
    expect(q.text).toContain(VIEWER);
    expect(q.values).toEqual([CASE.id, FIRM]);
  });

  it('without caseId nothing changes: no case lookup, the typed name is kept, case_id left to the trigger', async () => {
    h.returnedCaseId = 'from-trigger';
    const row = await limitationsService.create({ ...base, cnr: 'C1', forum: 'F1' }, FIRM);
    expect(caseLookups()).toHaveLength(0);
    const ins = limitationWrites()[0]!;
    expect(ins.values.slice(1, 5)).toEqual(['typed name', 'C1', 'Appeal against decree', 'F1']);
    expect(ins.values[ins.values.length - 1]).toBeNull();
    expect(row.caseId).toBe('from-trigger');
  });
});

describe('edit with a picked case', () => {
  const ID = '11111111-1111-4111-8111-111111111111';

  it('sets the case and its title in one update when the trigger keeps it', async () => {
    h.updateCaseId = CASE.id;
    const row = await limitationsService.update(ID, { caseId: CASE.id, caseLabel: 'old name' }, FIRM);
    expect(row?.caseId).toBe(CASE.id);
    const writes = limitationWrites();
    expect(writes).toHaveLength(1);
    expect(writes[0]!.values[0]).toBe(CASE.title);
    expect(writes[0]!.text).toContain('case_id       = coalesce($::uuid, case_id)');
    expect(writes[0]!.values).toContain(CASE.id);
  });

  it("moving to another case takes that case's CNR, and its court where the forum is empty or the old case's", async () => {
    await limitationsService.update(ID, { caseId: CASE.id, cnr: 'OLD-CASE-CNR', forum: 'Old Court' }, FIRM);
    const w = limitationWrites()[0]!;
    // cnr: the new case's CNR first.
    expect(w.values.slice(1, 3)).toEqual([CASE.cnr, CASE.cnr]);
    expect(w.text).toContain('(select o.cnr from cases o where o.id = limitations.case_id)');
    expect(w.text).toContain('(select o.court from cases o where o.id = limitations.case_id)');
    expect(w.values).toContain(CASE.court);
  });

  it("moving to a case with no CNR: a CNR equal to the old case's is cleared (no re-link there on a rename)", async () => {
    h.cases = [{ ...CASE, cnr: '' }];
    await limitationsService.update(ID, { caseId: CASE.id }, FIRM);
    const w = limitationWrites()[0]!;
    expect(w.values.slice(1, 4)).toEqual([null, null, true]); // no case CNR; linking
    expect(w.text).toMatch(/= upper\(trim\(coalesce\(\(select o\.cnr from cases o where o\.id = limitations\.case_id\), ''\)\)\)\s+then ''/);
  });

  it('pins the case again when the 0089 trigger re-linked it by name (two cases, one title)', async () => {
    h.updateCaseId = null; // trigger: name changed, case_id unchanged -> re-resolved, ambiguous -> null
    const row = await limitationsService.update(ID, { caseId: CASE.id }, FIRM);
    const writes = limitationWrites();
    expect(writes).toHaveLength(2);
    expect(writes[1]!.text).toContain('update limitations set case_id =');
    expect(writes[1]!.values).toEqual([CASE.id, ID]);
    expect(row?.caseId).toBe(CASE.id);
  });

  it('refuses a case the advocate cannot see: 404, nothing changed', async () => {
    h.cases = [];
    await expect(runAsViewer(VIEWER, () => limitationsService.update(ID, { caseId: CASE.id }, FIRM)))
      .rejects.toMatchObject({ status: 404 });
    expect(limitationWrites()).toHaveLength(0);
  });

  it('without caseId nothing changes: no lookup, the typed name, case_id kept for the trigger', async () => {
    await limitationsService.update(ID, { caseLabel: 'new name' }, FIRM);
    expect(caseLookups()).toHaveLength(0);
    const writes = limitationWrites();
    expect(writes).toHaveLength(1);
    expect(writes[0]!.values[0]).toBe('new name');
    expect(writes[0]!.values).not.toContain(CASE.id);
    // Not linking: CNR and forum are only what the edit sends, as before.
    expect(writes[0]!.values.slice(1, 4)).toEqual([null, null, false]); // no case CNR; not linking
  });
});

describe('request bodies', async () => {
  const { LimitationCreateBody, LimitationUpdateBody } = await import('../../routes/limitations.routes');

  it('caseId is optional: the old body (case name only) still passes unchanged', () => {
    const r = LimitationCreateBody.safeParse({ caseLabel: 'A v B', filingType: 'Appeal', deadline: '2027-01-30' });
    expect(r.success).toBe(true);
    expect(r.success && 'caseId' in r.data).toBe(false);
  });

  it('a caseId must be a uuid', () => {
    expect(LimitationCreateBody.safeParse({ ...base, caseId: CASE.id }).success).toBe(true);
    expect(LimitationCreateBody.safeParse({ ...base, caseId: 'Ravi v. State' }).success).toBe(false);
    expect(LimitationUpdateBody.safeParse({ caseId: CASE.id }).success).toBe(true);
    expect(LimitationUpdateBody.safeParse({ caseId: 'x' }).success).toBe(false);
  });
});
