// court-mode-store: one interface, two places to keep data (SQLite in the
// Android app, the browser's database on the website / iPhone).

export interface StoredRecord<T = unknown> {
  key: string;
  kind: string;
  caseId: string | null;
  value: T;
  updatedAt: number;
}

export interface BlobMeta {
  id: string;
  /** Cases this file belongs to (the same document can be in two cases). */
  caseIds: string[];
  mime: string;
  size: number;
  savedAt: number;
}

export interface CourtStore {
  readonly backend: 'sqlite' | 'indexeddb';
  put<T>(rec: Omit<StoredRecord<T>, 'updatedAt'>): Promise<void>;
  get<T>(key: string): Promise<StoredRecord<T> | null>;
  /** All records, or one kind, optionally for one case. */
  list<T>(kind?: string, caseId?: string): Promise<StoredRecord<T>[]>;
  remove(keys: string[]): Promise<void>;
  putBlob(meta: Pick<BlobMeta, 'id' | 'caseIds' | 'mime'>, bytes: Uint8Array): Promise<void>;
  getBlob(id: string): Promise<{ meta: BlobMeta; bytes: Uint8Array } | null>;
  listBlobs(): Promise<BlobMeta[]>;
  removeBlobs(ids: string[]): Promise<void>;
  /** Everything gone (sign-out, another user). */
  clearAll(): Promise<void>;
}
