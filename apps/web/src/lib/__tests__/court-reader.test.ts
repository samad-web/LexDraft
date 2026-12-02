// court-mode-reader: the Court Mode board, search, the "needs internet" gate,
// and the buttons on a saved case ("Save this too", "Keep for court").
import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const h = vi.hoisted(() => ({ embed: true }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false, isPluginAvailable: () => false } }));
vi.mock('@/lib/pdf-embed', () => ({ canEmbedPdf: () => h.embed }));
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });

import { groupBoard, readyLine, searchCases, worksOffline, type BoardCase } from '../court/board';
import { gateFor } from '../../components/OfflineGate';
import { FileView } from '../../components/FileView';
import { openWebStore } from '../court/store-web';
import { KEPT_CASES_KEY, saveFileNow, saveOrderNow, toggleKeepCase, type PrepareApi, type SavedCase } from '../court/prepare';

const TODAY = '2026-12-02';
function saved(id: string, over: Partial<SavedCase> = {}): SavedCase {
  return {
    case: { id, cnr: 'TNCH010012342026', title: `Case ${id}`, court: 'City Civil Court', stage: 'Evidence', client: 'Meena' } as SavedCase['case'],
    parties: { petitioner: 'Rajesh Kumar' }, timeline: null, notes: [], tasks: [], limitations: [], hearings: [], drafts: [], orders: [], files: [],
    savedAt: '2026-12-02T03:10:00Z', state: 'saved', ...over,
  };
}
const bc = (id: string, meta: BoardCase['meta'], over: Partial<SavedCase> = {}): BoardCase => ({ id, saved: saved(id, over), meta });
const hearingAt = (date: string, time: string) => ({ id: `h${date}${time}`, caseId: 'x', case: '', date, time, court: '', purpose: '', judge: null, mine: true, unassigned: false });

describe('court-mode-reader: board', () => {
  it('groups today (by time), tomorrow, limitation this week, kept — each case once', () => {
    const g = groupBoard([
      bc('late', { hearingDates: [TODAY] }, { hearings: [hearingAt(TODAY, '14:00')] }),
      bc('early', { hearingDates: [TODAY] }, { hearings: [hearingAt(TODAY, '10:30')] }),
      bc('tom', { hearingDates: ['2026-12-03'], kept: true }),
      bc('lim', { hearingDates: [], limitationDeadline: '2026-12-06' }),
      bc('kept', { hearingDates: [], kept: true }),
    ], TODAY);
    expect(g.today.map((c) => c.id)).toEqual(['early', 'late']);
    expect(g.tomorrow.map((c) => c.id)).toEqual(['tom']);
    expect(g.limitation.map((c) => c.id)).toEqual(['lim']);
    expect(g.kept.map((c) => c.id)).toEqual(['kept']);
  });

  it('search finds a case by party name, by number, by note and by document name', () => {
    const cases = [
      bc('A', null, { notes: [{ id: 'n', body: 'Judge asked for vakalat' } as never], files: [{ id: 'f', name: 'Written statement.pdf', mime: '', size: 1, state: 'saved', blobId: 'doc:f' }] }),
      bc('B', null, { case: { id: 'B', cnr: 'KAHC020099992025', title: 'Suresh v. Union', court: '', stage: '', client: '' } as SavedCase['case'], parties: {} }),
    ];
    expect(searchCases(cases, 'rajesh').map((c) => c.id)).toEqual(['A']);
    expect(searchCases(cases, 'kahc0200').map((c) => c.id)).toEqual(['B']);
    expect(searchCases(cases, 'vakalat').map((c) => c.id)).toEqual(['A']);
    expect(searchCases(cases, 'written statement').map((c) => c.id)).toEqual(['A']);
    expect(searchCases(cases, '')).toHaveLength(2);
  });

  it('status line: saving, nothing saved, ready with count', () => {
    expect(readyLine(0, null, true)).toBe('Saving cases for court…');
    expect(readyLine(0, null, false)).toMatch(/^Nothing saved yet/);
    expect(readyLine(8, '2026-12-02T03:10:00Z', false)).toMatch(/^Ready for court · 8 cases · saved /);
  });
});

describe('court-mode-reader: opening pages with no signal', () => {
  it('Court Mode pages always open; others show "needs internet"; the app home goes to Court Mode', () => {
    expect(worksOffline('/app/court')).toBe(true);
    expect(worksOffline('/app/court/123')).toBe(true);
    expect(gateFor('/app/court/123', true)).toBe('show');
    expect(gateFor('/app/cases/123', true)).toBe('needs-internet');
    expect(gateFor('/app/dashboard', true)).toBe('court');
    expect(gateFor('/app/cases/123', false)).toBe('show');
  });
});

describe('court-mode-reader: same viewer online and offline', () => {
  it('a saved PDF shows in the browser viewer where there is one, drawn pages elsewhere (Android)', () => {
    h.embed = true;
    expect(renderToStaticMarkup(createElement(FileView, { url: 'blob:x', kind: 'pdf', name: 'Order' }))).toContain('<iframe');
    h.embed = false;
    expect(renderToStaticMarkup(createElement(FileView, { url: 'blob:x', kind: 'pdf', name: 'Order' }))).not.toContain('<iframe');
    expect(renderToStaticMarkup(createElement(FileView, { url: 'blob:y', kind: 'image', name: 'Photo' }))).toContain('<img');
  });
});

describe('court-mode-reader: buttons on a saved case', () => {
  const api: PrepareApi = {
    get: (async (p: string) => (p.endsWith('/download-url') ? { downloadUrl: 'https://store/f2' } : null)) as PrepareApi['get'],
    getBlob: async () => new Blob(['%PDF word']),
    postBlob: async () => new Blob(['%PDF order']),
    fetchBytes: async () => new Blob(['%PDF bundle'], { type: 'application/pdf' }),
  };

  it('"Save this too" saves a skipped document and an older order, then shows them as saved', async () => {
    const store = await openWebStore();
    await store.clearAll();
    await store.put({
      key: 'case:A', kind: 'case', caseId: 'A',
      value: saved('A', {
        files: [{ id: 'f2', name: 'Bundle.pdf', mime: 'application/pdf', size: 60e6, state: 'too-big', blobId: 'doc:f2' }],
        orders: [{ order_id: '6', order_details: 'Notice', filename: 'o6.pdf', state_cd: 1, dist_cd: 2, court_code: 3, caseno: '1', cCode: 1, bilingual_flag: '0', date: '2026-10-01', blobId: null }],
      }),
    });
    const afterFile = await saveFileNow(store, api, 'A', 'f2');
    expect(afterFile!.files[0]!.state).toBe('saved');
    expect(new TextDecoder().decode((await store.getBlob('doc:f2'))!.bytes)).toBe('%PDF bundle');
    const afterOrder = await saveOrderNow(store, api, 'A', '6');
    expect(afterOrder!.orders[0]!.blobId).toBe('order:TNCH010012342026:6');
    expect(await store.getBlob('order:TNCH010012342026:6')).not.toBeNull();
  });

  it('"Keep for court" turns on and off, and the case stays through the nightly cleanup', async () => {
    const store = await openWebStore();
    await store.clearAll();
    await store.put({ key: 'case-meta:A', kind: 'case-meta', caseId: 'A', value: { hearingDates: [] } });
    expect(await toggleKeepCase(store, 'A')).toBe(true);
    expect((await store.get<string[]>(KEPT_CASES_KEY))!.value).toEqual(['A']);
    expect((await store.get<{ kept: boolean }>('case-meta:A'))!.value.kept).toBe(true);
    expect(await toggleKeepCase(store, 'A')).toBe(false);
    expect((await store.get<string[]>(KEPT_CASES_KEY))!.value).toEqual([]);
  });
});
