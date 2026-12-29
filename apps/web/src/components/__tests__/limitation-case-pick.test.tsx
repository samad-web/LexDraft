/** Owner 2026-12-30: a limitation deadline says which case it is for. The
 *  case box picks a case by id (two cases with one title stay apart), fills
 *  CNR / forum, and the calculator result can be tracked for a case. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CreateLimitationInput } from '@/hooks/useLimitations';

const h = vi.hoisted(() => ({
  can: true,
  offline: false,
  cases: [] as Array<{ id: string; title: string; cnr: string; court: string }>,
}));
vi.mock('@/hooks/useFirmAdmin', () => ({ useCan: () => h.can }));
vi.mock('@/hooks/useCases', () => ({ useCases: () => ({ data: h.cases, isLoading: false }) }));
vi.mock('@/hooks/useLimitations', () => ({
  useCreateLimitation: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateLimitation: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock('@/lib/connectivity', () => ({
  useNet: (sel: (s: { status: string }) => unknown) => sel({ status: h.offline ? 'offline' : 'online' }),
}));
vi.mock('@/store/ui', () => ({ useUIStore: (sel: (s: { showToast: () => void }) => unknown) => sel({ showToast: () => undefined }) }));

import { caseForText, caseOptions, fillFromCase } from '../CasePicker';
import { saveTracked, splitReference, trackInput, TrackDeadline, type TrackDraft } from '../TrackDeadline';

const RAVI_1 = { id: 'c1', title: 'Ravi v. State', cnr: 'KAHC010001232024', court: 'High Court of Karnataka' };
const RAVI_2 = { id: 'c2', title: 'Ravi v. State', cnr: 'KABN020004562025', court: 'City Civil Court' };
const MEENA = { id: 'c3', title: 'Meena v. Arun', cnr: '', court: 'Family Court, Bengaluru' };

beforeEach(() => {
  h.can = true;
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

  it('same title, no CNR, same court: still two options', () => {
    const a = { id: 'a', title: 'X v Y', cnr: '', court: 'DC' };
    const b = { id: 'b', title: 'x v y ', cnr: '', court: 'DC' };
    expect(caseOptions([a, b]).map((o) => o.value)).toEqual(['X v Y (DC)', 'x v y (DC) #2']);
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
});

describe('Add / Edit deadline form', () => {
  it('picking a case fills CNR and forum when they are empty', () => {
    expect(fillFromCase({ cnr: '', forum: '' }, RAVI_1)).toEqual({ cnr: RAVI_1.cnr, forum: RAVI_1.court });
  });

  it('keeps what the advocate typed', () => {
    expect(fillFromCase({ cnr: 'MY/1', forum: '' }, RAVI_1)).toEqual({ cnr: 'MY/1', forum: RAVI_1.court });
    expect(fillFromCase({ cnr: '', forum: 'Sessions Court' }, MEENA)).toEqual({ cnr: '', forum: 'Sessions Court' });
    expect(fillFromCase({ cnr: 'A', forum: 'B' }, null)).toEqual({ cnr: 'A', forum: 'B' });
  });

  it('sends the picked case by id and can be opened for a case from the case page', () => {
    const modal = readFileSync(resolve(__dirname, '../NewLimitationModal.tsx'), 'utf8');
    expect(modal).toContain('const keepCase = !!pick.caseId && pick.caseId === limitation?.caseId;');
    expect(modal).toContain('...(pick.caseId && !keepCase ? { caseId: pick.caseId } : {})');
    expect(modal).toContain('<CasePicker value={pick} onChange={onPickCase} required allowFreeText');
    expect(modal).toContain('setPick({ caseId: limitation.caseId ?? null, label: limitation.caseLabel })');
    const tabs = readFileSync(resolve(__dirname, '../case/CaseTabs.tsx'), 'utf8');
    expect(tabs).toContain('forCase={{ id: caseId, title, cnr, court }}');
  });
});

describe('calculator: Track this deadline', () => {
  const byFiling: TrackDraft = {
    filingType: 'Suit for recovery of money lent',
    deadline: '2029-12-30',
    computedFrom: '2026-12-30',
    ...splitReference('Limitation Act 1963, Sch. I, Art. 19'),
  };

  it('splits the citation into statute and section', () => {
    expect(splitReference('Limitation Act 1963, Sch. I, Art. 19')).toEqual({ basisStatute: 'Limitation Act 1963', basisSection: 'Sch. I, Art. 19' });
    expect(splitReference('NI Act s.138')).toEqual({ basisStatute: 'NI Act s.138' });
    expect(splitReference('')).toEqual({});
  });

  it('builds the deadline for the case: id, title, CNR, forum, filing type, dates, basis', () => {
    expect(trackInput(byFiling, RAVI_2)).toEqual({
      caseId: 'c2', caseLabel: 'Ravi v. State', cnr: 'KABN020004562025', forum: 'City Civil Court',
      filingType: 'Suit for recovery of money lent', deadline: '2029-12-30', computedFrom: '2026-12-30', filedBy: '',
      basisStatute: 'Limitation Act 1963', basisSection: 'Sch. I, Art. 19',
    });
    const byMatter: TrackDraft = {
      filingType: 'Civil suit', deadline: '2029-12-30', computedFrom: '2026-12-30',
      matterType: 'Civil suit', basisStatute: 'Limitation Act, 1963', basisSection: 'Art. 113',
    };
    expect(trackInput(byMatter, MEENA)).toMatchObject({
      caseId: 'c3', matterType: 'Civil suit', basisStatute: 'Limitation Act, 1963', basisSection: 'Art. 113', cnr: '',
    });
  });

  it('"Track for this case" saves it and says "Deadline added for <case>"', async () => {
    const create = vi.fn(async (input: CreateLimitationInput) => ({ caseLabel: input.caseLabel }));
    const toasts: Array<{ type: string; text: string }> = [];
    expect(await saveTracked(byFiling, RAVI_1, create, (t) => toasts.push(t))).toBe(true);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ caseId: 'c1', deadline: '2029-12-30' }));
    expect(toasts).toEqual([{ type: 'sage', text: 'Deadline added for Ravi v. State' }]);
  });

  it('a refused save shows the reason and is not marked saved', async () => {
    const create = vi.fn(async () => { throw Object.assign(new Error('x'), { response: { data: { error: 'Case not found' } } }); });
    const toasts: Array<{ type: string; text: string }> = [];
    expect(await saveTracked(byFiling, RAVI_1, create, (t) => toasts.push(t))).toBe(false);
    expect(toasts).toEqual([{ type: 'vermillion', text: 'Case not found' }]);
  });

  it('shows a case box and the button, off until a case is picked', () => {
    const html = renderToStaticMarkup(<TrackDeadline draft={byFiling} />);
    expect(html).toContain('Track this deadline');
    expect(html).toContain('Which case is this deadline for?');
    expect(html).toMatch(/<button type="button" class="btn btn-primary" disabled="">Track for this case<\/button>/);
    expect(html).not.toContain('needs internet');
  });

  it('offline: the button stays off with a short note', () => {
    h.offline = true;
    const html = renderToStaticMarkup(<TrackDeadline draft={byFiling} />);
    expect(html).toContain('Saving a deadline needs internet. The calculator works offline.');
    expect(html).toMatch(/disabled="">Track for this case/);
  });

  it('is not shown to someone who cannot add deadlines', () => {
    h.can = false;
    expect(renderToStaticMarkup(<TrackDeadline draft={byFiling} />)).toBe('');
  });

  it('is under the result in both calculator modes', () => {
    const calc = readFileSync(resolve(__dirname, '../LimitationCalculator.tsx'), 'utf8');
    expect(calc.match(/<TrackDeadline/g)).toHaveLength(2);
    expect(calc).toContain('computedFrom: calc.data.triggerDate');
    expect(calc).toContain('basisSection: ruleCalc.data.basisSection');
  });
});
