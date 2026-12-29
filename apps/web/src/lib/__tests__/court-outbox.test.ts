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
import { useAuthStore } from '../../store/auth';
import type { User } from '@lexdraft/types';

const signIn = (id: string, token: string) => useAuthStore.getState().setSession({ id, email: `${id}@example.com`, name: id } as unknown as User, token);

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
  signIn('u1', 'tok-u1');
});

describe('court-mode-outbox: only with the writer\'s own sign-in (review 2026-12-29)', () => {
  it('each item records who wrote it', async () => {
    const item = await enqueue(store, { kind: 'note', caseId: 'A', body: 'x' });
    expect(item.ownerId).toBe('u1');
  });

  it('another person signed in: the first person\'s notes are never sent with their sign-in', async () => {
    await enqueue(store, { kind: 'note', caseId: 'A', body: 'written by u1' });
    signIn('u2', 'tok-u2');
    const { calls, c } = client();
    expect(await flush(store, c)).toBe(0);
    expect(calls).toEqual([]);
  });

  it('signed out (or someone else signed in) while sending: stops at once', async () => {
    await enqueue(store, { kind: 'note', caseId: 'A', body: 'one' });
    await enqueue(store, { kind: 'note', caseId: 'A', body: 'two' });
    const { calls, c } = client(() => { useAuthStore.getState().clear(); return { id: 'x' }; });
    expect(await flush(store, c)).toBe(1);
    expect(calls).toHaveLength(1);
    expect((await listOutbox(store)).map((i) => (i.op as { body: string }).body)).toEqual(['two']);
  });

  it('the sign-in changes between the steps of one item: the next step is not sent with the new sign-in', async () => {
    await enqueue(store, { kind: 'next-date', caseId: 'A', date: '2027-01-15', note: 'Written arguments' } as never);
    const { calls, c } = client(() => { signIn('u2', 'tok-u2'); return { id: 'x' }; });
    expect(await flush(store, c)).toBe(0);
    expect(calls).toHaveLength(1); // the note step never went out under u2
    expect((await listOutbox(store))[0]?.state).toBe('waiting');
  });

  it('an item saved before owners were recorded goes only to the phone\'s owner', async () => {
    await store.put({ key: 'setting:owner', kind: 'setting', caseId: null, value: 'u1' });
    await store.put({ key: 'outbox:old', kind: 'outbox', caseId: 'A', value: { id: 'old', op: { kind: 'note', caseId: 'A', body: 'old' }, createdAt: 1, state: 'waiting' } });
    signIn('u2', 'tok-u2');
    const { calls, c } = client();
    expect(await flush(store, c)).toBe(0);
    expect(calls).toEqual([]);
  });

  it('the same person\'s token renewed while sending: everything still goes', async () => {
    await enqueue(store, { kind: 'note', caseId: 'A', body: 'one' });
    await enqueue(store, { kind: 'note', caseId: 'A', body: 'two' });
    const { calls, c } = client(() => { useAuthStore.getState().renewToken('tok-u1-renewed'); return { id: 'x' }; });
    expect(await flush(store, c)).toBe(2);
    expect(calls).toHaveLength(2);
  });

  it('nobody signed in: nothing is sent', async () => {
    await enqueue(store, { kind: 'note', caseId: 'A', body: 'x' });
    useAuthStore.getState().clear();
    const { calls, c } = client();
    expect(await flush(store, c)).toBe(0);
    expect(calls).toEqual([]);
  });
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

  it('Terms or setup still to do (403 terms_required / onboarding_required): every item keeps waiting, not "failed"', async () => {
    await enqueue(store, { kind: 'note', caseId: 'A', body: 'one' });
    await enqueue(store, { kind: 'note', caseId: 'A', body: 'two' });
    for (const code of ['terms_required', 'onboarding_required']) {
      const refused = Object.assign(new Error('Agree to the Terms first'), { response: { status: 403, data: { error: 'Agree to the Terms first', code } } });
      const c = client(() => refused);
      expect(await flush(store, c.c)).toBe(0);
      expect(c.calls).toHaveLength(1); // stops at the first: the rest are not tried
      expect((await listOutbox(store)).map((i) => i.state)).toEqual(['waiting', 'waiting']);
    }
    const after = client();
    expect(await flush(store, after.c)).toBe(2);
  });

  it('session ran out (401): the item keeps waiting for the next sign-in, not "failed"', async () => {
    await enqueue(store, { kind: 'note', caseId: 'A', body: 'written in court' });
    expect(await flush(store, client(() => httpError(401, 'Invalid or expired token')).c)).toBe(0);
    const [item] = await listOutbox(store);
    expect(item).toMatchObject({ state: 'waiting' });
    const after = client();
    expect(await flush(store, after.c)).toBe(1);
    expect(after.calls[0]!.path).toBe('/api/case-notes');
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

  it('next date = the day in court adjourned to that date (+ the note), as "Adjourned to" does (code review item 2)', async () => {
    await enqueue(store, { kind: 'next-date', caseId: 'A', caseTitle: 'Case A', date: '2099-01-15', time: '10:30', court: 'City Civil Court', purpose: 'Evidence', note: 'Adjourned at respondent’s request', heardOn: '2099-01-02', hearingId: 'h-today' });
    const { calls, c } = client();
    await flush(store, c);
    expect(calls.map((x) => x.path)).toEqual(['/api/hearings/next-date', '/api/case-notes']);
    expect(calls[0]!.body).toMatchObject({ caseId: 'A', to: '2099-01-15', heardOn: '2099-01-02', hearingId: 'h-today', time: '10:30', purpose: 'Evidence', note: 'Adjourned at respondent’s request' });
    expect(new Set(calls.map((x) => x.key)).size).toBe(2);
    expect(hearingStatus('2026-12-02', '2026-12-02')).toBe('today');
    expect(hearingStatus('2026-12-01', '2026-12-02')).toBe('past');
  });

  it('a next date queued before this change (no day in court) uses the day it was written', async () => {
    const item = await enqueue(store, { kind: 'next-date', caseId: 'A', caseTitle: 'Case A', date: '2099-01-15', time: '10:30', court: 'Court', purpose: 'Hearing' });
    const { calls, c } = client();
    await flush(store, c);
    const d = new Date(item.createdAt);
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    expect(calls[0]!.body).toMatchObject({ caseId: 'A', to: '2099-01-15', heardOn: day });
    expect(calls[0]!.body).not.toHaveProperty('hearingId');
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

describe('court-mode-draft-edit: small draft edits offline', () => {
  const draft = { docType: 'Legal Notice', language: 'EN' as const, tone: 'Professional', fields: {}, draftDate: null, matter: 'Case A' };
  const base = '2026-12-02T03:00:00.000Z';
  const op = (html: string) => ({ kind: 'draft-edit' as const, caseId: 'A', draftId: 'd1', title: 'Notice', base, draft, editedHtml: html, bodyText: html });
  function putClient(handler: (path: string, body: Record<string, unknown>) => unknown) {
    const puts: Array<{ path: string; body: Record<string, unknown> }> = [];
    return {
      puts,
      c: { put: vi.fn(async (path: string, body: Record<string, unknown>) => {
        puts.push({ path, body });
        const out = handler(path, body);
        if (out instanceof Error) throw out;
        return { data: out };
      }), post: vi.fn() } as unknown as import('axios').AxiosInstance,
    };
  }
  const saveCase = (drafts: unknown[]) => store.put({ key: 'case:A', kind: 'case', caseId: 'A', value: { case: { title: 'Case A' }, notes: [], tasks: [], drafts } as never });

  it('sends the edit with the version it started from; the saved draft then carries the new version', async () => {
    const { enqueueDraftEdit } = await import('../court/outbox');
    await saveCase([{ id: 'd1', title: 'Notice', editedHtml: '<p>old</p>', bodyText: 'old', updatedAt: base, ...draft }]);
    await enqueueDraftEdit(store, op('<p>new</p>'));
    const { puts, c } = putClient(() => ({ id: 'd1', updatedAt: '2026-12-02T06:00:00.000Z' }));
    await flush(store, c);
    expect(puts[0]).toMatchObject({ path: '/api/drafts/d1', body: { editedHtml: '<p>new</p>', baseUpdatedAt: base, docType: 'Legal Notice', matter: 'Case A' } });
    const saved = (await store.get<{ drafts: Array<{ updatedAt: string; editedHtml: string }> }>('case:A'))!.value.drafts[0]!;
    expect(saved).toMatchObject({ editedHtml: '<p>new</p>', updatedAt: '2026-12-02T06:00:00.000Z' });
  });

  it('a second offline edit of the same draft replaces the waiting one (no false clash)', async () => {
    const { enqueueDraftEdit } = await import('../court/outbox');
    await enqueueDraftEdit(store, op('<p>first</p>'));
    await enqueueDraftEdit(store, op('<p>second</p>'));
    const items = await listOutbox(store);
    expect(items).toHaveLength(1);
    expect(items[0]!.op).toMatchObject({ editedHtml: '<p>second</p>', base });
  });

  it('changed by someone else meanwhile: nothing overwritten, both kept; Keep mine sends over, Keep theirs drops mine', async () => {
    const { enqueueDraftEdit, resolveClash } = await import('../court/outbox');
    await saveCase([{ id: 'd1', title: 'Notice', editedHtml: '<p>old</p>', bodyText: 'old', updatedAt: base, ...draft }]);
    await enqueueDraftEdit(store, op('<p>mine</p>'));
    const theirs = { editedHtml: '<p>theirs</p>', bodyText: 'theirs', updatedAt: '2026-12-02T05:00:00.000Z' };
    const changed = Object.assign(new Error('draft_changed'), { response: { status: 409, data: { error: 'draft_changed', current: theirs } } });
    await flush(store, putClient(() => changed).c);
    const [clash] = await listOutbox(store);
    expect(clash).toMatchObject({ state: 'clash', theirs });

    await resolveClash(store, clash!, 'mine');
    const { puts, c } = putClient(() => ({ id: 'd1', updatedAt: '2026-12-02T07:00:00.000Z' }));
    await flush(store, c);
    expect(puts[0]!.body.baseUpdatedAt).toBeUndefined(); // sent over theirs, on purpose
    expect(await listOutbox(store)).toEqual([]);

    await enqueueDraftEdit(store, op('<p>mine again</p>'));
    await flush(store, putClient(() => changed).c);
    await resolveClash(store, (await listOutbox(store))[0]!, 'theirs');
    expect(await listOutbox(store)).toEqual([]);
    const saved = (await store.get<{ drafts: Array<{ editedHtml: string }> }>('case:A'))!.value.drafts[0]!;
    expect(saved.editedHtml).toBe('<p>theirs</p>');
  });
});
