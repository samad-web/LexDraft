// court-mode-outbox: a write sent again after a dropped signal is done once.
import { describe, expect, it, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import { createIdempotency, type IdempotencyStore } from '../idempotency';

function memoryStore(): IdempotencyStore & { rows: Map<string, { status: number | null; body: unknown }> } {
  const rows = new Map<string, { status: number | null; body: unknown }>();
  return {
    rows,
    async claim(u, k) {
      const id = `${u}:${k}`;
      const row = rows.get(id);
      if (!row) { rows.set(id, { status: null, body: null }); return 'claimed'; }
      return row.status === null ? 'running' : { status: row.status, body: row.body };
    },
    async finish(u, k, status, body) { rows.set(`${u}:${k}`, { status, body }); },
    async release(u, k) { const r = rows.get(`${u}:${k}`); if (r && r.status === null) rows.delete(`${u}:${k}`); },
  };
}

function call(mw: ReturnType<typeof createIdempotency>, opts: { key?: string; method?: string; user?: string }, handler: (res: Response) => void) {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let sent: unknown;
  const res = {
    get statusCode() { return statusCode; },
    status(c: number) { statusCode = c; return res; },
    json(b: unknown) { sent = b; return res; },
    setHeader(k: string, v: string) { headers[k] = v; },
    on: () => res,
    writableFinished: true,
  } as unknown as Response;
  const req = { method: opts.method ?? 'POST', user: opts.user === undefined ? { id: 'u1' } : opts.user ? { id: opts.user } : undefined, get: (h: string) => (h === 'Idempotency-Key' ? opts.key : undefined) } as unknown as Request;
  const next = vi.fn(() => handler(res)) as unknown as NextFunction;
  return mw(req, res, next).then(() => ({ status: statusCode, body: sent, headers, ran: (next as unknown as { mock: { calls: unknown[] } }).mock.calls.length > 0 }));
}

describe('court-mode-outbox: idempotency', () => {
  const KEY = 'note-3f2a9c1e5b7d';

  it('the first request runs; a retry with the same key gets the same answer and does not run again', async () => {
    const store = memoryStore();
    const mw = createIdempotency(store);
    let created = 0;
    const handler = (res: Response) => { created += 1; res.status(201).json({ id: 'n1' }); };
    const first = await call(mw, { key: KEY }, handler);
    await new Promise((r) => setTimeout(r, 0));
    const retry = await call(mw, { key: KEY }, handler);
    expect(first).toMatchObject({ status: 201, body: { id: 'n1' }, ran: true });
    expect(retry).toMatchObject({ status: 201, body: { id: 'n1' }, ran: false, headers: { 'Idempotent-Replay': 'true' } });
    expect(created).toBe(1);
  });

  it('the same key from another user is a different request', async () => {
    const store = memoryStore();
    const mw = createIdempotency(store);
    let created = 0;
    const handler = (res: Response) => { created += 1; res.status(201).json({ id: `n${created}` }); };
    await call(mw, { key: KEY, user: 'u1' }, handler);
    await new Promise((r) => setTimeout(r, 0));
    await call(mw, { key: KEY, user: 'u2' }, handler);
    expect(created).toBe(2);
  });

  it('a retry while the first is still running is told to wait (409), not run twice', async () => {
    const store = memoryStore();
    await store.claim('u1', KEY);
    const out = await call(createIdempotency(store), { key: KEY }, () => { throw new Error('must not run'); });
    expect(out).toMatchObject({ status: 409, ran: false });
  });

  it('a failed request frees the key so it can be tried again', async () => {
    const store = memoryStore();
    const mw = createIdempotency(store);
    await call(mw, { key: KEY }, (res) => { res.status(400).json({ error: 'bad' }); });
    await new Promise((r) => setTimeout(r, 0));
    const again = await call(mw, { key: KEY }, (res) => { res.status(201).json({ ok: true }); });
    expect(again).toMatchObject({ status: 201, ran: true });
  });

  it('no key, GET, or a malformed key: nothing changes / refused', async () => {
    const mw = createIdempotency(memoryStore());
    expect(await call(mw, {}, (res) => { res.json({}); })).toMatchObject({ ran: true });
    expect(await call(mw, { key: KEY, method: 'GET' }, (res) => { res.json({}); })).toMatchObject({ ran: true });
    expect(await call(mw, { key: 'bad key!' }, () => undefined)).toMatchObject({ status: 400, ran: false });
  });
});

// Research (2026-12-29): a GET question with a key is answered and charged
// once; an answer that never reached the client is forgotten so the retry
// runs (its charge was given back).
describe('idempotency options: methods, scope, forgetUndelivered', () => {
  const KEY = 'research-3f2a9c1e5b7d';

  function storeWithForget() {
    const s = memoryStore();
    return Object.assign(s, { async forget(u: string, k: string) { s.rows.delete(`${u}:${k}`); } });
  }

  /** A response whose connection closes: `destroyed` before the handler answers, or while it is sent. */
  function callClosing(mw: ReturnType<typeof createIdempotency>, when: 'before-answer' | 'during-send', q = 'bail') {
    let closeFn: (() => void) | null = null;
    let destroyed = false;
    let statusCode = 200;
    const res = {
      get statusCode() { return statusCode; },
      status(c: number) { statusCode = c; return res; },
      json() {
        return res;
      },
      setHeader() { /* not needed */ },
      on: (ev: string, fn: () => void) => { if (ev === 'close') closeFn = fn; return res; },
      get destroyed() { return destroyed; },
      writableFinished: false,
    } as unknown as Response;
    const req = { method: 'GET', query: { q }, user: { id: 'u1' }, get: (h: string) => (h === 'Idempotency-Key' ? KEY : undefined) } as unknown as Request;
    return mw(req, res, (() => {
      if (when === 'before-answer') { destroyed = true; closeFn?.(); }
      res.status(200).json({ answer: 'A' });
      if (when === 'during-send') { destroyed = true; closeFn?.(); }
    }) as NextFunction);
  }

  it('applies to the methods given (GET here), and not to others', async () => {
    const store = memoryStore();
    const mw = createIdempotency(store, { methods: ['GET'] });
    let runs = 0;
    const handler = (res: Response) => { runs += 1; res.json({ answer: 'A' }); };
    await call(mw, { key: KEY, method: 'GET' }, handler);
    await new Promise((r) => setTimeout(r, 0));
    expect(await call(mw, { key: KEY, method: 'GET' }, handler)).toMatchObject({ ran: false, body: { answer: 'A' } });
    expect(await call(mw, { key: KEY, method: 'POST' }, handler)).toMatchObject({ ran: true });
    expect(runs).toBe(2);
  });

  it('a scope keeps the same client key apart (another question = another request)', async () => {
    const store = memoryStore();
    let scope = 'q1';
    const mw = createIdempotency(store, { methods: ['GET'], scope: () => scope });
    let runs = 0;
    const handler = (res: Response) => { runs += 1; res.json({ n: runs }); };
    await call(mw, { key: KEY, method: 'GET' }, handler);
    await new Promise((r) => setTimeout(r, 0));
    scope = 'q2';
    expect(await call(mw, { key: KEY, method: 'GET' }, handler)).toMatchObject({ ran: true });
    expect([...store.rows.keys()]).toEqual([`u1:q1:${KEY}`, `u1:q2:${KEY}`]);
  });

  it('forgetUndelivered: an answer lost while being sent is forgotten, so a retry runs', async () => {
    const store = storeWithForget();
    await callClosing(createIdempotency(store, { methods: ['GET'], forgetUndelivered: true }), 'during-send');
    await new Promise((r) => setTimeout(r, 0));
    expect(store.rows.size).toBe(0);
  });

  it('forgetUndelivered: the client gone before the answer: nothing is remembered', async () => {
    const store = storeWithForget();
    await callClosing(createIdempotency(store, { methods: ['GET'], forgetUndelivered: true }), 'before-answer');
    await new Promise((r) => setTimeout(r, 0));
    expect(store.rows.size).toBe(0);
  });

  it('without forgetUndelivered (writes): an answer lost while being sent is kept, so a retry does not save twice', async () => {
    const store = storeWithForget();
    await callClosing(createIdempotency(store, { methods: ['GET'] }), 'during-send');
    await new Promise((r) => setTimeout(r, 0));
    expect(store.rows.get(`u1:${KEY}`)).toMatchObject({ status: 200 });
  });
});
