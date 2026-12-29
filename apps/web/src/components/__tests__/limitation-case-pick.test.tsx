/** Owner 2026-12-30: a limitation deadline says which case it is for. The
 *  case box picks a case by id (two cases with one title stay apart), fills
 *  CNR / forum (and replaces them when the case is switched), and a
 *  calculator result can be tracked for a case - firm dates only. */
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CreateLimitationInput, LimitationRow } from '@/hooks/useLimitations';

const h = vi.hoisted(() => ({
  features: new Set<string>(['matter.create', 'limitation.use']),
  offline: false,
  cases: [] as Array<{ id: string; title: string; cnr: string; court: string }>,
}));
vi.mock('@/hooks/useFirmAdmin', () => ({ useCan: (f: string) => h.features.has(f) }));
vi.mock('@/hooks/useCases', () => ({ useCases: () => ({ data: h.cases, isLoading: false }) }));
vi.mock('@/hooks/useLimitations', () => ({
  useCreateLimitation: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateLimitation: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useLimitations: () => ({ data: [], isLoading: false }),
}));
vi.mock('@/lib/connectivity', () => ({
  useNet: (sel: (s: { status: string }) => unknown) => sel({ status: h.offline ? 'offline' : 'online' }),
}));
vi.mock('@/store/ui', () => ({ useUIStore: (sel: (s: { showToast: () => void }) => unknown) => sel({ showToast: () => undefined }) }));
vi.mock('@/components/NewLimitationModal', () => ({
  NewLimitationModal: ({ forCase }: { forCase?: { id: string } | null }) => <i data-limitation-modal={forCase?.id ?? ''} />,
}));

import { caseForText, caseOptions, fillFromCase, uniqueCaseForTitle } from '../CasePicker';
import {
  isEstimateRule, NI138_COMPLAINT, NI138_NOTICE, planForFiling, planForRule, saveTracked, splitReference,
  trackInput, TrackDeadline, type TrackDraft, type TrackPlan,
} from '../TrackDeadline';
import { applyCasePick, limitationBody, lockedCnr, type CaseFields } from '@/lib/limitation-form';
import { localCalc } from '@/lib/court/calculators';
import { CaseWorkTab } from '../case/CaseTabs';

const RAVI_1 = { id: 'c1', title: 'Ravi v. State', cnr: 'KAHC010001232024', court: 'High Court of Karnataka' };
const RAVI_2 = { id: 'c2', title: 'Ravi v. State', cnr: 'KABN020004562025', court: 'City Civil Court' };
const MEENA = { id: 'c3', title: 'Meena v. Arun', cnr: '', court: 'Family Court, Bengaluru' };

beforeEach(() => {
  h.features = new Set(['matter.create', 'limitation.use']);
  h.offline = false;
  h.cases = [RAVI_1, RAVI_2, MEENA];
});

describe('case box options', () => {
  it('one option per case; two cases with one title are told apart by CNR', () => {
    const opts = caseOptions(h.cases);
    expect(opts.map((o) => [o.value, o.case.id, o.hint])).toEqual([
      ['Meena v. Arun', 'c3', 'Family Court, Bengaluru'],
      ['Ravi v. State (KABN020004562025)', 'c2', 'KABN020004562025'],
      ['Ravi v. State (KAHC010001232024)', 'c1', 'KAHC010001232024'],
    ]);
  });

  it('same title, no CNR: none keeps the bare title; same court too: numbered', () => {
    const a = { id: 'a', title: 'X v Y', cnr: 'CNR-A', court: '' };
    const b = { id: 'b', title: 'x v y ', cnr: '', court: '' };
    expect(caseOptions([a, b]).map((o) => o.value)).toEqual(['X v Y (CNR-A)', 'x v y (no CNR)']);
    const c = { id: 'c', title: 'X v Y', cnr: '', court: 'DC' };
    const d = { id: 'd', title: 'X v Y', cnr: '', court: 'DC' };
    expect(caseOptions([c, d]).map((o) => o.value)).toEqual(['X v Y (DC)', 'X v Y (DC) #2']);
  });

  it('typed text picks a case only on an exact name (case and spaces ignored)', () => {
    const opts = caseOptions(h.cases);
    expect(caseForText(opts, '  meena v. arun ')?.id).toBe('c3');
    expect(caseForText(opts, 'Ravi v. State (KABN020004562025)')?.id).toBe('c2');
    // The shared title alone names two cases: no pick.
    expect(caseForText(opts, 'Ravi v. State')).toBeNull();
    expect(caseForText(opts, 'Meena')).toBeNull();
    expect(caseForText(opts, '')).toBeNull();
  });

  it('an old name-only deadline is linked only when exactly one case has that title', () => {
    expect(uniqueCaseForTitle(h.cases, ' meena v. arun')?.id).toBe('c3');
    expect(uniqueCaseForTitle(h.cases, 'Ravi v. State')).toBeNull();
    // Two cases with one title, one with no CNR or court: still no link.
    const bare = { id: 'b', title: 'Ravi v. State', cnr: '', court: '' };
    expect(uniqueCaseForTitle([RAVI_1, bare], 'Ravi v. State')).toBeNull();
    expect(uniqueCaseForTitle(h.cases, 'Not a case')).toBeNull();
  });
});

describe('Add / Edit deadline form: CNR and forum', () => {
  const empty: CaseFields = { pick: { caseId: null, label: '' }, cnr: '', forum: '', lastPicked: null };
  const pickCase = (f: CaseFields, c: typeof RAVI_1) => applyCasePick(f, { caseId: c.id, label: c.title }, c);
  const type = (f: CaseFields, text: string) => applyCasePick(f, { caseId: null, label: text }, null);

  it('picking a case fills CNR and forum when they are empty', () => {
    expect(pickCase(empty, RAVI_1)).toMatchObject({ cnr: RAVI_1.cnr, forum: RAVI_1.court, lastPicked: RAVI_1 });
  });

  it("switching case replaces the first case's CNR and forum, also after typing to search", () => {
    let f = pickCase(empty, RAVI_1);
    f = type(f, 'Mee');
    expect(f).toMatchObject({ pick: { caseId: null }, cnr: RAVI_1.cnr, lastPicked: RAVI_1 });
    f = pickCase(f, MEENA);
    expect(f).toMatchObject({ pick: { caseId: 'c3' }, cnr: '', forum: MEENA.court });
    f = pickCase(f, RAVI_2);
    expect(f).toMatchObject({ cnr: RAVI_2.cnr, forum: RAVI_2.court });
  });

  it('keeps what the advocate typed', () => {
    let f = pickCase(empty, RAVI_1);
    f = { ...f, forum: 'Bench at Dharwad' };
    f = pickCase(f, RAVI_2);
    expect(f).toMatchObject({ cnr: RAVI_2.cnr, forum: 'Bench at Dharwad' });
    expect(fillFromCase({ cnr: 'MY/1', forum: '' }, RAVI_1)).toEqual({ cnr: 'MY/1', forum: RAVI_1.court });
    expect(fillFromCase({ cnr: 'A', forum: 'B' }, null)).toEqual({ cnr: 'A', forum: 'B' });
  });

  it("opened from case A's page and switched to case B: B's CNR and court", () => {
    const fromCasePage: CaseFields = { pick: { caseId: 'c1', label: RAVI_1.title }, cnr: RAVI_1.cnr, forum: RAVI_1.court, lastPicked: RAVI_1 };
    expect(pickCase(fromCasePage, RAVI_2)).toMatchObject({ cnr: RAVI_2.cnr, forum: RAVI_2.court });
  });

  it("editing a deadline of case A and moving it to C (the row's case counts as the last one)", () => {
    const row: CaseFields = { pick: { caseId: 'c1', label: RAVI_1.title }, cnr: RAVI_1.cnr, forum: RAVI_1.court, lastPicked: RAVI_1 };
    expect(pickCase(row, MEENA)).toMatchObject({ cnr: '', forum: MEENA.court });
  });
});

describe('Add / Edit deadline form: what is sent', () => {
  const values = { cnr: ' C ', filingType: ' Appeal ', forum: ' F ', deadline: '2027-01-30', filedBy: ' RM ' };
  const row = { id: 'l1', caseId: 'c1', caseLabel: 'Ravi v. State', cnr: '', filingType: 'Appeal', forum: '', deadline: '2027-01-30', filedBy: '', daysRemaining: 3 } as LimitationRow;

  it('a new deadline for a picked case sends its id', () => {
    expect(limitationBody({ ...values, pick: { caseId: 'c2', label: 'Ravi v. State (KABN020004562025)' } }, null)).toEqual({
      caseLabel: 'Ravi v. State (KABN020004562025)', caseId: 'c2', cnr: 'C', filingType: 'Appeal', forum: 'F', deadline: '2027-01-30', filedBy: 'RM',
    });
  });

  it('a typed name (no case) is sent as typed, without an id, as before', () => {
    const b = limitationBody({ ...values, pick: { caseId: null, label: ' New matter ' } }, null);
    expect(b.caseLabel).toBe('New matter');
    expect('caseId' in b).toBe(false);
  });

  it('an edit that keeps the case sends no id and the saved name', () => {
    const b = limitationBody({ ...values, pick: { caseId: 'c1', label: 'Ravi v. State (KAHC010001232024)' } }, row);
    expect(b.caseLabel).toBe('Ravi v. State');
    expect('caseId' in b).toBe(false);
  });

  it('an edit that moves the case sends the new id', () => {
    expect(limitationBody({ ...values, pick: { caseId: 'c3', label: 'Meena v. Arun' } }, row)).toMatchObject({ caseId: 'c3', caseLabel: 'Meena v. Arun' });
  });

  it('an old name-only row that gets linked sends the id', () => {
    const old = { ...row, caseId: null, caseLabel: 'Meena v. Arun' } as LimitationRow;
    expect(limitationBody({ ...values, pick: { caseId: 'c3', label: 'Meena v. Arun' } }, old)).toMatchObject({ caseId: 'c3' });
  });
});

describe('calculator: Track this deadline', () => {
  const byFiling: TrackDraft = {
    filingType: 'Suit for recovery of money lent',
    deadline: '2029-12-30',
    computedFrom: '2026-12-30',
    ...splitReference('Limitation Act 1963, Sch. I, Art. 19'),
  };
  const plan: TrackPlan = { drafts: [byFiling] };

  it('splits the citation into statute and section', () => {
    expect(splitReference('Limitation Act 1963, Sch. I, Art. 19')).toEqual({ basisStatute: 'Limitation Act 1963', basisSection: 'Sch. I, Art. 19' });
    expect(splitReference('NI Act s.138')).toEqual({ basisStatute: 'NI Act s.138' });
    expect(splitReference('')).toEqual({});
  });

  it('a one-deadline filing type saves that deadline with its basis', () => {
    const id = localCalc.filingTypes().items.find((t) => t.id !== 'ni138-dishonor')!.id;
    const r = localCalc.calculate({ filingTypeId: id, triggerDate: '2026-12-30' });
    const p = planForFiling(r as never);
    expect(p.drafts).toHaveLength(1);
    expect(p.drafts[0]).toMatchObject({ deadline: r.deadline, computedFrom: '2026-12-30', filingType: r.filingType.label });
    expect(p.note).toBeUndefined();
  });

  it('only NI Act s.138 is a ladder (every other filing type has one deadline, no steps)', () => {
    const ladders = localCalc.filingTypes().items
      .filter((t) => localCalc.calculate({ filingTypeId: t.id, triggerDate: '2026-12-30' }).steps.length > 0)
      .map((t) => t.id);
    expect(ladders).toEqual(['ni138-dishonor']);
  });

  it('NI Act s.138 without the notice date: only the 30-day notice deadline, never the estimated complaint date', () => {
    const r = localCalc.calculate({ filingTypeId: 'ni138-dishonor', triggerDate: '2026-12-01' });
    const p = planForFiling(r as never, undefined);
    expect(p.drafts).toEqual([{
      filingType: NI138_NOTICE, deadline: '2026-12-31', computedFrom: '2026-12-01',
      basisStatute: 'Negotiable Instruments Act 1881', basisSection: '§138 proviso (b)',
    }]);
    expect(p.drafts.map((d) => d.deadline)).not.toContain(r.deadline);
    expect(p.note).toContain('cannot be extended');
    expect(p.note).toContain('only an estimate, so they are not saved');
  });

  it('NI Act s.138 with the notice date: the exact complaint deadline', () => {
    const r = localCalc.calculate({ filingTypeId: 'ni138-dishonor', triggerDate: '2026-09-01', noticeReceivedDate: '2026-09-29' });
    const p = planForFiling(r as never, '2026-09-29');
    expect(p.drafts).toEqual([{
      filingType: NI138_COMPLAINT, deadline: r.deadline, computedFrom: '2026-09-29',
      basisStatute: 'Negotiable Instruments Act 1881', basisSection: '§138 proviso (c), §142(1)(b)',
    }]);
    expect(r.deadline).toBe('2026-11-15'); // Saketh India example: served 29 Sep -> complaint by 15 Nov
  });

  it('by matter type: a normal rule is saved; the rough s.138 rule is refused with what to do', () => {
    const ok = localCalc.computeDeadline({ matterType: 'Consumer complaint', computedFrom: '2026-12-30' });
    expect(planForRule(ok as never).drafts).toEqual([expect.objectContaining({
      filingType: 'Consumer complaint', matterType: 'Consumer complaint', deadline: ok.deadline, basisSection: '§69',
    })]);
    const rough = localCalc.computeDeadline({ matterType: 'Complaint under §138 NI Act (full ladder)', computedFrom: '2026-12-30' });
    expect(isEstimateRule(rough)).toBe(true);
    const p = planForRule(rough as never);
    expect(p.drafts).toEqual([]);
    expect(p.note).toContain('rough estimate');
    // No other rule is an estimate.
    const others = localCalc.rules().items.filter((r) => isEstimateRule(r));
    expect(others.map((r) => r.matterType)).toEqual(['Complaint under §138 NI Act (full ladder)']);
  });

  it('builds the deadline for the case: id, title, CNR, forum, filing type, dates, basis', () => {
    expect(trackInput(byFiling, RAVI_2)).toEqual({
      caseId: 'c2', caseLabel: 'Ravi v. State', cnr: 'KABN020004562025', forum: 'City Civil Court',
      filingType: 'Suit for recovery of money lent', deadline: '2029-12-30', computedFrom: '2026-12-30', filedBy: '',
      basisStatute: 'Limitation Act 1963', basisSection: 'Sch. I, Art. 19',
    });
  });

  it('"Track for this case" saves it and says "Deadline added for <case>"', async () => {
    const create = vi.fn(async (input: CreateLimitationInput) => ({ caseLabel: input.caseLabel }));
    const toasts: Array<{ type: string; text: string }> = [];
    expect(await saveTracked([byFiling], RAVI_1, create, (t) => toasts.push(t))).toBe(true);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ caseId: 'c1', deadline: '2029-12-30' }));
    expect(toasts).toEqual([{ type: 'sage', text: 'Deadline added for Ravi v. State' }]);
  });

  it('several deadlines: all saved, one message', async () => {
    const create = vi.fn(async (input: CreateLimitationInput) => ({ caseLabel: input.caseLabel }));
    const toasts: Array<{ type: string; text: string }> = [];
    expect(await saveTracked([byFiling, { ...byFiling, deadline: '2030-01-05' }], MEENA, create, (t) => toasts.push(t))).toBe(true);
    expect(create).toHaveBeenCalledTimes(2);
    expect(toasts).toEqual([{ type: 'sage', text: '2 deadlines added for Meena v. Arun' }]);
  });

  it('a refused save shows the reason and is not marked saved', async () => {
    const create = vi.fn(async () => { throw Object.assign(new Error('x'), { response: { data: { error: 'Case not found' } } }); });
    const toasts: Array<{ type: string; text: string }> = [];
    expect(await saveTracked([byFiling], RAVI_1, create, (t) => toasts.push(t))).toBe(false);
    expect(toasts).toEqual([{ type: 'vermillion', text: 'Case not found' }]);
  });

  it('shows a case box and the button, off until a case is picked', () => {
    const html = renderToStaticMarkup(<TrackDeadline plan={plan} />);
    expect(html).toContain('Track this deadline');
    expect(html).toContain('Which case is this deadline for?');
    expect(html).toMatch(/<button type="button" class="btn btn-primary" disabled="">Track for this case<\/button>/);
    expect(html).not.toContain('needs internet');
  });

  it('nothing to save (estimate only): the note, no case box and no button', () => {
    const html = renderToStaticMarkup(<TrackDeadline plan={{ drafts: [], note: 'This date is a rough estimate' }} />);
    expect(html).toContain('This date is a rough estimate');
    expect(html).not.toContain('Track for this case');
    expect(html).not.toContain('Which case is this deadline for?');
  });

  it('offline: the button stays off with a short note', () => {
    h.offline = true;
    const html = renderToStaticMarkup(<TrackDeadline plan={plan} />);
    expect(html).toContain('Saving a deadline needs internet. The calculator works offline.');
    expect(html).toMatch(/disabled="">Track for this case/);
  });

  it('is not shown to someone who cannot add deadlines', () => {
    h.features.delete('matter.create');
    expect(renderToStaticMarkup(<TrackDeadline plan={plan} />)).toBe('');
  });
});

describe('case page: Add deadline', () => {
  const tab = () => renderToStaticMarkup(
    <MemoryRouter>
      <CaseWorkTab caseId="c1" title={RAVI_1.title} cnr={RAVI_1.cnr} court={RAVI_1.court} tasks={[]} tasksLoading={false} onAddTask={() => undefined} />
    </MemoryRouter>,
  );

  it('people who can add deadlines get the button and the form for this case', () => {
    const html = tab();
    expect(html).toContain('Add deadline');
    expect(html).toContain('data-limitation-modal="c1"');
    expect(html).toContain('Use Add deadline, or the calculator in the Limitation tracker');
  });

  it('others see the list only', () => {
    h.features.delete('matter.create');
    const html = tab();
    expect(html).not.toContain('Add deadline');
    expect(html).not.toContain('data-limitation-modal');
    expect(html).toContain('Deadlines tracked for this case appear here.');
  });

  it('with the limitation tracker switched off, no deadlines section', () => {
    h.features = new Set(['matter.create']);
    expect(tab()).not.toContain('Limitation deadlines');
  });
});

describe('Add / Edit deadline form: the CNR comes from the picked case', () => {
  const list = [{ id: 'c1', cnr: ' KAHC010001/2024 ' }, { id: 'c2', cnr: '' }, { id: 'c3', cnr: null }];
  const row = { id: 'l1', caseId: 'c1', caseLabel: 'Ravi v. State' } as unknown as LimitationRow;
  it('a picked case with a CNR fixes it (that is what the server saves)', () => {
    expect(lockedCnr({ caseId: 'c1', label: 'Ravi v. State' }, null, list)).toBe('KAHC010001/2024');
  });
  it('a case without a CNR, a typed name, or no case: the field stays free', () => {
    expect(lockedCnr({ caseId: 'c2', label: 'X' }, null, list)).toBe('');
    expect(lockedCnr({ caseId: 'c3', label: 'Y' }, null, list)).toBe('');
    expect(lockedCnr({ caseId: null, label: 'Typed case' }, null, list)).toBe('');
    expect(lockedCnr({ caseId: 'gone', label: 'Z' }, null, list)).toBe('');
  });
  it('an edit that keeps its case sends no id, so its CNR stays editable; moving it locks the new one', () => {
    expect(lockedCnr({ caseId: 'c1', label: 'Ravi v. State' }, row, list)).toBe('');
    expect(lockedCnr({ caseId: 'c1', label: 'Ravi v. State' }, { ...row, caseId: 'c2' } as LimitationRow, list)).toBe('KAHC010001/2024');
  });
});
