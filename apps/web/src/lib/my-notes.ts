// my-notes (2026-12-29): the advocate's own notes, on a case or not on one yet.
// A copy is kept on the device (the same encrypted store as Court Mode) so the
// Notes page opens with no signal; notes written offline go through the court
// outbox (kinds 'my-note' and 'my-note-pages').
import type { CaseNote } from '@lexdraft/types';
import type { CourtStore } from './court/store-types';
import type { OutboxItem } from './court/outbox';

/** Outbox case id for a note that is not on a case yet. */
export const MY_NOTES = 'my-notes';
/** The saved copy of the list. Its record carries no case id. */
export const MY_NOTES_KEY = 'my-notes:list';
/** At most this many notes are kept on the device. */
export const MY_NOTES_KEEP = 300;

export type MyNotesFilter = 'all' | 'loose' | 'on-case';

/** `ownerId`: whose list it is. A copy saved for someone else is never shown
 *  (the store is cleared on a change of person, but that runs in the background). */
interface SavedList { notes: CaseNote[]; savedAt: number; ownerId?: string }

export async function savedMyNotes(store: CourtStore, ownerId?: string): Promise<{ notes: CaseNote[]; savedAt: number | null }> {
  const rec = await store.get<SavedList>(MY_NOTES_KEY);
  if (!rec || (ownerId && rec.value.ownerId && rec.value.ownerId !== ownerId)) return { notes: [], savedAt: null };
  return { notes: rec.value.notes ?? [], savedAt: rec.value.savedAt ?? null };
}

/** Replace the saved copy with the server's full list (newest first). */
export async function saveMyNotes(store: CourtStore, notes: CaseNote[], now = Date.now(), ownerId?: string): Promise<void> {
  await store.put<SavedList>({ key: MY_NOTES_KEY, kind: 'my-notes', caseId: null, value: { notes: notes.slice(0, MY_NOTES_KEEP), savedAt: now, ...(ownerId ? { ownerId } : {}) } });
}

/** One note was sent from the outbox: put it at the top of the saved copy. */
export async function addSavedMyNote(store: CourtStore, note: CaseNote, ownerId?: string): Promise<void> {
  const rec = await store.get<SavedList>(MY_NOTES_KEY);
  const mine = !rec || !ownerId || !rec.value.ownerId || rec.value.ownerId === ownerId;
  const notes = mine ? rec?.value.notes ?? [] : [];
  await saveMyNotes(store, [note, ...notes.filter((n) => n.id !== note.id)], (mine ? rec?.value.savedAt : undefined) ?? Date.now(), ownerId ?? rec?.value.ownerId);
}

/** The same filter and search the server applies, for the saved copy. */
export function filterNotes(notes: CaseNote[], filter: MyNotesFilter, q: string): CaseNote[] {
  const words = q.trim().toLowerCase();
  return notes.filter((n) => {
    if (filter === 'loose' && n.caseId) return false;
    if (filter === 'on-case' && !n.caseId) return false;
    if (!words) return true;
    return [n.title, n.body, n.caseTitle, n.file?.name].some((t) => t?.toLowerCase().includes(words));
  });
}

/** Notes written on this device that are still waiting to be sent, shown in
 *  the list as notes (id "waiting:<outbox id>"). */
export function waitingAsNotes(items: OutboxItem[], caseTitles: Record<string, string>, me: { id: string; name: string }): Array<CaseNote & { waiting: true; outboxId: string; failed?: string }> {
  const out: Array<CaseNote & { waiting: true; outboxId: string; failed?: string }> = [];
  for (const it of items) {
    const op = it.op;
    if (op.kind !== 'my-note' && op.kind !== 'my-note-pages') continue;
    if (it.ownerId && me.id && it.ownerId !== me.id) continue; // someone else's, never shown
    const at = new Date(it.createdAt).toISOString();
    const caseId = op.caseId === MY_NOTES ? null : op.caseId;
    out.push({
      id: `waiting:${it.id}`,
      outboxId: it.id,
      waiting: true,
      ...(it.state !== 'waiting' ? { failed: it.error || 'Could not be sent' } : {}),
      caseId,
      ...(caseId && (caseTitles[caseId] || op.caseTitle) ? { caseTitle: caseTitles[caseId] || op.caseTitle } : {}),
      authorId: me.id,
      authorName: me.name,
      visibility: caseId ? op.visibility ?? 'shared' : 'private',
      source: 'typed',
      ...(op.title ? { title: op.title } : {}),
      body: op.kind === 'my-note' ? op.body : op.text ?? `Handwritten, ${op.pages.length} page${op.pages.length === 1 ? '' : 's'}: read when the signal is back`,
      createdAt: at,
      updatedAt: at,
    });
  }
  return out.reverse(); // newest first, like the list
}

/** The text a draft starts from when a note is used for drafting. */
export function noteBrief(notes: Array<Pick<CaseNote, 'title' | 'body'>>): string {
  return notes
    .map((n) => (n.title?.trim() ? `${n.title.trim()}\n${n.body.trim()}` : n.body.trim()))
    .filter(Boolean)
    .join('\n\n');
}

/** A short first line for a list row. */
export function noteHeading(n: Pick<CaseNote, 'title' | 'body' | 'file'>): string {
  if (n.title?.trim()) return n.title.trim();
  const first = n.body.trim().split('\n')[0] ?? '';
  if (first) return first.length > 80 ? `${first.slice(0, 77)}…` : first;
  return n.file?.name || 'Untitled note';
}
