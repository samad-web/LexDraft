// court-mode-calculators: limitation, s.138, court fee and stamp duty work with
// no signal, give the API's answers, and never trigger the offline popup.
import { describe, expect, it, vi } from 'vitest';

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false, isPluginAvailable: () => false } }));
vi.stubGlobal('localStorage', (() => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; })());

import { localCalc } from '../court/calculators';
import { calculate } from '../../../../api/src/services/limitations.calculator';
import { calculatorsService } from '../../../../api/src/services/calculators.service';
import { worksOffline } from '../court/board';
import { rememberedFeatures } from '../../hooks/useFirmAdmin';

describe('court-mode-calculators: same answers as the API, on the device', () => {
  it('s.138 ladder (Saketh India): identical to the API calculator', () => {
    const input = { filingTypeId: 'ni138-dishonor', triggerDate: '2026-11-02', noticeReceivedDate: '2026-11-10' };
    expect(localCalc.calculate(input)).toEqual(calculate(input));
    expect(JSON.stringify(localCalc.calculate(input))).toContain('2026');
  });

  it('a Limitation Act article: identical to the API', () => {
    const input = { filingTypeId: 'art-55-breach', triggerDate: '2026-01-15' };
    expect(localCalc.calculate(input)).toEqual(calculate(input));
  });

  it('court fee and stamp duty: identical to the API for a state', () => {
    const [state] = calculatorsService.listStates();
    expect(localCalc.states().items.length).toBeGreaterThan(0);
    expect(localCalc.courtFee(state!.stateCode, 250000)).toEqual(calculatorsService.courtFee({ stateCode: state!.stateCode, matterValueInr: 250000 }));
  });

  it('bad input gets the API’s wording', () => {
    expect(() => localCalc.calculate({ filingTypeId: 'ni138-dishonor', triggerDate: '02-11-2026' })).toThrow('triggerDate must be ISO YYYY-MM-DD');
    expect(() => localCalc.computeDeadline({ matterType: 'x', computedFrom: 'yesterday' })).toThrow('computedFrom must be ISO YYYY-MM-DD');
    expect(() => localCalc.courtFee('MH', -1)).toThrow();
  });
});

describe('court-mode-calculators: offline pages', () => {
  it('calculator and limitation pages open with no signal', () => {
    expect(worksOffline('/app/calculators')).toBe(true);
    expect(worksOffline('/app/limitation')).toBe(true);
    expect(worksOffline('/app/cases')).toBe(false);
  });

  it('the plan’s feature list is remembered per user for offline starts (never another user’s)', () => {
    localStorage.setItem('difai-me-features', JSON.stringify({ userId: 'u1', data: { features: ['matter.view', 'limitation.use'], role: null, plan: 'solo' } }));
    expect(rememberedFeatures('u1')?.features).toContain('limitation.use');
    expect(rememberedFeatures('u2')).toBeUndefined();
    expect(rememberedFeatures(undefined)).toBeUndefined();
  });
});

describe('court-mode-calculators: no offline popup for work done on the device', () => {
  it('a calculator run offline does not open "You’re offline"; a real save does', async () => {
    vi.stubGlobal('window', { addEventListener: () => undefined });
    vi.stubGlobal('document', { addEventListener: () => undefined, visibilityState: 'visible' });
    vi.stubGlobal('navigator', { onLine: true });
    const { initConnectivity, useNet } = await import('../connectivity');
    const { queryClient } = await import('../queryClient');
    initConnectivity();
    useNet.getState().report({ type: 'probe-fail' });
    useNet.getState().closeDialog();
    queryClient.getMutationCache().build(queryClient, { mutationFn: async () => 1, meta: { offline: true } });
    expect(useNet.getState().dialogOpen).toBe(false);
    queryClient.getMutationCache().build(queryClient, { mutationFn: async () => 1 });
    expect(useNet.getState().dialogOpen).toBe(true);
  });
});
