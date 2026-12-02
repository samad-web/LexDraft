// court-mode-ai-queue (owner 2026-12-02): AI requests written in court are kept
// on the phone and never run by themselves; one tap opens the Draft page filled in.
import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false, isPluginAvailable: () => false } }));
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });

import { getStore, cleanup } from '../court/store';
import { addAiRequest, draftNavState, listAiRequests, removeAiRequest, suggestPaper, suggestedBrief, useAiRequests } from '../court/ai-requests';

const c = { id: 'A', cnr: 'TNCH010012342026', title: 'Test Sample v. Demo Builders', court: 'City Civil Court, Chennai', client: 'Test Client', type: 'Civil', stage: 'Hearing' } as never;

describe('court-mode-ai-queue: requests written in court', () => {
  it('kept on the phone, counted, removed when opened or deleted', async () => {
    const store = (await getStore())!;
    await store.clearAll();
    const r = await addAiRequest(store, 'A', '  Adjournment memo — respondent counsel unwell  ');
    expect(r.text).toBe('Adjournment memo — respondent counsel unwell');
    expect(useAiRequests.getState().count).toBe(1);
    expect((await listAiRequests(store, 'A')).map((x) => x.id)).toEqual([r.id]);
    await removeAiRequest(store, r.id);
    expect(useAiRequests.getState().count).toBe(0);
  });

  it('never deleted by the nightly cleanup (the advocate’s own unsent work)', async () => {
    const store = (await getStore())!;
    await store.clearAll();
    await addAiRequest(store, 'old', 'Written submissions');
    await store.put({ key: 'case-meta:old', kind: 'case-meta', caseId: 'old', value: { hearingDates: ['2026-01-01'] } });
    await cleanup(store, '2026-12-02');
    expect(await listAiRequests(store, 'old')).toHaveLength(1);
  });

  it('opens the Draft page with the case (as "Draft for this case") and the request filled in', () => {
    expect(draftNavState(c, 'Adjournment memo')).toEqual({
      caseContext: { id: 'A', cnr: 'TNCH010012342026', title: 'Test Sample v. Demo Builders', court: 'City Civil Court, Chennai', client: 'Test Client', type: 'Civil', stage: 'Hearing' },
      brief: 'Adjournment memo',
    });
  });
});

describe('court-mode-ai-queue: suggested papers for today', () => {
  it('suggests a paper from the hearing purpose; adjournment memo otherwise', () => {
    expect(suggestPaper('Arguments')).toBe('Written submissions');
    expect(suggestPaper('Evidence of PW2')).toBe('List of witnesses');
    expect(suggestPaper('Bail hearing')).toBe('Bail application');
    expect(suggestPaper('Counter filing')).toBe('Counter affidavit');
    expect(suggestPaper('Hearing')).toBe('Adjournment memo');
    expect(suggestPaper(undefined)).toBe('Adjournment memo');
  });

  it('the filled-in request names the case, court and hearing', () => {
    expect(suggestedBrief('Adjournment memo', c, { date: '2026-12-02', time: '10:30', court: 'City Civil Court', purpose: 'Arguments' }))
      .toBe('Adjournment memo in Test Sample v. Demo Builders, City Civil Court, Chennai for the hearing on 2026-12-02 at 10:30 (Arguments).');
  });
});
