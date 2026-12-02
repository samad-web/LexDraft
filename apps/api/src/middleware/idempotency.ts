// court-mode-outbox: a POST carrying `Idempotency-Key` is done once per user.
// A retry (signal dropped before the answer arrived) gets the first answer back
// instead of creating the note / hearing / photo again.
import type { NextFunction, Request, Response } from 'express';
import { db } from '../db/client';

export interface IdempotencyStore {
  /** Claim the key. Returns the earlier answer, 'running', or 'claimed' (go ahead). */
  claim(userId: string, key: string): Promise<{ status: number; body: unknown } | 'running' | 'claimed'>;
  finish(userId: string, key: string, status: number, body: unknown): Promise<void>;
  release(userId: string, key: string): Promise<void>;
}

const KEY_RE = /^[A-Za-z0-9_-]{8,80}$/;

export function createIdempotency(store: IdempotencyStore | null) {
  return async function idempotency(req: Request, res: Response, next: NextFunction): Promise<void> {
    const key = req.get('Idempotency-Key');
    const userId = req.user?.id;
    if (req.method !== 'POST' || !key || !userId || !store) { next(); return; }
    if (!KEY_RE.test(key)) { res.status(400).json({ error: 'invalid_idempotency_key' }); return; }
    try {
      const got = await store.claim(userId, key);
      if (got === 'running') { res.status(409).json({ error: 'request_in_progress' }); return; }
      if (got !== 'claimed') {
        res.setHeader('Idempotent-Replay', 'true');
        res.status(got.status).json(got.body);
        return;
      }
    } catch (err) {
      next(err);
      return;
    }
    // Remember a successful answer; anything else frees the key for a retry.
    const json = res.json.bind(res);
    res.json = (body: unknown) => {
      const status = res.statusCode;
      void (status < 300 ? store.finish(userId, key, status, body) : store.release(userId, key)).catch(() => undefined);
      return json(body);
    };
    res.on('close', () => { if (!res.writableFinished) void store.release(userId, key).catch(() => undefined); });
    next();
  };
}

/** Postgres-backed store (table from migration 0127). */
export const pgIdempotencyStore: IdempotencyStore = {
  async claim(userId, key) {
    const sql = db();
    if (!sql) return 'claimed';
    if (Math.random() < 0.01) void sql`delete from idempotency_keys where created_at < now() - interval '7 days'`.catch(() => undefined);
    const inserted = await sql<Array<{ key: string }>>`
      insert into idempotency_keys (user_id, key) values (${userId}::uuid, ${key})
      on conflict do nothing returning key`;
    if (inserted.length) return 'claimed';
    const [row] = await sql<Array<{ status: number | null; body: unknown }>>`
      select status, body from idempotency_keys where user_id = ${userId}::uuid and key = ${key}`;
    if (!row) return 'claimed';
    return row.status === null ? 'running' : { status: row.status, body: row.body };
  },
  async finish(userId, key, status, body) {
    const sql = db();
    if (!sql) return;
    await sql`update idempotency_keys set status = ${status}, body = ${sql.json(body as never)}
              where user_id = ${userId}::uuid and key = ${key}`;
  },
  async release(userId, key) {
    const sql = db();
    if (!sql) return;
    await sql`delete from idempotency_keys where user_id = ${userId}::uuid and key = ${key} and status is null`;
  },
};

export const idempotency = createIdempotency(pgIdempotencyStore);
