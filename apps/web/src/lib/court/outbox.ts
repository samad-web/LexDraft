// court-mode-outbox: what the advocate writes in court is kept on the phone and
// sent once the signal is back — each item exactly once (Idempotency-Key, server
// migration 0127), oldest first. All items are additions (a note, a hearing for
// the next date, a reminder, a photo, a task moved to Done), so nothing anyone
// else wrote is ever overwritten.
import { create } from 'zustand';
import type { AxiosInstance } from 'axios';
import { isOffline } from '@/lib/connectivity';
import { useAuthStore } from '@/store/auth';
import { localDay, OWNER_KEY, type CourtStore, type StoredRecord } from './store';
import type { SavedCase } from './prepare';
import type { CaseNote, CaseNoteVisibility, SavedDraft } from '@lexdraft/types';
import { MY_NOTES, addSavedMyNote } from '@/lib/my-notes';

export type OutboxOp =
  | { kind: 'note'; caseId: string; body: string }
  /** `heardOn`: the phone's date when it was written (the day in court);
   *  `hearingId`: that day's hearing, when the saved case has it. Items queued
   *  before these existed fall back to the day they were created. */
  | { kind: 'next-date'; caseId: string; caseTitle: string; date: string; time: string; court: string; purpose: string; note?: string; heardOn?: string; hearingId?: string }
  | { kind: 'reminder'; caseId: string; title: string; remindAt: string; note?: string }
  | { kind: 'task-done'; caseId: string; taskId: string; title: string }
  | { kind: 'file'; caseId: string; caseTitle: string; name: string; mime: string; size: number; blobId: string }
  /** my-notes: a note from the Notes page. `caseId` is the case, or MY_NOTES
   *  for a note not on a case yet. */
  | { kind: 'my-note'; caseId: string; caseTitle?: string; title?: string; body: string; visibility?: CaseNoteVisibility }
  /** my-notes: handwritten pages kept offline; when the signal is back they
   *  are read (½ credit a page, as online) and saved as a note. `text` is
   *  kept once read, so a retry never reads (or charges) twice. */
  | { kind: 'my-note-pages'; caseId: string; caseTitle?: string; title?: string; visibility?: CaseNoteVisibility; pages: Array<{ blobId: string; mime: string }>; text?: string }
  /** court-mode-draft-edit: `base` = the version the edit started from; null = keep mine over theirs. */
  | { kind: 'draft-edit'; caseId: string; draftId: string; title: string; base: string | null; draft: DraftFields; editedHtml: string; bodyText: string };

export type DraftFields = Pick<SavedDraft, 'docType' | 'language' | 'tone' | 'fields'> & { draftDate?: string | null; matter?: string };
export interface TheirVersion { editedHtml: string; bodyText: string; updatedAt: string }

export interface OutboxItem {
  id: string;
  op: OutboxOp;
  createdAt: number;
  state: 'waiting' | 'failed' | 'clash';
  error?: string;
  /** Someone else's newer version of the same draft (state 'clash'). */
  theirs?: TheirVersion;
  /** Who wrote it: only sent with that person's own sign-in (review 2026-12-29). */
  ownerId?: string;
}

/** The signed-in person and token, read at send time (tests pass their own). */
export type SessionNow = () => { userId?: string; token?: string | null };
const sessionNow: SessionNow = () => { const s = useAuthStore.getState(); return { userId: s.user?.id, token: s.token }; };

interface OutboxState { pending: number; failed: number; lastSent: number }
export const useOutbox = create<OutboxState>(() => ({ pending: 0, failed: 0, lastSent: 0 }));

const keyOf = (id: string) => `outbox:${id}`;
export const hearingStatus = (date: string, today: string): 'today' | 'upcoming' | 'past' =>
  date === today ? 'today' : date > today ? 'upcoming' : 'past';
const newId = () => (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, '');

export async function listOutbox(store: CourtStore, caseId?: string): Promise<OutboxItem[]> {
  const rows = await store.list<OutboxItem>('outbox', caseId);
  return rows.map((r) => r.value).sort((a, b) => a.createdAt - b.createdAt);
}

async function refreshCounts(store: CourtStore): Promise<void> {
  const items = await listOutbox(store);
  useOutbox.setState({ pending: items.filter((i) => i.state === 'waiting').length, failed: items.filter((i) => i.state !== 'waiting').length });
}

/** Two writes in the same millisecond must still go out in the order written
 *  (items are sorted by createdAt), so each one is at least 1 ms after the last. */
let lastCreatedAt = 0;
export function nextCreatedAt(now = Date.now()): number {
  lastCreatedAt = Math.max(now, lastCreatedAt + 1);
  return lastCreatedAt;
}

/** Keep a write on the phone; it is sent now if there is signal, else later. */
export async function enqueue(store: CourtStore, op: OutboxOp): Promise<OutboxItem> {
  const ownerId = sessionNow().userId;
  const item: OutboxItem = { id: newId(), op, createdAt: nextCreatedAt(), state: 'waiting', ...(ownerId ? { ownerId } : {}) };
  await store.put({ key: keyOf(item.id), kind: 'outbox', caseId: op.caseId, value: item });
  await refreshCounts(store);
  return item;
}

/** Remove a failed item the advocate decided not to send. Its photo goes too. */
export async function discard(store: CourtStore, item: OutboxItem): Promise<void> {
  if (item.op.kind === 'file') await store.removeBlobs([item.op.blobId]);
  if (item.op.kind === 'my-note-pages') await store.removeBlobs(item.op.pages.map((p) => p.blobId));
  await store.remove([keyOf(item.id)]);
  await refreshCounts(store);
}

/** Retryable = keep it waiting (no signal, server busy, still running). */
function retryable(err: unknown): boolean {
  const res = (err as { response?: { status?: number; data?: { code?: string } } })?.response;
  const status = res?.status;
  // 401: the session ran out. The item waits for the next sign-in (court-mode-store).
  // 403 terms_required / onboarding_required: the Terms (e.g. a new version) or
  // setup must be done first; the item waits until then, it is not refused.
  if (status === 403 && (res?.data?.code === 'terms_required' || res?.data?.code === 'onboarding_required')) return true;
  return !status || status >= 500 || status === 401 || status === 408 || status === 409 || status === 429;
}
function reason(err: unknown): string {
  const e = err as { response?: { data?: { error?: string } }; message?: string };
  return e.response?.data?.error || e.message || 'Could not be sent';
}

/** Send one item. Several requests of one item each get their own key. */
/** `guard` throws (kept waiting) if the sign-in changed: checked before every
 *  request, also inside an item with several steps (a photo upload). */
async function send(item: OutboxItem, client: AxiosInstance, store: CourtStore, guard: () => void = () => undefined): Promise<unknown> {
  const post = <T>(suffix: string, path: string, body: unknown) => {
    guard();
    return client.post<T>(`/api${path}`, body, { headers: { 'Idempotency-Key': `${item.id}-${suffix}` } }).then((r) => r.data);
  };
  const op = item.op;
  switch (op.kind) {
    case 'note':
      await post('n', '/case-notes', { caseId: op.caseId, body: op.body });
      return;
    case 'my-note':
      return post<CaseNote>('m', '/case-notes', myNoteBody(op.caseId, op.title, op.body, op.visibility));
    case 'my-note-pages': {
      let text = op.text;
      if (!text) {
        const pages: Array<{ mime: string; dataBase64: string }> = [];
        for (const p of op.pages) {
          const b = await store.getBlob(p.blobId);
          if (!b) throw Object.assign(new Error('The handwritten pages are no longer on this device'), { response: { status: 410 } });
          pages.push({ mime: p.mime, dataBase64: bytesToBase64(b.bytes) });
        }
        const read = await post<{ text?: string }>('h', '/handwriting/read', { pages });
        text = read.text?.trim() ?? '';
        if (!text) throw Object.assign(new Error('No writing could be read on these pages'), { response: { status: 422 } });
        // Kept before the note is written: a retry uses this text, never a second read.
        // (Not if the advocate removed the item meanwhile: it must not come back.)
        if (!(await store.get<OutboxItem>(keyOf(item.id)))) throw Object.assign(new Error('Removed from this device'), { response: { status: 410 } });
        await store.put({ key: keyOf(item.id), kind: 'outbox', caseId: op.caseId, value: { ...item, op: { ...op, text } } });
      }
      const note = await post<CaseNote>('m', '/case-notes', myNoteBody(op.caseId, op.title, text, op.visibility));
      await store.removeBlobs(op.pages.map((p) => p.blobId));
      return note;
    }
    case 'next-date':
      // Recorded as an adjournment of that day's hearing, as "Adjourned to"
      // does (code review item 2): the hearing is marked adjourned, the next
      // one added, the case's next date moved and the diary written. The
      // server accepts a next date that has passed by the time it is sent.
      await post('a', '/hearings/next-date', {
        caseId: op.caseId, to: op.date, heardOn: op.heardOn ?? localDay(new Date(item.createdAt)),
        ...(op.hearingId ? { hearingId: op.hearingId } : {}),
        time: op.time, court: op.court, purpose: op.purpose,
        ...(op.note ? { note: op.note } : {}),
      });
      if (op.note) await post('n', '/case-notes', { caseId: op.caseId, body: op.note });
      return;
    case 'reminder':
      await post('r', '/reminders', { caseId: op.caseId, title: op.title, remindAt: op.remindAt, ...(op.note ? { note: op.note } : {}) });
      return;
    case 'task-done':
      await post('t', `/tasks/${op.taskId}/move`, { to: 'done' });
      return;
    case 'draft-edit': {
      const { draftDate, matter, ...rest } = op.draft;
      const body = {
        ...rest, title: op.title, editedHtml: op.editedHtml, bodyText: op.bodyText,
        ...(draftDate ? { draftDate } : {}), ...(matter ? { matter } : {}),
        ...(op.base ? { baseUpdatedAt: op.base } : {}),
      };
      guard();
      return (await client.put<SavedDraft>(`/api/drafts/${op.draftId}`, body)).data;
    }
    case 'file': {
      const blob = await store.getBlob(op.blobId);
      if (!blob) throw Object.assign(new Error('The photo is no longer on the phone'), { response: { status: 410 } });
      const doc = await post<{ id: string }>('d', '/documents', { name: op.name, type: op.mime.startsWith('audio/') ? 'Voice note' : 'Photo', updated: '', case: op.caseTitle, caseId: op.caseId });
      // No key here: upload links expire in 15 min, so a retry needs a fresh one
      // (asking for a link creates nothing on the server).
      guard();
      const up = (await client.post<{ uploadUrl: string; storageKey: string; requiredContentType?: string }>('/api/documents/upload-url', { fileName: op.name, fileMime: op.mime, fileSize: op.size })).data;
      guard();
      const put = await fetch(up.uploadUrl, { method: 'PUT', headers: { 'Content-Type': up.requiredContentType || op.mime }, body: new Blob([blob.bytes as BlobPart], { type: op.mime }) });
      if (!put.ok) throw Object.assign(new Error(`upload ${put.status}`), { response: { status: put.status } });
      await post('f', `/documents/${doc.id}/finalize`, { storageKey: up.storageKey, fileName: op.name, fileMime: op.mime, fileSize: op.size });
      await store.removeBlobs([op.blobId]);
      return;
    }
  }
}

/** The POST /case-notes body for a Notes-page note (no caseId = not on a case). */
export function myNoteBody(caseId: string, title: string | undefined, body: string, visibility?: CaseNoteVisibility) {
  const onCase = caseId !== MY_NOTES;
  return {
    ...(onCase ? { caseId } : {}),
    ...(title?.trim() ? { title: title.trim().slice(0, 200) } : {}),
    body: body.slice(0, 50_000),
    ...(onCase && visibility ? { visibility } : {}),
  };
}

function bytesToBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Show a sent item on the saved case at once (the next saving run refreshes it). */
async function reflect(store: CourtStore, op: OutboxOp, result?: unknown, ownerId?: string): Promise<void> {
  const rec = await store.get<SavedCase>(`case:${op.caseId}`);
  if (op.kind === 'my-note' || op.kind === 'my-note-pages') {
    const note = result as CaseNote | undefined;
    // The server's answer carries no case name; the saved case or the hint does.
    const caseTitle = note?.caseTitle ?? rec?.value.case.title ?? op.caseTitle;
    if (note?.id) await addSavedMyNote(store, { ...note, ...(note.caseId && caseTitle ? { caseTitle } : {}) }, ownerId);
  }
  if (!rec) return;
  const v = rec.value;
  if (op.kind === 'draft-edit') {
    const saved = result as SavedDraft | undefined;
    // The new version becomes the base for the next offline edit (no false clash).
    v.drafts = v.drafts.map((d) => (d.id === op.draftId ? { ...d, editedHtml: op.editedHtml, bodyText: op.bodyText, updatedAt: saved?.updatedAt ?? d.updatedAt } : d));
  }
  if (op.kind === 'task-done') v.tasks = v.tasks.filter((t) => t.id !== op.taskId);
  if (op.kind === 'my-note' || op.kind === 'my-note-pages') {
    const note = result as CaseNote | undefined;
    if (note?.id) v.notes = [note, ...v.notes.filter((n) => n.id !== note.id)];
  }
  if (op.kind === 'note' || (op.kind === 'next-date' && op.note)) {
    const body = op.kind === 'note' ? op.body : op.note!;
    v.notes = [{ id: `sent-${Date.now()}`, caseId: op.caseId, authorId: '', authorName: 'You', visibility: 'shared', source: 'typed', body, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() } as SavedCase['notes'][number], ...v.notes];
  }
  await store.put({ key: rec.key, kind: 'case', caseId: op.caseId, value: v } as StoredRecord<SavedCase>);
}

let flushing: Promise<number> | null = null;

/** Send everything waiting, oldest first. Stops at the first item that can't go
 *  yet (no signal); an item the server refuses is kept as "failed" with the
 *  reason, never silently dropped. Returns how many were sent. */
export function flush(store: CourtStore, client: AxiosInstance, online: () => boolean = () => !isOffline(), session: SessionNow = sessionNow): Promise<number> {
  if (flushing) return flushing;
  flushing = (async () => {
    let sent = 0;
    const started = session();
    try {
      for (const item of await listOutbox(store)) {
        if (item.state !== 'waiting') continue;
        if (!online()) break;
        // Signed out or someone else signed in meanwhile: stop. Never send one
        // person's note with another person's sign-in. (A renewed token for the
        // same person is fine.)
        const now = session();
        if (now.userId !== started.userId || !now.userId) break;
        // Items from before owners were recorded belong to the phone's owner.
        const owner = item.ownerId ?? (await store.get<string>(OWNER_KEY))?.value;
        if (owner && owner !== now.userId) continue;
        try {
          const result = await send(item, client, store, () => {
            const n = session();
            if (n.userId !== started.userId || !n.userId) throw new Error('The sign-in changed while sending'); // no response: stays waiting
          });
          await reflect(store, item.op, result, owner ?? now.userId).catch(() => undefined);
          await store.remove([keyOf(item.id)]);
          sent += 1;
        } catch (err) {
          const res = (err as { response?: { status?: number; data?: { error?: string; current?: TheirVersion } } }).response;
          if (res?.status === 409 && res.data?.error === 'draft_changed' && res.data.current) {
            // Changed by someone else since this edit began: keep both, the advocate picks.
            await store.put({ key: keyOf(item.id), kind: 'outbox', caseId: item.op.caseId, value: { ...item, state: 'clash', theirs: res.data.current } });
            continue;
          }
          if (retryable(err)) break;
          // The stored copy can be newer than `item` (handwriting already read).
          // Removed meanwhile: leave it removed.
          const latest = (await store.get<OutboxItem>(keyOf(item.id)))?.value;
          if (latest) await store.put({ key: keyOf(item.id), kind: 'outbox', caseId: item.op.caseId, value: { ...latest, state: 'failed', error: reason(err) } });
        }
      }
    } finally {
      await refreshCounts(store);
      if (sent) useOutbox.setState({ lastSent: sent });
      flushing = null;
    }
    return sent;
  })();
  return flushing;
}

/** Try a failed item again (e.g. after fixing nothing: the server may have recovered). */
export async function retry(store: CourtStore, item: OutboxItem): Promise<void> {
  await store.put({ key: keyOf(item.id), kind: 'outbox', caseId: item.op.caseId, value: { ...item, state: 'waiting', error: undefined } });
  await refreshCounts(store);
}

/** A draft changed by someone else: keep mine (send over theirs) or keep theirs
 *  (drop my edit and show their version on the phone). */
export async function resolveClash(store: CourtStore, item: OutboxItem, keep: 'mine' | 'theirs'): Promise<void> {
  if (item.op.kind !== 'draft-edit') return;
  if (keep === 'mine') {
    await store.put({ key: keyOf(item.id), kind: 'outbox', caseId: item.op.caseId, value: { ...item, state: 'waiting', theirs: undefined, op: { ...item.op, base: null } } });
  } else {
    const op = item.op;
    const theirs = item.theirs;
    const rec = await store.get<SavedCase>(`case:${op.caseId}`);
    if (rec && theirs) {
      rec.value.drafts = rec.value.drafts.map((d) => (d.id === op.draftId ? { ...d, ...theirs } : d));
      await store.put({ key: rec.key, kind: 'case', caseId: op.caseId, value: rec.value });
    }
    await store.remove([keyOf(item.id)]);
  }
  await refreshCounts(store);
}

/** A second offline edit of the same draft replaces the waiting one (same
 *  starting version), so it never looks like someone else's change. */
export async function enqueueDraftEdit(store: CourtStore, op: Extract<OutboxOp, { kind: 'draft-edit' }>): Promise<OutboxItem> {
  const waiting = (await listOutbox(store, op.caseId)).find((i) => i.state === 'waiting' && i.op.kind === 'draft-edit' && i.op.draftId === op.draftId);
  if (!waiting || waiting.op.kind !== 'draft-edit') return enqueue(store, op);
  const merged: OutboxItem = { ...waiting, op: { ...op, base: waiting.op.base } };
  await store.put({ key: keyOf(waiting.id), kind: 'outbox', caseId: op.caseId, value: merged });
  return merged;
}
