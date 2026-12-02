// court-mode-reference: every library format opens online and offline (owner
// 2026-12-02). While online the phone keeps every format (Word + PDF, built
// once on the server and shared); offline they open from the phone.
import type { LaweForm } from '@/hooks/useFormatLibrary';
import { isOffline } from '@/lib/connectivity';
import { decodeJson, encodeJson, fromBase64 } from './crypto';
import { getStore, type CourtStore } from './store';

export interface FormatFiles { docxBase64: string; pdf: Blob }
interface FilesResponse { fileName: string; docxBase64: string; pdfBase64: string }
export interface FormatsApi { get<T>(path: string): Promise<T> }

export const FORMATS_LIST_KEY = 'setting:formats-list';
const pdfId = (id: string) => `format-pdf:${id}`;
const docxId = (id: string) => `format-docx:${id}`;
const PARALLEL = 2;

async function keep(store: CourtStore, id: string, files: FilesResponse): Promise<void> {
  // Formats belong to no case (caseIds []), so the nightly case cleanup leaves them.
  await store.putBlob({ id: pdfId(id), caseIds: [], mime: 'application/pdf' }, fromBase64(files.pdfBase64));
  await store.putBlob({ id: docxId(id), caseIds: [], mime: 'application/json' }, encodeJson(files.docxBase64));
}

/** Keep every format on the phone; fetch only what's missing; drop removed ones. */
export async function saveAllFormats(store: CourtStore, api: FormatsApi, stillOnline: () => boolean = () => true): Promise<number> {
  const { lawe } = await api.get<{ lawe: LaweForm[] }>('/drafting/engine/library');
  await store.put({ key: FORMATS_LIST_KEY, kind: 'setting', caseId: null, value: lawe });
  const have = new Set((await store.listBlobs()).map((b) => b.id));
  const wanted = new Set(lawe.map((f) => pdfId(f.id)));
  const gone = [...have].filter((id) => id.startsWith('format-pdf:') && !wanted.has(id));
  await store.removeBlobs([...gone, ...gone.map((id) => id.replace('format-pdf:', 'format-docx:'))]);

  const missing = lawe.filter((f) => !have.has(pdfId(f.id)));
  let saved = 0;
  for (let i = 0; i < missing.length && stillOnline(); i += PARALLEL) {
    await Promise.all(missing.slice(i, i + PARALLEL).map(async (f) => {
      try {
        await keep(store, f.id, await api.get<FilesResponse>(`/drafting/engine/library/${encodeURIComponent(f.id)}/files`));
        saved += 1;
      } catch {
        // 409 needs facts, or the engine is busy: skipped, tried again next time.
      }
    }));
  }
  return saved;
}

/** The saved list, for opening Formats with no signal. */
export async function savedFormatsList(): Promise<LaweForm[] | null> {
  return (await (await getStore())?.get<LaweForm[]>(FORMATS_LIST_KEY))?.value ?? null;
}

/** One format's files: from the phone when saved (or offline), else from the
 *  server's shared copy (and then kept on the phone). */
export async function formatFiles(f: LaweForm, api: FormatsApi): Promise<FormatFiles> {
  const store = await getStore();
  const [pdf, docx] = store ? await Promise.all([store.getBlob(pdfId(f.id)), store.getBlob(docxId(f.id))]) : [null, null];
  if (pdf && docx) return { docxBase64: decodeJson<string>(docx.bytes), pdf: new Blob([pdf.bytes as BlobPart], { type: 'application/pdf' }) };
  if (isOffline()) throw new Error('This format is not on the phone yet. Open it once with internet.');
  const files = await api.get<FilesResponse>(`/drafting/engine/library/${encodeURIComponent(f.id)}/files`);
  if (store) await keep(store, f.id, files).catch(() => undefined);
  return { docxBase64: files.docxBase64, pdf: new Blob([fromBase64(files.pdfBase64) as BlobPart], { type: 'application/pdf' }) };
}

