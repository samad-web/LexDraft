// court-mode-outbox: what's written in court is kept on the phone and sent once
// the signal is back — in order, exactly once, never silently dropped.
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AxiosInstance } from 'axios';

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false, isPluginAvailable: () => false } }));
vi.mock('@/lib/connectivity', () => ({ isOffline: () => false }));
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });

import { getStore, cleanup, type CourtStore } from '../court/store';
import { discard, enqueue, flush, hearingStatus, listOutbox, retry, useOutbox } from '../court/outbox';
import { bannerText } from '../../components/OfflineBanner';

type Call = { path: string; body: unknown; key?: string };
function client(behaviour: (c: Call) => unknown = () => ({ id: 'srv-1', uploadUrl: 'https://store/put', storageKey: 'k1' })) {
  const calls: Call[] = [];
  const c = {
    post: vi.fn(async (path: string, body: unknown, cfg?: { headers?: Record<string, string> }) => {
      const call = { path, body, key: cfg?.headers?.['Idempotency-Key'] };
      calls.push(call);
      const out = behaviour(call);
      if (out instanceof Error) throw out;
      return { data: out };
    }),
  };
  return { calls, c: c as unknown as AxiosInstance };
}
const httpError = (status: number, error = 'Bad request') => Object.assign(new Error(error), { response: { status, data: { error } } });

let store: CourtStore;
beforeEach(async () => {
  store = (await getStore())!;
  await store.clearAll();
  useOutbox.setState({ pending: 0, failed: 0, lastSent: 0 });
});

describe('court-mode-outbox: kept on the phone, sent later', () => {
  it('a note written offline waits, then is sent once with its own key, oldest first', async () => {
    await enqueue(store, { kind: 'note', caseId: 'A', body: 'Judge asked for written submissions' });
    await enqueue(store, { kind: 'reminder', caseId: 'A', title: 'File written submissions', remindAt: '2026-12-05T04:30:00.000Z' });
    expect(useOutbox.getState().pending).toBe(2);
    const { calls, c } = client();
    expect(await flush(store, c)).toBe(2);
    expect(calls.map((x) => x.path)).toEqual(['/api/case-notes', '/api/reminders']);
    expect(calls.every((x) => x.key && /^[A-Za-z0-9_-]{8,80}$/.test(x.key))).toBe(true);
    expect(await listOutbox(store)).toEqual([]);
    expect(useOutbox.getState()).toMatchObject({ pending: 0, lastSent: 2 });
  });

  it('no signal mid-way: stops, keeps the rest, and the retry reuses the same keys (no duplicates)', async () => {
    await enqueue(store, { kind: 'note', caseId: 'A', body: 'one' });
    await enqueue(store, { kind: 'note', caseId: 'A', body: 'two' });
    let n = 0;
    const first = client(() => (++n === 2 ? new Error('Network Error') : { id: 'x' }));
    expect(await flush(store, first.c)).toBe(1);
    const left = await listOutbox(store);
    expect(left.map((i) => (i.op as { body: string }).body)).toEqual(['two']);
    const second = client();
    await flush(store, second.c);
    expect(second.calls[0]!.key).toBe(first.calls[1]!.key);
  });

  it('a refused item is kept as "failed" with the reason, never dropped; Try again / Delete work', async () => {
    await enqueue(store, { kind: 'note', caseId: 'A', body: 'x' });
    await flush(store, client(() => httpError(403, 'Your role cannot add notes')).c);
    const [failed] = await listOutbox(store);
    expect(failed).toMatchObject({ state: 'failed', error: 'Your role cannot add notes' });
    expect(useOutbox.getState().failed).toBe(1);
    await retry(store, failed!);
    expect((await listOutbox(store))[0]!.state).toBe('waiting');
    await discard(store, (await listOutbox(store))[0]!);
    expect(await listOutbox(store)).toEqual([]);
  });

  it('next date = a hearing for that date (+ the note); status follows the date when sent', async () => {
    await enqueue(store, { kind: 'next-date', caseId: 'A', caseTitle: 'Case A', date: '2099-01-15', time: '10:30', court: 'City Civil Court', purpose: 'Evidence', note: 'Adjourned at respondent’s request' });
    const { calls, c } = client();
    await flush(store, c);
    expect(calls.map((x) => x.path)).toEqual(['/api/hearings', '/api/case-notes']);
    expect(calls[0]!.body).toMatchObject({ caseId: 'A', date: '2099-01-15', status: 'upcoming' });
    expect(new Set(calls.map((x) => x.key)).size).toBe(2);
    expect(hearingStatus('2026-12-02', '2026-12-02')).toBe('today');
    expect(hearingStatus('2026-12-01', '2026-12-02')).toBe('past');
  });

  it('task done = move to Done', async () => {
    await enqueue(store, { kind: 'task-done', caseId: 'A', taskId: 't9', title: 'File counter' });
    const { calls, c } = client();
    await flush(store, c);
    expect(calls).toEqual([expect.objectContaining({ path: '/api/tasks/t9/move', body: { to: 'done' } })]);
  });

  it('a photo is uploaded (document, upload link, file, finalize) and then removed from the phone', async () => {
    await store.putBlob({ id: 'pending-file:A:1', caseIds: [], mime: 'image/jpeg' }, new Uint8Array([1, 2, 3]));
    await enqueue(store, { kind: 'file', caseId: 'A', caseTitle: 'Case A', name: 'order.jpg', mime: 'image/jpeg', size: 3, blobId: 'pending-file:A:1' });
    const put = vi.fn(async () => new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', put);
    const { calls, c } = client();
    await flush(store, c);
    expect(calls.map((x) => x.path)).toEqual(['/api/documents', '/api/documents/upload-url', '/api/documents/srv-1/finalize']);
    expect(calls[1]!.key).toBeUndefined(); // upload links expire: always a fresh one
    expect(put).toHaveBeenCalledWith('https://store/put', expect.objectContaining({ method: 'PUT' }));
    expect(await store.getBlob('pending-file:A:1')).toBeNull();
    vi.unstubAllGlobals();
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
  });

  it('the nightly cleanup never removes unsent writes or waiting photos', async () => {
    await store.putBlob({ id: 'pending-file:old:1', caseIds: [], mime: 'image/jpeg' }, new Uint8Array([9]));
    await enqueue(store, { kind: 'note', caseId: 'old', body: 'not sent yet' });
    await store.put({ key: 'case-meta:old', kind: 'case-meta', caseId: 'old', value: { hearingDates: ['2026-01-01'] } });
    await cleanup(store, '2026-12-02');
    expect((await listOutbox(store)).length).toBe(1);
    expect(await store.getBlob('pending-file:old:1')).not.toBeNull();
  });
});

describe('court-mode-outbox: the bar at the top', () => {
  it('offline shows how many changes are waiting; back online shows how many were sent', () => {
    expect(bannerText('offline', false, 2)).toContain('2 changes waiting to send');
    expect(bannerText('offline', false, 0)).not.toContain('waiting');
    expect(bannerText('online', true, 0, 3)).toBe('Back online · 3 changes sent ✓');
    expect(bannerText('online', true, 0, 0)).toBe('Back online');
  });
});

describe('court-mode-outbox: sign-out with unsent work', () => {
  it('warns before deleting unsent changes; no warning when nothing is waiting', async () => {
    const { unsentWarning } = await import('../../hooks/useAuth');
    expect(unsentWarning(0)).toBeNull();
    expect(unsentWarning(1)).toMatchObject({ title: 'Changes not sent yet', confirmLabel: 'Sign out anyway', danger: true });
    expect(unsentWarning(1)!.message).toContain('1 change written offline has not reached DifAi');
    expect(unsentWarning(3)!.message).toContain('3 changes written offline have not reached DifAi');
  });
});
