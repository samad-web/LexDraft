// my-notes (2026-12-29): notes from the Notes page through the court outbox,
// the saved copy, and the list helpers.
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AxiosInstance } from 'axios';

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false, isPluginAvailable: () => false } }));
vi.mock('@/lib/connectivity', () => ({ isOffline: () => false }));
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });

import { getStore, keepOnlyUnsent, cleanup, type CourtStore } from '../court/store';
import { discard, enqueue, flush, listOutbox, myNoteBody, retry, useOutbox } from '../court/outbox';
import {
  MY_NOTES, addSavedMyNote, filterNotes, noteBrief, noteHeading, saveMyNotes, savedMyNotes, waitingAsNotes,
} from '../my-notes';
import { worksOffline } from '../court/board';
import { useAuthStore } from '../../store/auth';
import type { CaseNote, User } from '@lexdraft/types';

const signIn = (id: string) => useAuthStore.getState().setSession({ id, email: `${id}@example.com`, name: id } as unknown as User, `tok-${id}`);
type Call = { path: string; body: unknown; key?: string };
function client(behaviour: (c: Call) => unknown) {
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
const note = (over: Partial<CaseNote>): CaseNote => ({
  id: 'n1', caseId: null, authorId: 'u1', authorName: 'u1', visibility: 'private', source: 'typed', body: 'text',
  createdAt: '2026-12-29T10:00:00.000Z', updatedAt: '2026-12-29T10:00:00.000Z', ...over,
});

let store: CourtStore;
beforeEach(async () => {
  store = (await getStore())!;
  await store.clearAll();
  useOutbox.setState({ pending: 0, failed: 0, lastSent: 0 });
  signIn('u1');
});

describe('my-notes: sent through the outbox', () => {
  it('a note not on a case is sent without a case (and without a visibility)', async () => {
    await enqueue(store, { kind: 'my-note', caseId: MY_NOTES, title: ' Court 3 ', body: 'Ask for the deed', visibility: 'shared' });
    const { calls, c } = client(() => note({ id: 'srv-1', title: 'Court 3', body: 'Ask for the deed' }));
    expect(await flush(store, c)).toBe(1);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.path).toBe('/api/case-notes');
    expect(calls[0]!.body).toEqual({ title: 'Court 3', body: 'Ask for the deed' });
    expect(calls[0]!.key).toMatch(/-m$/);
    // It is put into the saved copy at once.
    expect((await savedMyNotes(store)).notes.map((n) => n.id)).toEqual(['srv-1']);
    expect(await listOutbox(store)).toEqual([]);
  });

  it('a note for a case carries the case and the visibility', async () => {
    expect(myNoteBody('case-1', undefined, 'b', 'private')).toEqual({ caseId: 'case-1', body: 'b', visibility: 'private' });
    expect(myNoteBody(MY_NOTES, '', 'b', 'private')).toEqual({ body: 'b' });
  });

  it('handwritten pages are read once, then saved as a note; the pictures leave the device', async () => {
    await store.putBlob({ id: 'pg-1', caseIds: [], mime: 'image/jpeg' }, new Uint8Array([1, 2, 3]));
    await enqueue(store, { kind: 'my-note-pages', caseId: MY_NOTES, pages: [{ blobId: 'pg-1', mime: 'image/jpeg' }] });
    const { calls, c } = client((call) => (call.path === '/api/handwriting/read' ? { text: 'Read words' } : note({ id: 'srv-2', body: 'Read words' })));
    expect(await flush(store, c)).toBe(1);
    expect(calls.map((x) => x.path)).toEqual(['/api/handwriting/read', '/api/case-notes']);
    expect(calls[0]!.body).toEqual({ pages: [{ mime: 'image/jpeg', dataBase64: 'AQID' }] });
    expect(calls[1]!.body).toEqual({ body: 'Read words' });
    expect(await store.getBlob('pg-1')).toBeNull();
  });

  it('read, but the note could not be saved: the read text is kept, so a retry never reads (or charges) twice', async () => {
    await store.putBlob({ id: 'pg-2', caseIds: [], mime: 'image/png' }, new Uint8Array([9]));
    await enqueue(store, { kind: 'my-note-pages', caseId: MY_NOTES, pages: [{ blobId: 'pg-2', mime: 'image/png' }] });
    const first = client((call) => (call.path === '/api/handwriting/read' ? { text: 'Kept text' } : httpError(400, 'Refused')));
    expect(await flush(store, first.c)).toBe(0);
    const [failed] = await listOutbox(store);
    expect(failed!.state).toBe('failed');
    expect(failed!.op.kind === 'my-note-pages' && failed!.op.text).toBe('Kept text');
    await retry(store, failed!);
    const second = client(() => note({ id: 'srv-3' }));
    expect(await flush(store, second.c)).toBe(1);
    expect(second.calls.map((x) => x.path)).toEqual(['/api/case-notes']);
    expect(second.calls[0]!.body).toEqual({ body: 'Kept text' });
  });

  it('nothing readable on the pages: kept as "not sent" with the reason, pictures still on the device', async () => {
    await store.putBlob({ id: 'pg-3', caseIds: [], mime: 'image/png' }, new Uint8Array([9]));
    await enqueue(store, { kind: 'my-note-pages', caseId: MY_NOTES, pages: [{ blobId: 'pg-3', mime: 'image/png' }] });
    const { c } = client(() => ({ text: '  ' }));
    expect(await flush(store, c)).toBe(0);
    const [item] = await listOutbox(store);
    expect(item!.state).toBe('failed');
    expect(item!.error).toMatch(/No writing/);
    expect(await store.getBlob('pg-3')).not.toBeNull();
    // Removing it removes the pictures too.
    await discard(store, item!);
    expect(await store.getBlob('pg-3')).toBeNull();
  });

  it('no credits left (402): kept as "not sent", nobody is signed out', async () => {
    await store.putBlob({ id: 'pg-4', caseIds: [], mime: 'image/png' }, new Uint8Array([9]));
    await enqueue(store, { kind: 'my-note-pages', caseId: MY_NOTES, pages: [{ blobId: 'pg-4', mime: 'image/png' }] });
    const { c } = client(() => httpError(402, 'Not enough credits'));
    expect(await flush(store, c)).toBe(0);
    const [item] = await listOutbox(store);
    expect(item!.state).toBe('failed');
    expect(useAuthStore.getState().user?.id).toBe('u1');
  });

  it('never sent with someone else\'s sign-in', async () => {
    await enqueue(store, { kind: 'my-note', caseId: MY_NOTES, body: 'u1 private thought' });
    signIn('u2');
    const { calls, c } = client(() => note({}));
    expect(await flush(store, c)).toBe(0);
    expect(calls).toEqual([]);
  });

  it('a sign-in that ran out keeps waiting handwritten pages (and the note) on the device', async () => {
    await store.putBlob({ id: 'pg-5', caseIds: [], mime: 'image/png' }, new Uint8Array([9]));
    await store.putBlob({ id: 'saved-doc', caseIds: ['A'], mime: 'application/pdf' }, new Uint8Array([1]));
    await enqueue(store, { kind: 'my-note-pages', caseId: MY_NOTES, pages: [{ blobId: 'pg-5', mime: 'image/png' }] });
    await saveMyNotes(store, [note({ id: 'old' })]);
    await keepOnlyUnsent(store);
    expect(await store.getBlob('pg-5')).not.toBeNull();
    expect(await store.getBlob('saved-doc')).toBeNull();
    expect(await listOutbox(store)).toHaveLength(1);
    expect((await savedMyNotes(store)).notes).toEqual([]); // the saved copy goes, like saved cases
  });

  it('the nightly cleanup keeps the saved notes and waiting pages', async () => {
    await store.putBlob({ id: 'pg-6', caseIds: [], mime: 'image/png' }, new Uint8Array([9]));
    await saveMyNotes(store, [note({ id: 'keep' })]);
    await cleanup(store, '2026-12-30');
    expect(await store.getBlob('pg-6')).not.toBeNull();
    expect((await savedMyNotes(store)).notes.map((n) => n.id)).toEqual(['keep']);
  });
});

describe('my-notes: saved copy and list helpers', () => {
  it('a sent note goes to the top of the saved copy, once', async () => {
    await saveMyNotes(store, [note({ id: 'a' }), note({ id: 'b' })], 1000);
    await addSavedMyNote(store, note({ id: 'b', body: 'newer' }));
    const saved = await savedMyNotes(store);
    expect(saved.notes.map((n) => n.id)).toEqual(['b', 'a']);
    expect(saved.notes[0]!.body).toBe('newer');
    expect(saved.savedAt).toBe(1000);
  });

  it('filters like the server: not on a case / on a case / search over title, text, case and file', () => {
    const list = [
      note({ id: 'loose', title: 'Witness list' }),
      note({ id: 'oncase', caseId: 'c1', caseTitle: 'Kumar v Bank', body: 'hearing' }),
      note({ id: 'file', caseId: 'c1', body: '', file: { name: 'Sale deed.pdf', mime: 'application/pdf', size: 1, storageKey: 'k', extractionStatus: 'failed' } }),
    ];
    expect(filterNotes(list, 'loose', '').map((n) => n.id)).toEqual(['loose']);
    expect(filterNotes(list, 'on-case', '').map((n) => n.id)).toEqual(['oncase', 'file']);
    expect(filterNotes(list, 'all', 'kumar').map((n) => n.id)).toEqual(['oncase']);
    expect(filterNotes(list, 'all', 'WITNESS').map((n) => n.id)).toEqual(['loose']);
    expect(filterNotes(list, 'all', 'deed').map((n) => n.id)).toEqual(['file']);
  });

  it('waiting notes show in the list, newest first, with their state', async () => {
    const a = await enqueue(store, { kind: 'my-note', caseId: MY_NOTES, body: 'first' });
    const b = await enqueue(store, { kind: 'my-note-pages', caseId: 'c1', pages: [{ blobId: 'x', mime: 'image/png' }, { blobId: 'y', mime: 'image/png' }] });
    await enqueue(store, { kind: 'note', caseId: 'c1', body: 'court mode note (not a My note)' });
    const items = await listOutbox(store);
    const shown = waitingAsNotes(items, { c1: 'Kumar v Bank' }, { id: 'u1', name: 'Me' });
    expect(shown.map((n) => n.outboxId)).toEqual([b.id, a.id]);
    expect(shown[0]!.caseTitle).toBe('Kumar v Bank');
    expect(shown[0]!.body).toMatch(/2 pages/);
    expect(shown[1]!.caseId).toBeNull();
    expect(shown[1]!.visibility).toBe('private');
  });

  it('a note used for a draft: title then text; a heading falls back to the first line', () => {
    expect(noteBrief([{ title: 'Facts', body: 'He paid 2 lakh.' }, { body: 'Cheque bounced.' }])).toBe('Facts\nHe paid 2 lakh.\n\nCheque bounced.');
    expect(noteHeading({ body: 'First line\nsecond' })).toBe('First line');
    expect(noteHeading({ body: '' })).toBe('Untitled note');
  });

  it('a saved copy or a waiting note of someone else on this device is never shown', async () => {
    await saveMyNotes(store, [note({ id: 'theirs' })], 1000, 'u2');
    expect((await savedMyNotes(store, 'u1')).notes).toEqual([]);
    expect((await savedMyNotes(store, 'u2')).notes.map((n) => n.id)).toEqual(['theirs']);
    // A note sent for u1 starts u1's own copy instead of joining u2's.
    await addSavedMyNote(store, note({ id: 'mine' }), 'u1');
    expect((await savedMyNotes(store, 'u1')).notes.map((n) => n.id)).toEqual(['mine']);
    signIn('u2');
    await enqueue(store, { kind: 'my-note', caseId: MY_NOTES, body: 'u2 wrote this' });
    signIn('u1');
    const mine = await enqueue(store, { kind: 'my-note', caseId: MY_NOTES, body: 'u1 wrote this' });
    expect(waitingAsNotes(await listOutbox(store), {}, { id: 'u1', name: 'Me' }).map((n) => n.outboxId)).toEqual([mine.id]);
  });

  it('a waiting note shows its case name even when the case is not saved on the device', async () => {
    await enqueue(store, { kind: 'my-note', caseId: 'c9', caseTitle: 'Raman v State', body: 'x' });
    const [shown] = waitingAsNotes(await listOutbox(store), {}, { id: 'u1', name: 'Me' });
    expect(shown!.caseTitle).toBe('Raman v State');
    // Once sent, the saved copy keeps the name too (the server's answer has none).
    const { c } = client(() => note({ id: 'srv-9', caseId: 'c9', visibility: 'shared', body: 'x' }));
    await flush(store, c);
    expect((await savedMyNotes(store, 'u1')).notes[0]).toMatchObject({ id: 'srv-9', caseTitle: 'Raman v State' });
  });

  it('a note removed while it was being sent does not come back as "not sent"', async () => {
    await store.putBlob({ id: 'pg-r', caseIds: [], mime: 'image/png' }, new Uint8Array([1]));
    const item = await enqueue(store, { kind: 'my-note-pages', caseId: MY_NOTES, pages: [{ blobId: 'pg-r', mime: 'image/png' }] });
    const { c } = client((call) => {
      if (call.path === '/api/handwriting/read') {
        // The advocate presses Remove while the pages are being read.
        return discard(store, item).then(() => ({ text: 'read text' }));
      }
      return note({ id: 'never' });
    });
    // (The fake client resolves the promise above before answering.)
    const c2 = { post: async (path: string, body: unknown, cfg?: unknown) => { const r = await (c.post as unknown as (p: string, b: unknown, x: unknown) => Promise<{ data: unknown }>)(path, body, cfg); return { data: await r.data }; } } as unknown as AxiosInstance;
    expect(await flush(store, c2)).toBe(0);
    expect(await listOutbox(store)).toEqual([]);
  });

  it('the Notes page opens with no signal', () => {
    expect(worksOffline('/app/notes')).toBe(true);
    expect(worksOffline('/app/notesx')).toBe(false);
  });
});
