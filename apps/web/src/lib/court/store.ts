// court-mode-store: where Court Mode keeps saved cases on the phone, and the
// rules for removing them (nightly cleanup, sign-out, another user).
import { Capacitor } from '@capacitor/core';
import { useAuthStore } from '@/store/auth';
import { isOffline } from '@/lib/connectivity';
import type { CourtStore } from './store-types';

export type { CourtStore, StoredRecord, BlobMeta } from './store-types';

/** Why a case is on the phone (written by court-mode-prepare). */
export interface CaseMeta {
  hearingDates: string[]; // YYYY-MM-DD
  limitationDeadline?: string | null;
  kept?: boolean;
}

export const LIMITATION_DAYS = 7;
export const OWNER_KEY = 'setting:owner';
const CLEANUP_KEY = 'setting:last-cleanup';
/** When cases were last saved for court (written by prepare.ts). */
export const STATUS_KEY = 'prep:status';

/** The phone's own calendar date, YYYY-MM-DD. */
export function localDay(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return localDay(new Date(y!, m! - 1, d! + n));
}

/** Nightly cleanup rule (owner 2026-12-02): keep cases listed today or
 *  tomorrow, kept for court, or with a limitation date within 7 days. */
export function shouldKeepCase(meta: CaseMeta, today: string): boolean {
  if (meta.kept) return true;
  const tomorrow = addDays(today, 1);
  if (meta.hearingDates.some((d) => d === today || d === tomorrow)) return true;
  const dl = meta.limitationDeadline;
  return !!dl && dl >= today && dl <= addDays(today, LIMITATION_DAYS);
}

/** Remove cases no longer needed and their files. Unsent writes (outbox) are never removed. */
export async function cleanup(store: CourtStore, today = localDay()): Promise<string[]> {
  const metas = await store.list<CaseMeta>('case-meta');
  const drop = new Set(metas.filter((m) => m.caseId && !shouldKeepCase(m.value, today)).map((m) => m.caseId!));
  if (drop.size) {
    const all = await store.list();
    // The advocate's own unsent work (writes, AI requests) is never removed here.
    await store.remove(all.filter((r) => r.caseId && drop.has(r.caseId) && r.kind !== 'outbox' && r.kind !== 'ai-request').map((r) => r.key));
    const blobs = await store.listBlobs();
    // Files of no case (saved formats) are not case data: never removed here.
    await store.removeBlobs(blobs.filter((b) => b.caseIds.length > 0 && b.caseIds.every((c) => drop.has(c))).map((b) => b.id));
  }
  await store.put({ key: CLEANUP_KEY, kind: 'setting', caseId: null, value: today });
  return [...drop];
}

/** Bytes of saved files (Settings → Court Mode shows this). */
export async function usage(store: CourtStore): Promise<number> {
  return (await store.listBlobs()).reduce((n, b) => n + b.size, 0);
}

/** The session ran out (not a sign-out): keep only what the advocate wrote and
 *  hasn't sent (outbox, AI requests, their photos) plus settings, so it goes
 *  out when the same person signs in again. Saved cases and files are removed.
 *  Another person signing in still starts empty (ensureOwner). */
export async function keepOnlyUnsent(store: CourtStore): Promise<void> {
  const all = await store.list();
  const keep = (k: string) => k === 'outbox' || k === 'ai-request' || k === 'setting';
  await store.remove(all.filter((r) => !keep(r.kind)).map((r) => r.key));
  // Unsent photos and (my-notes) handwritten pages waiting to be read stay.
  const photoIds = new Set(all.filter((r) => r.kind === 'outbox').flatMap((r) => {
    const op = (r.value as { op?: { kind?: string; blobId?: string; pages?: Array<{ blobId: string }> } }).op;
    if (op?.kind === 'file' && op.blobId) return [op.blobId];
    if (op?.kind === 'my-note-pages') return (op.pages ?? []).map((p) => p.blobId);
    return [];
  }));
  const blobs = await store.listBlobs();
  await store.removeBlobs(blobs.filter((b) => !photoIds.has(b.id)).map((b) => b.id));
}

/** One person's data per phone: a different user signing in starts empty. */
export async function ensureOwner(store: CourtStore, userId: string): Promise<void> {
  const owner = await store.get<string>(OWNER_KEY);
  if (owner && owner.value !== userId) await store.clearAll();
  if (!owner || owner.value !== userId) await store.put({ key: OWNER_KEY, kind: 'setting', caseId: null, value: userId });
}

let opening: Promise<CourtStore | null> | null = null;

/** SQLite in the Android app (when the plugin is there), the browser database
 *  elsewhere; null if the device can't store anything (private browsing). */
export function getStore(): Promise<CourtStore | null> {
  opening ??= (async () => {
    try {
      if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('CapacitorSQLite')) {
        return await (await import('./store-native')).openNativeStore();
      }
      if (typeof indexedDB === 'undefined') return null;
      return await (await import('./store-web')).openWebStore();
    } catch {
      return null;
    }
  })();
  return opening;
}

/** Ask the browser not to evict saved cases (first save only: Firefox asks the user). */
export function keepStoragePersistent(): void {
  void navigator.storage?.persist?.().catch(() => undefined);
}

async function cleanupIfNewDay(): Promise<void> {
  if (!useAuthStore.getState().token) return;
  const store = await getStore();
  if (!store) return;
  const last = await store.get<string>(CLEANUP_KEY);
  if (last?.value !== localDay()) await cleanup(store);
}

let started = false;

/** Wire-up for main.tsx: wipe on sign-out / forced sign-out / another user,
 *  and the nightly cleanup on start and on the first use after midnight. */
/** Read from the phone instead of the server: no signal, or a sign-in that
 *  ran out (the server would refuse; court-offline 2026-12-29). */
export const savedOnly = (): boolean => isOffline() || useAuthStore.getState().signInAgain;

/** A sign-in that ran out keeps saved cases readable for 7 days, then only
 *  unsent work stays (privacy: a phone left unused; review 2026-12-29). */
export const SIGN_IN_AGAIN_KEEP_MS = 7 * 86_400_000;
export function staleSignIn(s: { signInAgain: boolean; signInAgainAt: number | null }, now = Date.now()): boolean {
  return s.signInAgain && !!s.signInAgainAt && now - s.signInAgainAt > SIGN_IN_AGAIN_KEEP_MS;
}
async function dropStaleCases(): Promise<void> {
  if (!staleSignIn(useAuthStore.getState())) return;
  const st = await getStore();
  if (st) await keepOnlyUnsent(st);
}

export function initCourtStore(): void {
  if (started) return;
  started = true;
  useAuthStore.subscribe((s, prev) => {
    if (prev.token && !s.token) {
      void getStore().then((st) => st && (s.endedBy === 'expired' ? keepOnlyUnsent(st) : st.clearAll()));
    }
    if (s.user?.id && s.user.id !== prev.user?.id) void getStore().then((st) => st && ensureOwner(st, s.user!.id));
  });
  const user = useAuthStore.getState().user;
  if (user?.id) void getStore().then((st) => st && ensureOwner(st, user.id));
  const tidy = () => { void cleanupIfNewDay().catch(() => undefined); void dropStaleCases().catch(() => undefined); };
  tidy();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') tidy(); });
  setInterval(tidy, 10 * 60_000);
}
