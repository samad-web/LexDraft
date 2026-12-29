// court-mode-store: the same tests run against both places Court Mode keeps
// data: SQLite (Android app; real SQLite via node:sqlite here) and the
// browser's database (website / iPhone; fake-indexeddb here).
import 'fake-indexeddb/auto';
import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import { createNativeStore, type FileArea, type SqlDb } from '../court/store-native';
import { openWebStore } from '../court/store-web';
import type { CourtStore } from '../court/store-types';

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false, isPluginAvailable: () => false } }));
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });

import { addDays, cleanup, ensureOwner, keepOnlyUnsent, shouldKeepCase, usage } from '../court/store';

const require = createRequire(import.meta.url);
let nodeSqlite: { DatabaseSync: new (p: string) => { exec(s: string): void; prepare(s: string): { run(...v: unknown[]): unknown; all(...v: unknown[]): unknown[] } } } | null = null;
try { nodeSqlite = require('node:sqlite'); } catch { nodeSqlite = null; }

function sqliteBackend() {
  const raw = new nodeSqlite!.DatabaseSync(':memory:');
  const db: SqlDb = {
    execute: async (sql) => raw.exec(sql),
    run: async (sql, values = []) => { raw.prepare(sql).run(...values); },
    query: async <T>(sql: string, values: unknown[] = []) => raw.prepare(sql).all(...values) as T[],
  };
  const files = new Map<string, string>();
  const area: FileArea = {
    write: async (n, b) => { files.set(n, b); },
    read: async (n) => files.get(n) ?? null,
    remove: async (n) => { files.delete(n); },
    removeAll: async () => files.clear(),
  };
  return { db, files, raw };
}

const SECRET = 'Rajesh Kumar v. State of Tamil Nadu';
const PDF = new TextEncoder().encode(`%PDF-1.7 order dated 12.11.2026 ${SECRET}`);

const backends: Array<[string, () => Promise<{ store: CourtStore; rawText: () => Promise<string> }>]> = [
  ['indexeddb (website / iPhone)', async () => {
    const store = await openWebStore();
    await store.clearAll();
    const rawText = async () => {
      const db = await new Promise<IDBDatabase>((res) => { const r = indexedDB.open('difai-court'); r.onsuccess = () => res(r.result); });
      const all = await Promise.all(['records', 'blobs'].map((s) => new Promise<unknown[]>((res) => {
        const r = db.transaction(s).objectStore(s).getAll(); r.onsuccess = () => res(r.result);
      })));
      db.close();
      return all.flat().map((row) => Object.values(row as object).map((v) => v instanceof Uint8Array ? new TextDecoder().decode(v) : String(v)).join('|')).join('\n');
    };
    return { store, rawText };
  }],
];
if (nodeSqlite) {
  backends.push(['sqlite (Android app)', async () => {
    const { db, files } = sqliteBackend();
    const store = await createNativeStore(db, { write: async (n, b) => { files.set(n, b); }, read: async (n) => files.get(n) ?? null, remove: async (n) => { files.delete(n); }, removeAll: async () => files.clear() });
    const rawText = async () => [...files.values()].map((b) => atob(b)).join('\n');
    return { store, rawText };
  }]);
}

describe.each(backends)('court-mode-store: %s', (_name, make) => {
  it('saves and reads back case records and documents', async () => {
    const { store } = await make();
    await store.put({ key: 'case:1', kind: 'case', caseId: '1', value: { title: SECRET } });
    expect((await store.get<{ title: string }>('case:1'))?.value.title).toBe(SECRET);
    await store.putBlob({ id: 'doc:9', caseIds: ['1'], mime: 'application/pdf' }, PDF);
    const got = await store.getBlob('doc:9');
    expect(got?.bytes).toEqual(PDF);
    expect(got?.meta).toMatchObject({ id: 'doc:9', caseIds: ['1'], mime: 'application/pdf', size: PDF.length });
    expect(await usage(store)).toBe(PDF.length);
  });

  it('lists by kind and by case', async () => {
    const { store } = await make();
    await store.put({ key: 'case:1', kind: 'case', caseId: '1', value: 1 });
    await store.put({ key: 'note:a', kind: 'note', caseId: '1', value: 2 });
    await store.put({ key: 'note:b', kind: 'note', caseId: '2', value: 3 });
    expect((await store.list('note')).map((r) => r.key).sort()).toEqual(['note:a', 'note:b']);
    expect((await store.list(undefined, '1')).map((r) => r.key).sort()).toEqual(['case:1', 'note:a']);
  });

  it('documents are stored encrypted (no readable case text in storage)', async () => {
    const { store, rawText } = await make();
    await store.putBlob({ id: 'doc:9', caseIds: ['1'], mime: 'application/pdf' }, PDF);
    const raw = await rawText();
    expect(raw.length).toBeGreaterThan(0);
    expect(raw).not.toContain(SECRET);
  });

  it('session ran out: keeps unsent writes, their photos and settings; removes saved cases and files', async () => {
    const { store } = await make();
    await store.put({ key: 'setting:owner', kind: 'setting', caseId: null, value: 'u1' });
    await store.put({ key: 'case:1', kind: 'case', caseId: '1', value: { title: SECRET } });
    await store.put({ key: 'outbox:n', kind: 'outbox', caseId: '1', value: { op: { kind: 'note', body: 'heard in part' } } });
    await store.put({ key: 'outbox:p', kind: 'outbox', caseId: '1', value: { op: { kind: 'file', blobId: 'photo:1' } } });
    await store.put({ key: 'ai:1', kind: 'ai-request', caseId: '1', value: { text: 'draft a memo' } });
    await store.putBlob({ id: 'photo:1', caseIds: ['1'], mime: 'image/png' }, PDF);
    await store.putBlob({ id: 'doc:9', caseIds: ['1'], mime: 'application/pdf' }, PDF);

    await keepOnlyUnsent(store);
    expect((await store.list()).map((r) => r.key).sort()).toEqual(['ai:1', 'outbox:n', 'outbox:p', 'setting:owner']);
    expect((await store.listBlobs()).map((b) => b.id)).toEqual(['photo:1']);
    await ensureOwner(store, 'u1'); // the same person signs in again: nothing lost
    expect((await store.list('outbox')).length).toBe(2);
    await ensureOwner(store, 'u2'); // someone else: starts empty
    expect(await store.list('outbox')).toEqual([]);
  });

  it('nightly cleanup keeps today, tomorrow, kept and limitation-week cases and unsent writes', async () => {
    const { store } = await make();
    const today = '2026-12-02';
    const meta = (caseId: string, value: object) => store.put({ key: `case-meta:${caseId}`, kind: 'case-meta', caseId, value: { hearingDates: [], ...value } });
    await meta('today', { hearingDates: [today] });
    await meta('tomorrow', { hearingDates: [addDays(today, 1)] });
    await meta('kept', { kept: true });
    await meta('limit', { limitationDeadline: addDays(today, 5) });
    await meta('done', { hearingDates: ['2026-12-01'] });
    await store.put({ key: 'case:done', kind: 'case', caseId: 'done', value: {} });
    await store.put({ key: 'outbox:1', kind: 'outbox', caseId: 'done', value: { op: 'note' } });
    await store.putBlob({ id: 'doc:shared', caseIds: ['done', 'today'], mime: 'application/pdf' }, PDF);
    await store.putBlob({ id: 'doc:only-done', caseIds: ['done'], mime: 'application/pdf' }, PDF);

    expect(await cleanup(store, today)).toEqual(['done']);
    const keys = (await store.list()).map((r) => r.key);
    expect(keys).not.toContain('case:done');
    expect(keys).toContain('outbox:1'); // never lose an unsent change
    expect(keys).toEqual(expect.arrayContaining(['case-meta:today', 'case-meta:tomorrow', 'case-meta:kept', 'case-meta:limit']));
    const blobIds = (await store.listBlobs()).map((b) => b.id);
    expect(blobIds).toEqual(['doc:shared']);
  });

  it('a different user signing in sees nothing of the previous one', async () => {
    const { store } = await make();
    await ensureOwner(store, 'user-a');
    await store.put({ key: 'case:1', kind: 'case', caseId: '1', value: SECRET });
    await ensureOwner(store, 'user-a');
    expect(await store.get('case:1')).not.toBeNull();
    await ensureOwner(store, 'user-b');
    expect(await store.get('case:1')).toBeNull();
  });

  it('sign-out clears everything', async () => {
    const { store } = await make();
    await store.put({ key: 'case:1', kind: 'case', caseId: '1', value: SECRET });
    await store.putBlob({ id: 'doc:9', caseIds: ['1'], mime: 'application/pdf' }, PDF);
    await store.clearAll();
    expect(await store.list()).toEqual([]);
    expect(await store.listBlobs()).toEqual([]);
    // still usable afterwards
    await store.put({ key: 'case:2', kind: 'case', caseId: '2', value: 1 });
    expect(await store.get('case:2')).not.toBeNull();
  });
});

describe('court-mode-store: sign-out wiring', () => {
  it('signing out deletes everything saved', async () => {
    vi.stubGlobal('document', { addEventListener: () => undefined, visibilityState: 'visible' });
    const { useAuthStore } = await import('@/store/auth');
    const { getStore, initCourtStore } = await import('../court/store');
    useAuthStore.setState({ token: 't', user: { id: 'u1' } as never });
    initCourtStore();
    const store = (await getStore())!;
    await store.put({ key: 'case:1', kind: 'case', caseId: '1', value: SECRET });
    useAuthStore.getState().clear();
    await vi.waitFor(async () => expect(await store.get('case:1')).toBeNull());
  });

  it('a session that ran out (401) keeps unsent work and removes saved cases', async () => {
    const { useAuthStore } = await import('@/store/auth');
    const { getStore } = await import('../court/store');
    useAuthStore.setState({ token: 't2', user: { id: 'u1' } as never });
    const store = (await getStore())!;
    await store.put({ key: 'case:2', kind: 'case', caseId: '2', value: SECRET });
    await store.put({ key: 'outbox:x', kind: 'outbox', caseId: '2', value: { op: { kind: 'note', body: 'court note' } } });
    useAuthStore.getState().clear('expired');
    await vi.waitFor(async () => expect(await store.get('case:2')).toBeNull());
    expect(await store.get('outbox:x')).not.toBeNull();
  });
});

describe('court-mode-store: nightly cleanup rule', () => {
  const today = '2026-12-31';
  it('keeps hearings today or tomorrow (across month/year end)', () => {
    expect(shouldKeepCase({ hearingDates: ['2027-01-01'] }, today)).toBe(true);
    expect(shouldKeepCase({ hearingDates: ['2027-01-02'] }, today)).toBe(false);
  });
  it('keeps limitation deadlines within 7 days, not past or later ones', () => {
    expect(shouldKeepCase({ hearingDates: [], limitationDeadline: '2027-01-07' }, today)).toBe(true);
    expect(shouldKeepCase({ hearingDates: [], limitationDeadline: '2027-01-08' }, today)).toBe(false);
    expect(shouldKeepCase({ hearingDates: [], limitationDeadline: '2026-12-30' }, today)).toBe(false);
  });
  it('keeps cases marked "Keep for court"', () => {
    expect(shouldKeepCase({ hearingDates: [], kept: true }, today)).toBe(true);
  });
});

describe.skipIf(!nodeSqlite)('court-mode-store: SQLite file tampering', () => {
  it('a changed document file is never shown', async () => {
    const { db, files } = sqliteBackend();
    const store = await createNativeStore(db, { write: async (n, b) => { files.set(n, b); }, read: async (n) => files.get(n) ?? null, remove: async (n) => { files.delete(n); }, removeAll: async () => files.clear() });
    await store.putBlob({ id: 'doc:9', caseIds: ['1'], mime: 'application/pdf' }, PDF);
    const [name] = [...files.keys()];
    const b = files.get(name!)!;
    files.set(name!, b.slice(0, -4) + (b.endsWith('AAAA') ? 'BBBB' : 'AAAA'));
    expect(await store.getBlob('doc:9')).toBeNull();
  });
});
