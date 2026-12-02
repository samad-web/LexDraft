// court-mode-store, Android app: SQLite (owner 2026-12-02), encrypted with
// SQLCipher. The passphrase is random, made on first use and kept by the
// plugin in Android Keystore-backed storage; JS never holds it after that.
//
// Case data lives in SQLite. Document files (PDFs can be 100 MB) would have to
// cross the app bridge as text if stored in SQLite, so each file is AES-GCM
// encrypted and written to the app's private folder, indexed in SQLite; its key
// lives inside the encrypted database.
import { decrypt, encrypt, fromBase64, randomHex, toBase64 } from './crypto';
import type { BlobMeta, CourtStore, StoredRecord } from './store-types';

/** The small SQL surface we use (the plugin in the app, node:sqlite in tests). */
export interface SqlDb {
  execute(sql: string): Promise<void>;
  run(sql: string, values?: unknown[]): Promise<void>;
  query<T = Record<string, unknown>>(sql: string, values?: unknown[]): Promise<T[]>;
}
/** App-private files (Capacitor Filesystem in the app, a Map in tests). */
export interface FileArea {
  write(name: string, base64: string): Promise<void>;
  read(name: string): Promise<string | null>;
  remove(name: string): Promise<void>;
  removeAll(): Promise<void>;
}

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS records (key TEXT PRIMARY KEY NOT NULL, kind TEXT NOT NULL, case_id TEXT, json TEXT NOT NULL, updated_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS records_kind ON records(kind);
CREATE TABLE IF NOT EXISTS blobs (id TEXT PRIMARY KEY NOT NULL, case_ids TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, saved_at INTEGER NOT NULL, file TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY NOT NULL, v TEXT NOT NULL);
`;

const fileName = (id: string) => `${id.replace(/[^a-zA-Z0-9_-]/g, '_')}.bin`;

interface RecordRow { key: string; kind: string; case_id: string | null; json: string; updated_at: number }
interface BlobRow { id: string; case_ids: string; mime: string; size: number; saved_at: number; file: string }

const toMeta = (r: BlobRow): BlobMeta => ({ id: r.id, caseIds: JSON.parse(r.case_ids) as string[], mime: r.mime, size: r.size, savedAt: r.saved_at });

async function fileKey(db: SqlDb): Promise<CryptoKey> {
  const [row] = await db.query<{ v: string }>('SELECT v FROM meta WHERE k = ?', ['filekey']);
  let raw = row ? fromBase64(row.v) : null;
  if (!raw) {
    raw = crypto.getRandomValues(new Uint8Array(32));
    await db.run('INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)', ['filekey', toBase64(raw)]);
  }
  return crypto.subtle.importKey('raw', raw as BufferSource, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function createNativeStore(db: SqlDb, files: FileArea): Promise<CourtStore> {
  await db.execute(SCHEMA);
  let key = await fileKey(db);

  const toRecord = <T>(r: RecordRow): StoredRecord<T> | null => {
    try {
      return { key: r.key, kind: r.kind, caseId: r.case_id, updatedAt: r.updated_at, value: JSON.parse(r.json) as T };
    } catch {
      return null;
    }
  };

  return {
    backend: 'sqlite',
    async put(rec) {
      await db.run('INSERT OR REPLACE INTO records (key, kind, case_id, json, updated_at) VALUES (?, ?, ?, ?, ?)',
        [rec.key, rec.kind, rec.caseId, JSON.stringify(rec.value), Date.now()]);
    },
    async get(k) {
      const [row] = await db.query<RecordRow>('SELECT * FROM records WHERE key = ?', [k]);
      return row ? toRecord(row) : null;
    },
    async list(kind, caseId) {
      const where: string[] = [];
      const vals: unknown[] = [];
      if (kind) { where.push('kind = ?'); vals.push(kind); }
      if (caseId !== undefined) { where.push('case_id = ?'); vals.push(caseId); }
      const rows = await db.query<RecordRow>(`SELECT * FROM records${where.length ? ` WHERE ${where.join(' AND ')}` : ''}`, vals);
      return rows.map((r) => toRecord(r)).filter((r): r is NonNullable<typeof r> => r !== null) as never;
    },
    async remove(keys) {
      for (const k of keys) await db.run('DELETE FROM records WHERE key = ?', [k]);
    },
    async putBlob(meta, bytes) {
      const file = fileName(meta.id);
      await files.write(file, toBase64(await encrypt(key, bytes)));
      await db.run('INSERT OR REPLACE INTO blobs (id, case_ids, mime, size, saved_at, file) VALUES (?, ?, ?, ?, ?, ?)',
        [meta.id, JSON.stringify(meta.caseIds), meta.mime, bytes.length, Date.now(), file]);
    },
    async getBlob(id) {
      const [row] = await db.query<BlobRow>('SELECT * FROM blobs WHERE id = ?', [id]);
      if (!row) return null;
      const b64 = await files.read(row.file);
      if (!b64) return null;
      try {
        return { meta: toMeta(row), bytes: await decrypt(key, fromBase64(b64)) };
      } catch {
        return null; // tampered: never shown
      }
    },
    async listBlobs() {
      return (await db.query<BlobRow>('SELECT * FROM blobs')).map(toMeta);
    },
    async removeBlobs(ids) {
      for (const id of ids) {
        const [row] = await db.query<BlobRow>('SELECT file FROM blobs WHERE id = ?', [id]);
        if (row) await files.remove(row.file);
        await db.run('DELETE FROM blobs WHERE id = ?', [id]);
      }
    },
    async clearAll() {
      await db.execute('DELETE FROM records; DELETE FROM blobs; DELETE FROM meta;');
      await files.removeAll();
      key = await fileKey(db); // a fresh file key: old files (if any survived) can't be read
    },
  };
}

/** Wire the real plugin + Filesystem (Android app only). */
export async function openNativeStore(): Promise<CourtStore> {
  const [{ CapacitorSQLite, SQLiteConnection }, { Directory, Filesystem }] = await Promise.all([
    import('@capacitor-community/sqlite'),
    import('@capacitor/filesystem'),
  ]);
  const sqlite = new SQLiteConnection(CapacitorSQLite);
  if (!(await sqlite.isSecretStored()).result) await sqlite.setEncryptionSecret(randomHex(32));
  const name = 'difai_court';
  // After a WebView reload (e.g. an app update) the native side keeps the
  // connection while JS forgets it: reuse it instead of failing to create one.
  const consistent = (await sqlite.checkConnectionsConsistency()).result;
  const existing = (await sqlite.isConnection(name, false)).result;
  const conn = consistent && existing
    ? await sqlite.retrieveConnection(name, false)
    : await sqlite.createConnection(name, true, 'secret', 1, false);
  await conn.open();

  const db: SqlDb = {
    execute: async (sql) => { await conn.execute(sql, false); },
    run: async (sql, values = []) => { await conn.run(sql, values as never[], false); },
    query: async <T>(sql: string, values: unknown[] = []) => ((await conn.query(sql, values as never[])).values ?? []) as T[],
  };
  const dir = 'court';
  const files: FileArea = {
    write: async (n, b64) => { await Filesystem.writeFile({ path: `${dir}/${n}`, data: b64, directory: Directory.Data, recursive: true }); },
    read: async (n) => {
      try {
        const { data } = await Filesystem.readFile({ path: `${dir}/${n}`, directory: Directory.Data });
        return typeof data === 'string' ? data : null;
      } catch { return null; }
    },
    remove: async (n) => { await Filesystem.deleteFile({ path: `${dir}/${n}`, directory: Directory.Data }).catch(() => undefined); },
    removeAll: async () => { await Filesystem.rmdir({ path: dir, directory: Directory.Data, recursive: true }).catch(() => undefined); },
  };
  return createNativeStore(db, files); // files are written/read as base64 (no encoding option)
}
