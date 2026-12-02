// court-mode-prepare: the right cases and files go on the phone, in the right
// order, within the limits, and a second run fetches only what is missing.
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DayHearing, DocumentRecord } from '@lexdraft/types';

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false, isPluginAvailable: () => false } }));
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });

import { openWebStore } from '../court/store-web';
import { prepare, type PrepareApi, type SavedCase } from '../court/prepare';
import { planFiles, prioritise, selectCases, PER_CASE_BYTES } from '../court/select';
import { isDue, AUTO_EVERY_MS } from '../court/auto-prepare';

const TODAY = '2026-12-02';
const TOMORROW = '2026-12-03';
const hearing = (caseId: string, date: string, who: 'mine' | 'other' | 'unassigned'): DayHearing => ({
  id: `h-${caseId}-${date}`, caseId, case: `Case ${caseId}`, date, time: '10:30', court: 'City Civil Court', purpose: 'Hearing', judge: null,
  mine: who === 'mine', unassigned: who === 'unassigned',
});
const doc = (id: string, name: string, extra: Partial<DocumentRecord> = {}): DocumentRecord => ({
  id, name, type: 'PDF', updated: '1d ago', case: 'Case A', kind: 'document', hasFile: true, fileMime: 'application/pdf', fileSize: 1000, ...extra,
});

describe('court-mode-prepare: which cases', () => {
  it('mine + unassigned today/tomorrow, limitation within 7 days, kept cases — exactly 5', () => {
    const sel = selectCases(
      {
        hearingsToday: [hearing('A', TODAY, 'mine'), hearing('B', TODAY, 'other'), hearing('C', TODAY, 'unassigned')],
        hearingsWeek: [hearing('D', TOMORROW, 'mine'), hearing('E', '2026-12-05', 'mine')],
      },
      [{ caseId: 'L', deadline: '2026-12-07', daysRemaining: 5 }, { caseId: 'X', deadline: '2026-12-20', daysRemaining: 18 }, { caseId: 'P', deadline: '2026-11-30', daysRemaining: -2 }],
      ['K'],
      TODAY,
    );
    expect([...sel.keys()].sort()).toEqual(['A', 'C', 'D', 'K', 'L']);
    expect(sel.get('D')!.hearingDates).toEqual([TOMORROW]);
    expect(sel.get('L')!.limitationDeadline).toBe('2026-12-07');
    expect(sel.get('K')!.kept).toBe(true);
  });
});

describe('court-mode-prepare: which files first', () => {
  it('always-keep first, then pleadings, then other documents, review copies last; drafts and file-less rows skipped', () => {
    const list = [
      doc('1', 'Photo of receipt'), doc('2', 'Review copy', { reviewId: 'r1' }), doc('3', 'Plaint'),
      doc('4', 'Exhibit bundle'), doc('5', 'Draft notice', { kind: 'draft' }), doc('6', 'Note', { hasFile: false }),
    ];
    expect(prioritise(list, new Set(['4'])).map((d) => d.id)).toEqual(['4', '3', '1', '2']);
  });

  it('respects the 50 MB case and day limits; big files wait for Wi-Fi; saved ones are skipped', () => {
    const mb = 1024 * 1024;
    const plan = planFiles(
      [doc('a', 'Plaint', { fileSize: 20 * mb }), doc('b', 'Bundle', { fileSize: 60 * mb }), doc('c', 'Order', { fileSize: 12 * mb }), doc('d', 'Saved', { fileSize: 1 * mb })],
      { caseLeft: PER_CASE_BYTES, dayLeft: 300 * mb, onWifi: false },
      new Set(['d']),
    );
    expect(plan.map((p) => p.action)).toEqual(['wifi-only', 'too-big', 'wifi-only', 'skip-saved']);
    const onWifi = planFiles([doc('a', 'Plaint', { fileSize: 20 * mb }), doc('b', 'Bundle', { fileSize: 40 * mb })], { caseLeft: PER_CASE_BYTES, dayLeft: 300 * mb, onWifi: true }, new Set());
    expect(onWifi.map((p) => p.action)).toEqual(['download', 'too-big']);
  });
});

describe('court-mode-prepare: a full saving run', () => {
  let calls: string[];
  let api: PrepareApi;
  const order = { order_id: '7', order_date1f: '2026-11-20', order_details: 'Adjourned', filename: 'o7.pdf', caseno: '1', cCode: 1, appFlag: '', state_cd: 10, dist_cd: 2, court_code: 3, bilingual_flag: '0' };
  const older = { ...order, order_id: '6', order_date1f: '2026-10-01', filename: 'o6.pdf' };

  beforeEach(async () => {
    calls = [];
    const pdf = (s: string) => new Blob([`%PDF ${s}`], { type: 'application/pdf' });
    api = {
      get: vi.fn(async (p: string) => {
        calls.push(`GET ${p}`);
        if (p === '/dashboard/today') return { hearingsToday: [hearing('A', TODAY, 'mine')], hearingsWeek: [] };
        if (p === '/limitations') return { items: [] };
        if (p === '/documents') return { items: [doc('p1', 'Plaint'), doc('w1', 'Counter', { fileMime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', fileName: 'counter.docx' }), doc('z', 'Other case doc', { case: 'Case Z' })] };
        if (p === '/drafts') return { items: [{ id: 'd1', title: 'Adjournment memo', docType: 'memo', editedHtml: '<p>memo</p>', bodyText: 'memo', matter: 'Case A', updatedAt: TODAY }] };
        if (p === '/tasks') return { pending: [{ id: 't1', title: 'File counter', case: 'Case A', caseId: 'A' }], progress: [], review: [], done: [] };
        if (p === '/cases/A') return { id: 'A', cnr: 'TNCH010012342026', title: 'Case A', ecourtsCourtTier: 'DC' };
        if (p === '/case-notes') return { items: [{ id: 'n1', body: 'Judge asked for vakalat' }] };
        if (p.startsWith('/ecourts/lookup/cnr/')) return { history: { interimOrder: [older, order] } };
        if (p === '/documents/p1/download-url') return { downloadUrl: 'https://store/p1' };
        return null;
      }) as PrepareApi['get'],
      getBlob: vi.fn(async (p: string) => { calls.push(`BLOB ${p}`); return pdf(p); }),
      postBlob: vi.fn(async (p: string, body: unknown) => { calls.push(`POST ${p} ${(body as { filename: string }).filename}`); return pdf('order'); }),
      fetchBytes: vi.fn(async (u: string) => { calls.push(`FETCH ${u}`); return pdf(u); }),
    };
  });

  it('saves the case, its latest order only, its documents (Word as viewable PDF), drafts, notes, tasks', async () => {
    const store = await openWebStore();
    await store.clearAll();
    const status = await prepare({ store, api, userId: 'u1', today: TODAY });
    expect(status.cases).toEqual({ A: 'saved' });
    expect(calls).toContain('POST /ecourts/orders/pdf o7.pdf');
    expect(calls).not.toContain('POST /ecourts/orders/pdf o6.pdf'); // latest only (eCourts load)
    expect(calls).toContain('FETCH https://store/p1');
    expect(calls).toContain('BLOB /documents/w1/preview');
    expect(calls.some((c) => c.includes('/documents/z'))).toBe(false); // other case's file
    const saved = (await store.get<SavedCase>('case:A'))!.value;
    expect(saved.orders.map((o) => [o.order_id, !!o.blobId])).toEqual([['6', false], ['7', true]]);
    expect(saved.files.map((f) => [f.id, f.state])).toEqual([['p1', 'saved'], ['w1', 'saved']]);
    expect(saved.drafts[0]!.title).toBe('Adjournment memo');
    expect(saved.notes[0]!.body).toBe('Judge asked for vakalat');
    expect(saved.tasks.map((t) => t.id)).toEqual(['t1']);
    expect((await store.get('case-meta:A'))!.value).toMatchObject({ hearingDates: [TODAY] });
    const blob = await store.getBlob('doc:w1');
    expect(blob!.meta.mime).toBe('application/pdf');
  });

  it('a second run the same day fetches no file again', async () => {
    const store = await openWebStore();
    await store.clearAll();
    await prepare({ store, api, userId: 'u1', today: TODAY });
    calls = [];
    await prepare({ store, api, userId: 'u1', today: TODAY });
    expect(calls.filter((c) => c.startsWith('POST') || c.startsWith('BLOB') || c.startsWith('FETCH'))).toEqual([]);
  });

  it('eCourts down: the case is still saved, marked partial', async () => {
    const store = await openWebStore();
    await store.clearAll();
    const get = api.get;
    api.get = (async (p: string, params?: Record<string, unknown>) => {
      if (p.startsWith('/ecourts/')) throw new Error('eCourts unavailable');
      return get(p, params);
    }) as PrepareApi['get'];
    const status = await prepare({ store, api, userId: 'u1', today: TODAY });
    expect(status.cases.A).toBe('partial');
    expect((await store.get<SavedCase>('case:A'))!.value.case.title).toBe('Case A');
  });

  it('signal drops mid-run: stops cleanly without saving more', async () => {
    const store = await openWebStore();
    await store.clearAll();
    const status = await prepare({ store, api, userId: 'u1', today: TODAY, stillOnline: () => false });
    expect(status.cases).toEqual({});
    expect(calls.some((c) => c.startsWith('POST') || c.startsWith('FETCH'))).toBe(false);
  });

  it('a case deleted on the server is removed from the phone', async () => {
    const store = await openWebStore();
    await store.clearAll();
    await prepare({ store, api, userId: 'u1', today: TODAY });
    const get = api.get;
    api.get = (async (p: string, params?: Record<string, unknown>) => {
      if (p === '/cases/A') throw Object.assign(new Error('Not found'), { response: { status: 404 } });
      return get(p, params);
    }) as PrepareApi['get'];
    await prepare({ store, api, userId: 'u1', today: TODAY });
    expect(await store.get('case:A')).toBeNull();
  });
});

describe('court-mode-prepare: when it runs by itself', () => {
  it('runs if never run, on a new day, or 2 h after the last run', () => {
    const now = Date.parse('2026-12-02T10:00:00Z');
    expect(isDue(null, now, TODAY)).toBe(true);
    expect(isDue({ at: '2026-12-01T20:00:00Z', day: '2026-12-01', cases: {} }, now, TODAY)).toBe(true);
    expect(isDue({ at: new Date(now - AUTO_EVERY_MS + 1000).toISOString(), day: TODAY, cases: {} }, now, TODAY)).toBe(false);
    expect(isDue({ at: new Date(now - AUTO_EVERY_MS).toISOString(), day: TODAY, cases: {} }, now, TODAY)).toBe(true);
  });
});

describe('court-mode-prepare: status line offline (device test 2026-12-02)', () => {
  it('offline, the last saved time is still read, so the board says "Ready for court", not "Nothing saved yet"', async () => {
    const { useAuthStore } = await import('@/store/auth');
    const { useNet } = await import('../connectivity');
    const { getStore } = await import('../court/store');
    const { runPrepare, usePrep } = await import('../court/auto-prepare');
    useAuthStore.setState({ token: 't', user: { id: 'u1' } as never });
    const store = (await getStore())!;
    const saved = { at: '2026-12-02T03:10:00Z', day: TODAY, cases: { A: 'saved' as const } };
    await store.put({ key: 'prep:status', kind: 'setting', caseId: null, value: saved });
    useNet.setState({ status: 'offline' });
    expect(await runPrepare()).toEqual(saved);
    expect(usePrep.getState().last).toEqual(saved);
  });
});
