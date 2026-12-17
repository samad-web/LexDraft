// court-mode-prepare: while there is still internet, quietly put on the phone
// the cases the advocate will need in court (court-mode-prepare.md).
import type { Case, CaseNote, DashboardToday, DocumentRecord, Limitation, SavedDraft, TaskBoard } from '@lexdraft/types';
import { latestOrder, type EcourtsCaseHistory, type EcourtsOrder } from '@/hooks/useEcourts';
import { ensureOwner, keepStoragePersistent, localDay, STATUS_KEY, type CaseMeta, type CourtStore } from './store';
import { isWord, PER_CASE_BYTES, PER_DAY_BYTES, planFiles, prioritise, sameCase, selectCases, type FileState } from './select';

/** What the phone keeps for one case (read by Court Mode screens). */
export interface SavedCase {
  case: Case & { ecourtsCourtTier?: 'DC' | 'HC' | null };
  parties: unknown;
  timeline: unknown;
  notes: CaseNote[];
  tasks: TaskBoard[keyof TaskBoard];
  limitations: Limitation[];
  hearings: DashboardToday['hearingsToday'];
  /** Full drafts (court-mode-draft-edit: an offline edit is saved with every field). */
  drafts: Array<Pick<SavedDraft, 'id' | 'title' | 'docType' | 'language' | 'tone' | 'fields' | 'draftDate' | 'matter' | 'editedHtml' | 'bodyText' | 'updatedAt'>>;
  orders: Array<Pick<EcourtsOrder, 'order_id' | 'order_details' | 'filename' | 'state_cd' | 'dist_cd' | 'court_code' | 'caseno' | 'cCode' | 'bilingual_flag'> & { date: string; blobId: string | null }>;
  files: Array<{ id: string; name: string; mime: string; size: number | null; state: FileState; blobId: string }>;
  savedAt: string;
  state: 'saved' | 'partial';
}

export interface PrepStatus { at: string; day: string; cases: Record<string, 'saved' | 'partial' | 'failed'> }

/** The network calls prepare makes (the app's API client; fakes in tests). */
export interface PrepareApi {
  get<T>(path: string, params?: Record<string, unknown>): Promise<T>;
  getBlob(path: string): Promise<Blob>;
  postBlob(path: string, body: unknown): Promise<Blob>;
  fetchBytes(url: string): Promise<Blob>;
}

export const KEPT_CASES_KEY = 'setting:kept-cases';
export const ALWAYS_KEEP_DOCS_KEY = 'setting:always-keep-docs';
export { STATUS_KEY };

const bytesOf = async (b: Blob) => new Uint8Array(await b.arrayBuffer());
const orderDate = (o: EcourtsOrder) => String((o as Record<string, unknown>).order_date1f || (o as Record<string, unknown>).order_date1 || (o as Record<string, unknown>).order_date || '');
export const orderBlobId = (cnr: string, o: Pick<EcourtsOrder, 'order_id' | 'filename'>) => `order:${cnr}:${o.order_id || o.filename}`;
type OrderFields = Pick<EcourtsOrder, 'filename' | 'state_cd' | 'dist_cd' | 'court_code' | 'caseno' | 'cCode' | 'bilingual_flag'>;
const orderRequest = (cnr: string, o: OrderFields, court: 'DC' | 'HC') => ({
  cino: cnr, filename: o.filename, stateCd: o.state_cd, distCd: o.dist_cd, courtCode: o.court_code,
  caseNo: o.caseno, cCode: o.cCode, bilingualFlag: o.bilingual_flag, court,
});

async function setting<T>(store: CourtStore, key: string, fallback: T): Promise<T> {
  return (await store.get<T>(key))?.value ?? fallback;
}

export interface PrepareOptions {
  store: CourtStore;
  api: PrepareApi;
  userId: string;
  today?: string;
  onWifi?: boolean;
  /** Stop between steps when the signal drops (resumed next time). */
  stillOnline?: () => boolean;
}

/** One saving run. Safe to repeat: files already on the phone are not fetched again. */
export async function prepare(o: PrepareOptions): Promise<PrepStatus> {
  const { store, api } = o;
  const today = o.today ?? localDay();
  const online = o.stillOnline ?? (() => true);
  await ensureOwner(store, o.userId);

  const [dash, lim, kept, alwaysKeepIds] = await Promise.all([
    api.get<DashboardToday>('/dashboard/today'),
    api.get<{ items: Limitation[] }>('/limitations').catch(() => ({ items: [] as Limitation[] })),
    setting<string[]>(store, KEPT_CASES_KEY, []),
    setting<string[]>(store, ALWAYS_KEEP_DOCS_KEY, []),
  ]);
  const chosen = selectCases(dash, lim.items, kept, today);
  const status: PrepStatus = { at: new Date().toISOString(), day: today, cases: {} };
  if (chosen.size === 0) {
    await store.put({ key: STATUS_KEY, kind: 'setting', caseId: null, value: status });
    return status;
  }
  keepStoragePersistent();

  // Firm-wide lists, fetched once and filtered per case.
  const [docs, drafts, board] = await Promise.all([
    api.get<{ items: DocumentRecord[] }>('/documents').then((r) => r.items).catch(() => [] as DocumentRecord[]),
    api.get<{ items: SavedDraft[] }>('/drafts').then((r) => r.items).catch(() => [] as SavedDraft[]),
    api.get<TaskBoard>('/tasks').catch(() => null),
  ]);
  const allTasks = board ? [...board.pending, ...board.progress, ...board.review] : [];
  const savedBlobs = new Set((await store.listBlobs()).map((b) => b.id));
  const alwaysKeep = new Set(alwaysKeepIds);
  let dayLeft = PER_DAY_BYTES - (await store.listBlobs()).reduce((n, b) => n + b.size, 0);

  for (const [caseId, meta] of chosen) {
    if (!online()) break;
    try {
      dayLeft -= await saveCase({ caseId, meta, dash, lim: lim.items, docs, drafts, allTasks, savedBlobs, alwaysKeep, dayLeft, store, api, onWifi: o.onWifi ?? true, status, online });
    } catch (err) {
      const gone = (err as { response?: { status?: number } })?.response?.status === 404;
      if (gone) {
        const recs = await store.list(undefined, caseId);
        await store.remove(recs.filter((r) => r.kind !== 'outbox').map((r) => r.key));
      } else {
        status.cases[caseId] = 'failed';
      }
    }
  }
  await store.put({ key: STATUS_KEY, kind: 'setting', caseId: null, value: status });
  return status;
}

interface SaveCaseArgs {
  caseId: string; meta: CaseMeta; dash: DashboardToday; lim: Limitation[]; docs: DocumentRecord[]; drafts: SavedDraft[];
  allTasks: TaskBoard[keyof TaskBoard]; savedBlobs: Set<string>; alwaysKeep: Set<string>; dayLeft: number;
  store: CourtStore; api: PrepareApi; onWifi: boolean; status: PrepStatus; online: () => boolean;
}

/** Saves one case; returns the bytes it added. */
async function saveCase(a: SaveCaseArgs): Promise<number> {
  const { caseId, store, api } = a;
  const [c, parties, timeline, notes] = await Promise.all([
    api.get<SavedCase['case']>(`/cases/${caseId}`),
    api.get<unknown>(`/cases/${caseId}/parties`).catch(() => null),
    api.get<unknown>(`/cases/${caseId}/timeline`).catch(() => null),
    api.get<{ items: CaseNote[] } | CaseNote[]>('/case-notes', { caseId }).then((r) => (Array.isArray(r) ? r : r.items)).catch(() => [] as CaseNote[]),
  ]);
  let partial = false;
  let added = 0;

  // 1. eCourts order list + the latest order PDF (one per case per day: eCourts load).
  const orders: SavedCase['orders'] = [];
  const cnr = (c.cnr ?? '').trim().toUpperCase();
  if (cnr) {
    try {
      const r = await api.get<{ history?: EcourtsCaseHistory }>(`/ecourts/lookup/cnr/${cnr}`, { court: c.ecourtsCourtTier ?? 'DC' });
      const h = r.history as (EcourtsCaseHistory & { interimOrder?: EcourtsOrder[]; finalOrder?: EcourtsOrder[]; last_order?: EcourtsOrder }) | undefined;
      const list = [...(h?.finalOrder ?? []), ...(h?.interimOrder ?? [])];
      const latest = latestOrder([...list, h?.last_order]);
      if (latest && a.online()) {
        const id = orderBlobId(cnr, latest);
        if (!a.savedBlobs.has(id)) {
          const pdf = await api.postBlob('/ecourts/orders/pdf', orderRequest(cnr, latest, c.ecourtsCourtTier ?? 'DC'));
          const bytes = await bytesOf(pdf);
          await store.putBlob({ id, caseIds: [caseId], mime: 'application/pdf' }, bytes);
          a.savedBlobs.add(id);
          added += bytes.length;
        }
      }
      for (const ord of list) {
        const id = orderBlobId(cnr, ord);
        const { order_id, order_details, filename, state_cd, dist_cd, court_code, caseno, cCode, bilingual_flag } = ord;
        orders.push({ order_id, order_details, filename, state_cd, dist_cd, court_code, caseno, cCode, bilingual_flag, date: orderDate(ord), blobId: a.savedBlobs.has(id) ? id : null });
      }
    } catch {
      partial = true; // eCourts down or blocked: the case is still saved, without orders
    }
  }

  // 2. Documents in priority order, within the case and day limits.
  const caseDocs = prioritise(a.docs.filter((d) => sameCase(d.case, c.title)), a.alwaysKeep);
  const savedDocIds = new Set([...a.savedBlobs].filter((b) => b.startsWith('doc:')).map((b) => b.slice(4)));
  const plan = planFiles(caseDocs, { caseLeft: PER_CASE_BYTES - added, dayLeft: a.dayLeft - added, onWifi: a.onWifi }, savedDocIds);
  const files: SavedCase['files'] = [];
  for (const { doc, action } of plan) {
    const id = doc.id!;
    const blobId = `doc:${id}`;
    let state: FileState = action === 'skip-saved' ? 'saved' : action === 'download' ? 'not-saved' : action;
    if (action === 'download' && a.online()) {
      try {
        const blob = isWord(doc)
          ? await api.getBlob(`/documents/${id}/preview`)
          : await api.get<{ downloadUrl: string }>(`/documents/${id}/download-url`).then((r) => api.fetchBytes(r.downloadUrl));
        const bytes = await bytesOf(blob);
        await store.putBlob({ id: blobId, caseIds: [caseId], mime: isWord(doc) ? 'application/pdf' : (doc.fileMime || blob.type || 'application/octet-stream') }, bytes);
        a.savedBlobs.add(blobId);
        added += bytes.length;
        state = 'saved';
      } catch {
        state = 'failed';
        partial = true;
      }
    }
    if (a.savedBlobs.has(blobId)) state = 'saved';
    files.push({ id, name: doc.name, mime: doc.fileMime ?? '', size: doc.fileSize ?? null, state, blobId });
  }

  const value: SavedCase = {
    case: c,
    parties,
    timeline,
    notes,
    tasks: a.allTasks.filter((t) => t.caseId === caseId || (!t.caseId && sameCase(t.case, c.title))),
    limitations: a.lim.filter((l) => l.caseId === caseId),
    hearings: [...a.dash.hearingsToday, ...a.dash.hearingsWeek].filter((h) => h.caseId === caseId),
    drafts: a.drafts.filter((d) => sameCase(d.matter, c.title)).map(({ id, title, docType, language, tone, fields, draftDate, matter, editedHtml, bodyText, updatedAt }) => ({ id, title, docType, language, tone, fields, draftDate, matter, editedHtml, bodyText, updatedAt })),
    orders,
    files,
    savedAt: new Date().toISOString(),
    state: partial ? 'partial' : 'saved',
  };
  await store.put({ key: `case:${caseId}`, kind: 'case', caseId, value });
  await store.put({ key: `case-meta:${caseId}`, kind: 'case-meta', caseId, value: a.meta });
  a.status.cases[caseId] = value.state;
  return added;
}

// ---- "Save this too", "Keep for court", "Always keep" (Court Mode screens) ----

async function updateCase(store: CourtStore, caseId: string, change: (c: SavedCase) => SavedCase): Promise<SavedCase | null> {
  const rec = await store.get<SavedCase>(`case:${caseId}`);
  if (!rec) return null;
  const value = change(rec.value);
  await store.put({ key: rec.key, kind: 'case', caseId, value });
  return value;
}

/** Save one more document of a saved case now (needs internet). */
export async function saveFileNow(store: CourtStore, api: PrepareApi, caseId: string, fileId: string): Promise<SavedCase | null> {
  const rec = await store.get<SavedCase>(`case:${caseId}`);
  const file = rec?.value.files.find((f) => f.id === fileId);
  if (!rec || !file) return null;
  const word = isWord({ fileMime: file.mime, name: file.name });
  const blob = word
    ? await api.getBlob(`/documents/${fileId}/preview`)
    : await api.get<{ downloadUrl: string }>(`/documents/${fileId}/download-url`).then((r) => api.fetchBytes(r.downloadUrl));
  await store.putBlob({ id: file.blobId, caseIds: [caseId], mime: word ? 'application/pdf' : (file.mime || blob.type) }, await bytesOf(blob));
  return updateCase(store, caseId, (c) => ({ ...c, files: c.files.map((f) => (f.id === fileId ? { ...f, state: 'saved' } : f)) }));
}

/** Save an older eCourts order of a saved case now (needs internet). */
export async function saveOrderNow(store: CourtStore, api: PrepareApi, caseId: string, orderId: string): Promise<SavedCase | null> {
  const rec = await store.get<SavedCase>(`case:${caseId}`);
  const c = rec?.value.case;
  const ord = rec?.value.orders.find((o) => o.order_id === orderId);
  const cnr = (c?.cnr ?? '').trim().toUpperCase();
  if (!rec || !ord || !cnr) return null;
  const id = orderBlobId(cnr, ord);
  const pdf = await api.postBlob('/ecourts/orders/pdf', orderRequest(cnr, ord, c?.ecourtsCourtTier ?? 'DC'));
  await store.putBlob({ id, caseIds: [caseId], mime: 'application/pdf' }, await bytesOf(pdf));
  return updateCase(store, caseId, (v) => ({ ...v, orders: v.orders.map((o) => (o.order_id === orderId ? { ...o, blobId: id } : o)) }));
}

async function toggleInList(store: CourtStore, key: string, id: string): Promise<boolean> {
  const list = await setting<string[]>(store, key, []);
  const on = !list.includes(id);
  await store.put({ key, kind: 'setting', caseId: null, value: on ? [...list, id] : list.filter((x) => x !== id) });
  return on;
}

/** "Keep for court": this case stays on the phone until turned off. */
export async function toggleKeepCase(store: CourtStore, caseId: string): Promise<boolean> {
  const on = await toggleInList(store, KEPT_CASES_KEY, caseId);
  const meta = await store.get<CaseMeta>(`case-meta:${caseId}`);
  if (meta) await store.put({ key: meta.key, kind: 'case-meta', caseId, value: { ...meta.value, kept: on } });
  return on;
}

/** "Always keep for court": this document is saved first whenever its case is. */
export const toggleAlwaysKeepDoc = (store: CourtStore, docId: string) => toggleInList(store, ALWAYS_KEEP_DOCS_KEY, docId);
