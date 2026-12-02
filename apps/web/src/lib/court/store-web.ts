// court-mode-store, website / iPhone: the browser's own database (IndexedDB).
// Every value is AES-GCM encrypted with a key the browser keeps and cannot
// export (non-extractable), so copying the files or a backup reveals nothing.
import { decodeJson, decrypt, encodeJson, encrypt } from './crypto';
import type { BlobMeta, CourtStore, StoredRecord } from './store-types';

const DB = 'difai-court';
const VERSION = 1;

interface RecordRow { key: string; kind: string; caseId: string | null; updatedAt: number; data: Uint8Array }
interface BlobRow extends BlobMeta { data: Uint8Array }

const req = <T>(r: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});
const done = (t: IDBTransaction) => new Promise<void>((resolve, reject) => {
  t.oncomplete = () => resolve();
  t.onerror = () => reject(t.error);
  t.onabort = () => reject(t.error ?? new Error('aborted'));
});

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      db.createObjectStore('keys');
      const recs = db.createObjectStore('records', { keyPath: 'key' });
      recs.createIndex('kind', 'kind');
      db.createObjectStore('blobs', { keyPath: 'id' });
    };
    r.onsuccess = () => {
      const db = r.result;
      db.onversionchange = () => db.close(); // another tab is clearing everything
      resolve(db);
    };
    r.onerror = () => reject(r.error);
  });
}

async function loadKey(db: IDBDatabase): Promise<CryptoKey> {
  const t = db.transaction('keys', 'readwrite');
  const existing = await req(t.objectStore('keys').get('main')) as CryptoKey | undefined;
  if (existing) { await done(t); return existing; }
  await done(t);
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const t2 = db.transaction('keys', 'readwrite');
  t2.objectStore('keys').put(key, 'main');
  await done(t2);
  return key;
}

export async function openWebStore(): Promise<CourtStore> {
  let db = await openDb();
  let key = await loadKey(db);

  const read = async <T>(row: RecordRow): Promise<StoredRecord<T> | null> => {
    try {
      return { key: row.key, kind: row.kind, caseId: row.caseId, updatedAt: row.updatedAt, value: decodeJson<T>(await decrypt(key, row.data)) };
    } catch {
      return null; // tampered or unreadable: dropped, never shown
    }
  };

  const store: CourtStore = {
    backend: 'indexeddb',
    async put(rec) {
      const row: RecordRow = { key: rec.key, kind: rec.kind, caseId: rec.caseId, updatedAt: Date.now(), data: await encrypt(key, encodeJson(rec.value)) };
      const t = db.transaction('records', 'readwrite');
      t.objectStore('records').put(row);
      await done(t);
    },
    async get(k) {
      const row = await req(db.transaction('records').objectStore('records').get(k)) as RecordRow | undefined;
      return row ? read(row) : null;
    },
    async list(kind, caseId) {
      const s = db.transaction('records').objectStore('records');
      const rows = await req(kind ? s.index('kind').getAll(kind) : s.getAll()) as RecordRow[];
      const out = await Promise.all(rows.filter((r) => caseId === undefined || r.caseId === caseId).map((r) => read(r)));
      return out.filter((r): r is NonNullable<typeof r> => r !== null) as never;
    },
    async remove(keys) {
      const t = db.transaction('records', 'readwrite');
      for (const k of keys) t.objectStore('records').delete(k);
      await done(t);
    },
    async putBlob(meta, bytes) {
      const row: BlobRow = { ...meta, size: bytes.length, savedAt: Date.now(), data: await encrypt(key, bytes) };
      const t = db.transaction('blobs', 'readwrite');
      t.objectStore('blobs').put(row);
      await done(t);
    },
    async getBlob(id) {
      const row = await req(db.transaction('blobs').objectStore('blobs').get(id)) as BlobRow | undefined;
      if (!row) return null;
      try {
        const { data, ...meta } = row;
        return { meta, bytes: await decrypt(key, data) };
      } catch {
        return null;
      }
    },
    async listBlobs() {
      const rows = await req(db.transaction('blobs').objectStore('blobs').getAll()) as BlobRow[];
      return rows.map(({ data: _data, ...meta }) => meta);
    },
    async removeBlobs(ids) {
      const t = db.transaction('blobs', 'readwrite');
      for (const id of ids) t.objectStore('blobs').delete(id);
      await done(t);
    },
    async clearAll() {
      db.close();
      await new Promise<void>((resolve, reject) => {
        const r = indexedDB.deleteDatabase(DB);
        r.onsuccess = () => resolve();
        r.onerror = () => reject(r.error);
        r.onblocked = () => resolve(); // other tabs close on versionchange
      });
      db = await openDb();
      key = await loadKey(db);
    },
  };
  return store;
}
