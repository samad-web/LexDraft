// my-notes (2026-12-29): the Notes page's data. Online it reads the server's
// list (and keeps a copy on the device); with no signal, or while a sign-in has
// run out, it shows the saved copy. New notes always go through the court
// outbox, so a note written with no signal (or when the signal drops mid-save)
// is kept and sent exactly once.
import { useEffect, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CaseNote, CaseNoteVisibility } from '@lexdraft/types';
import { api } from '@/lib/api';
import { useNet } from '@/lib/connectivity';
import { useAuthStore } from '@/store/auth';
import { getStore } from '@/lib/court/store';
import { discard, enqueue, listOutbox, retry, useOutbox, type OutboxItem } from '@/lib/court/outbox';
import { sendWaiting } from '@/lib/court/auto-prepare';
import {
  MY_NOTES, filterNotes, saveMyNotes, savedMyNotes, waitingAsNotes, type MyNotesFilter,
} from '@/lib/my-notes';

export type ListedNote = CaseNote & { waiting?: true; outboxId?: string; failed?: string };

/** Send now if there is signal; true when this item has left the device. A
 *  run already going may have started before the item was written, so a
 *  second run is tried once. */
async function sendNow(store: NonNullable<Awaited<ReturnType<typeof getStore>>>, itemId: string): Promise<boolean> {
  const gone = async () => !(await listOutbox(store)).some((i) => i.id === itemId);
  await sendWaiting();
  if (await gone()) return true;
  await sendWaiting();
  return gone();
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

  const live = useQuery({
    queryKey: ['my-notes', filter, q],
    queryFn: () => api.get<{ items: CaseNote[] }>('/case-notes/mine', { filter, ...(q.trim() ? { q: q.trim() } : {}) }),
    select: (r) => r.items,
    enabled: !!user && !savedOnly,
    staleTime: 15_000,
  });

  // The device copy and what is still waiting to be sent. Read again whenever
  // the outbox changes (a note written, sent or failed).
  const local = useQuery({
    queryKey: ['my-notes-local', user?.id, outbox.pending, outbox.failed, outbox.lastSent],
    queryFn: async () => {
      const store = await getStore();
      if (!store) return { notes: [] as CaseNote[], savedAt: null as number | null, waiting: [] as OutboxItem[] };
      const [{ notes, savedAt }, items] = await Promise.all([savedMyNotes(store), listOutbox(store)]);
      return { notes, savedAt, waiting: items };
    },
    enabled: !!user,
  });

  // A full, unfiltered list from the server replaces the device copy.
  useEffect(() => {
    if (filter !== 'all' || q.trim() || !live.data) return;
    const items = live.data;
    void getStore().then((store) => (store ? saveMyNotes(store, items) : undefined)).then(() => qc.invalidateQueries({ queryKey: ['my-notes-local'] }));
  }, [live.data, filter, q, qc]);

  const notes: ListedNote[] = useMemo(() => {
    const titles: Record<string, string> = {};
    for (const n of [...(local.data?.notes ?? []), ...(live.data ?? [])]) if (n.caseId && n.caseTitle) titles[n.caseId] = n.caseTitle;
    const waiting = filterNotes(waitingAsNotes(local.data?.waiting ?? [], titles, { id: user?.id ?? '', name: user?.name ?? 'You' }), filter, q);
    const base = !savedOnly && live.data ? live.data : filterNotes(local.data?.notes ?? [], filter, q);
    return [...waiting, ...base];
  }, [live.data, local.data, savedOnly, filter, q, user?.id, user?.name]);

  return {
    notes,
    fromDevice: savedOnly || (!live.data && !!local.data),
    savedAt: local.data?.savedAt ?? null,
    loading: savedOnly ? local.isLoading : live.isLoading && !local.data?.notes.length,
    error: !savedOnly && live.isError,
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

export interface NewNote { title?: string; body: string; caseId: string | null; visibility?: CaseNoteVisibility }

/** Save a typed note: kept on the device, sent now if there is signal. */
export function useCreateMyNote() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (n: NewNote): Promise<'sent' | 'waiting'> => {
      const store = await getStore();
      if (!store) {
        // No device storage (a private window): send directly.
        await api.post('/case-notes', { ...(n.caseId ? { caseId: n.caseId, ...(n.visibility ? { visibility: n.visibility } : {}) } : {}), ...(n.title?.trim() ? { title: n.title.trim() } : {}), body: n.body });
        return 'sent';
      }
      const item = await enqueue(store, { kind: 'my-note', caseId: n.caseId ?? MY_NOTES, ...(n.title?.trim() ? { title: n.title.trim() } : {}), body: n.body, ...(n.visibility ? { visibility: n.visibility } : {}) });
      return (await sendNow(store, item.id)) ? 'sent' : 'waiting';
    },
    onSettled: (_r, _e, n) => invalidate([n.caseId]),
  });
}

/** Handwritten pages kept on the device, read (½ credit a page) and saved as a
 *  note when the signal is back. Used when the pad can't read right now. */
export function useSaveNotePages() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (input: { pictures: Blob[]; title?: string; caseId: string | null; visibility?: CaseNoteVisibility }): Promise<'sent' | 'waiting'> => {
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
        const item = await enqueue(store, { kind: 'my-note-pages', caseId: input.caseId ?? MY_NOTES, pages, ...(input.title?.trim() ? { title: input.title.trim() } : {}), ...(input.visibility ? { visibility: input.visibility } : {}) });
        itemId = item.id;
      } catch (err) {
        await store.removeBlobs(put).catch(() => undefined); // never left behind unqueued
        throw err;
      }
      return (await sendNow(store, itemId)) ? 'sent' : 'waiting';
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
