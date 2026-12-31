// my-notes (2026-12-29): the Notes page's data. Online it reads the server's
// list (and keeps a copy on the device); with no signal, or while a sign-in has
// run out, it shows the saved copy. New notes always go through the court
// outbox, so a note written with no signal (or when the signal drops mid-save)
// is kept and sent exactly once.
import { useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CaseNote, CaseNoteVisibility } from '@lexdraft/types';
import { api } from '@/lib/api';
import { useNet } from '@/lib/connectivity';
import { useAuthStore } from '@/store/auth';
import { getStore } from '@/lib/court/store';
import { discard, enqueue, listOutbox, retry, useOutbox, type OutboxItem } from '@/lib/court/outbox';
import { sendWaiting } from '@/lib/court/auto-prepare';
import {
  MY_NOTES, MY_NOTES_KEEP, filterNotes, saveMyNotes, savedMyNotes, waitingAsNotes, type MyNotesFilter,
} from '@/lib/my-notes';

export type ListedNote = CaseNote & { waiting?: true; outboxId?: string; failed?: string };

export type SaveResult = { status: 'sent' | 'waiting' } | { status: 'refused'; reason: string };

/** Send now if there is signal. A run already going may have started before
 *  the item was written, so a second run is tried once. 'refused': the server
 *  said no; the note is kept in the list as "Not sent" (the only copy, so the
 *  editor must close rather than offer Save again). */
async function sendNow(store: NonNullable<Awaited<ReturnType<typeof getStore>>>, itemId: string): Promise<SaveResult> {
  const state = async () => (await listOutbox(store)).find((i) => i.id === itemId);
  for (let i = 0; i < 2; i++) {
    await sendWaiting();
    const it = await state();
    if (!it) return { status: 'sent' };
    if (it.state !== 'waiting') return { status: 'refused', reason: it.error || 'could not be sent' };
  }
  return { status: 'waiting' };
}

/** The search sent to the server waits until typing pauses. */
function useSettled(value: string, ms = 300): string {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Online reads are refused while the sign-in has run out; the copy is used. */
export function useNotesOffline(): boolean {
  const offline = useNet((s) => s.status === 'offline');
  const signInAgain = useAuthStore((s) => s.signInAgain);
  return offline || signInAgain;
}

export function useMyNotes(filter: MyNotesFilter, q: string) {
  const savedOnly = useNotesOffline();
  const user = useAuthStore((s) => s.user);
  const outbox = useOutbox();
  const qc = useQueryClient();
  const sq = useSettled(q.trim());

  const live = useQuery({
    queryKey: ['my-notes', filter, sq],
    queryFn: () => api.get<{ items: CaseNote[] }>('/case-notes/mine', { filter, limit: MY_NOTES_KEEP, ...(sq ? { q: sq } : {}) }),
    select: (r) => r.items,
    enabled: !!user && !savedOnly,
    staleTime: 15_000,
    placeholderData: keepPreviousData, // no blank list between key strokes
  });
  // Server list not usable (no signal, sign-in ran out, or the read failed):
  // the saved copy is shown instead.
  const fromDevice = savedOnly || live.isError;
  const serverList = !fromDevice && live.data && !live.isPlaceholderData && sq === q.trim() ? live.data : null;

  // The device copy and what is still waiting to be sent. Read again whenever
  // the outbox changes (a note written, sent or failed).
  // The key stays the same and the query is read again on every outbox change,
  // so the list never goes empty for a moment (an open note would close).
  useEffect(() => {
    void qc.invalidateQueries({ queryKey: ['my-notes-local'] });
  }, [qc, outbox.pending, outbox.failed, outbox.lastSent]);
  const local = useQuery({
    queryKey: ['my-notes-local', user?.id],
    queryFn: async () => {
      const store = await getStore();
      if (!store) return { notes: [] as CaseNote[], savedAt: null as number | null, waiting: [] as OutboxItem[] };
      const [{ notes, savedAt }, items] = await Promise.all([savedMyNotes(store, user?.id), listOutbox(store)]);
      return { notes, savedAt, waiting: items };
    },
    enabled: !!user,
    networkMode: 'always', // the device copy: read with no signal too
  });

  // A full, unfiltered list from the server replaces the device copy.
  useEffect(() => {
    if (filter !== 'all' || sq || !live.data || live.isPlaceholderData || !user?.id) return;
    const items = live.data;
    const who = user.id;
    void getStore()
      .then((store) => (store && useAuthStore.getState().user?.id === who ? saveMyNotes(store, items, Date.now(), who) : undefined))
      .then(() => qc.invalidateQueries({ queryKey: ['my-notes-local'] }));
  }, [live.data, live.isPlaceholderData, filter, sq, qc, user?.id]);

  const notes: ListedNote[] = useMemo(() => {
    const titles: Record<string, string> = {};
    for (const n of [...(local.data?.notes ?? []), ...(live.data ?? [])]) if (n.caseId && n.caseTitle) titles[n.caseId] = n.caseTitle;
    const waiting = filterNotes(waitingAsNotes(local.data?.waiting ?? [], titles, { id: user?.id ?? '', name: user?.name ?? 'You' }), filter, q);
    // While a new search is on its way, the previous answer is narrowed on the device.
    const base = serverList ?? filterNotes(!fromDevice && live.data ? live.data : local.data?.notes ?? [], filter, q);
    return [...waiting, ...base];
  }, [live.data, local.data, serverList, fromDevice, filter, q, user?.id, user?.name]);

  return {
    notes,
    fromDevice: fromDevice || (!live.data && !!local.data),
    savedAt: local.data?.savedAt ?? null,
    loading: fromDevice ? local.isLoading : live.isLoading && !local.data?.notes.length,
    error: !savedOnly && live.isError,
    /** The list may still change by itself (a search on its way, the device
     *  copy being read): a missing note is not gone yet. */
    settling: local.isPending || (!fromDevice && (live.isPlaceholderData || live.isFetching || sq !== q.trim())),
  };
}

function useInvalidate() {
  const qc = useQueryClient();
  return (caseIds: Array<string | null | undefined> = []) => {
    void qc.invalidateQueries({ queryKey: ['my-notes'] });
    void qc.invalidateQueries({ queryKey: ['my-notes-local'] });
    for (const id of caseIds) if (id) void qc.invalidateQueries({ queryKey: ['case-notes', id] });
  };
}

export interface NewNote { title?: string; body: string; caseId: string | null; caseTitle?: string; visibility?: CaseNoteVisibility }

/** Save a typed note: kept on the device, sent now if there is signal. */
export function useCreateMyNote() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (n: NewNote): Promise<SaveResult> => {
      const store = await getStore();
      if (!store) {
        // No device storage (a private window): send directly.
        await api.post('/case-notes', { ...(n.caseId ? { caseId: n.caseId, ...(n.visibility ? { visibility: n.visibility } : {}) } : {}), ...(n.title?.trim() ? { title: n.title.trim() } : {}), body: n.body });
        return { status: 'sent' };
      }
      const item = await enqueue(store, { kind: 'my-note', caseId: n.caseId ?? MY_NOTES, ...(n.caseId && n.caseTitle ? { caseTitle: n.caseTitle } : {}), ...(n.title?.trim() ? { title: n.title.trim() } : {}), body: n.body, ...(n.visibility ? { visibility: n.visibility } : {}) });
      return sendNow(store, item.id);
    },
    onSettled: (_r, _e, n) => invalidate([n.caseId]),
  });
}

/** Handwritten pages kept on the device, read (½ credit a page) and saved as a
 *  note when the signal is back. Used when the pad can't read right now. */
export function useSaveNotePages() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (input: { pictures: Blob[]; title?: string; caseId: string | null; caseTitle?: string; visibility?: CaseNoteVisibility }): Promise<SaveResult> => {
      const store = await getStore();
      if (!store) throw new Error('This browser cannot keep the pages. Read them now with signal instead.');
      const stamp = Date.now();
      const pages = input.pictures.map((b, i) => ({ blobId: `pending-note-page:${stamp}-${i}`, mime: b.type || 'image/png' }));
      const put: string[] = [];
      let itemId = '';
      try {
        for (const [i, b] of input.pictures.entries()) {
          await store.putBlob({ id: pages[i]!.blobId, caseIds: [], mime: pages[i]!.mime }, new Uint8Array(await b.arrayBuffer()));
          put.push(pages[i]!.blobId);
        }
        const item = await enqueue(store, { kind: 'my-note-pages', caseId: input.caseId ?? MY_NOTES, ...(input.caseId && input.caseTitle ? { caseTitle: input.caseTitle } : {}), pages, ...(input.title?.trim() ? { title: input.title.trim() } : {}), ...(input.visibility ? { visibility: input.visibility } : {}) });
        itemId = item.id;
      } catch (err) {
        await store.removeBlobs(put).catch(() => undefined); // never left behind unqueued
        throw err;
      }
      return sendNow(store, itemId);
    },
    onSettled: (_r, _e, n) => invalidate([n.caseId]),
  });
}

/** Edit, add to a case, move or take off a case (needs signal). */
export function useUpdateMyNote() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: { title?: string; body?: string; caseId?: string | null; visibility?: CaseNoteVisibility }; fromCase?: string | null }) =>
      api.patch<CaseNote>(`/case-notes/${id}`, patch),
    onSuccess: (note, v) => invalidate([v.fromCase, note.caseId]),
  });
}

export function useDeleteMyNote() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id }: { id: string; caseId: string | null }) => api.delete<void>(`/case-notes/${id}`),
    onSuccess: (_r, v) => invalidate([v.caseId]),
  });
}

/** A note waiting on the device: send again, or drop it. */
export function useWaitingNote() {
  const invalidate = useInvalidate();
  const find = async (outboxId: string) => {
    const store = await getStore();
    if (!store) return null;
    const item = (await listOutbox(store)).find((i) => i.id === outboxId);
    return item ? { store, item } : null;
  };
  return {
    retry: async (outboxId: string) => {
      const f = await find(outboxId);
      if (f) { await retry(f.store, f.item); await sendWaiting(); }
      invalidate();
    },
    discard: async (outboxId: string) => {
      const f = await find(outboxId);
      if (f) await discard(f.store, f.item);
      invalidate();
    },
  };
}

/** Owner 2026-12-30: notes on no case left by members who have left the firm.
 *  Firm admins only (the server checks admin.users too); online only. */
export function useLeftBehindNotes(enabled: boolean) {
  const savedOnly = useNotesOffline();
  // A new token (two-step code entered) reads the list again.
  const tokenTail = useAuthStore((s) => s.token?.slice(-16) ?? '');
  return useQuery({
    queryKey: ['notes-left-behind', tokenTail],
    // locked: two-step login not done; the list stays empty (no dialog) and
    // the page offers to do it.
    queryFn: () => api.get<{ items: CaseNote[]; locked?: string }>('/case-notes/left-behind'),
    enabled: enabled && !savedOnly,
    // Each read with notes is written to the audit log: read on opening
    // the page (or a new token), not on every return to the tab.
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });
}

/** A firm admin adds a left-behind note to a case (it becomes shared there). */
export function useAssignLeftBehind() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, caseId }: { id: string; caseId: string }) => api.post<CaseNote>(`/case-notes/${id}/assign`, { caseId }),
    // Refused too (the author came back, or another admin added it): the
    // list is read again so the note does not linger.
    onSettled: (note) => {
      void qc.invalidateQueries({ queryKey: ['notes-left-behind'] });
      if (note?.caseId) void qc.invalidateQueries({ queryKey: ['case-notes', note.caseId] });
    },
  });
}
