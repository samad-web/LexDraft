/**
 * Code review item 24: a draft is never charged when the advocate does not get
 * it. Real Postgres (credit ledger, grants), real drafting routes over real
 * HTTP; only the model calls are stubbed. Each case checks the ledger nets to
 * zero (no spend, or a spend and its refund) and the balance is untouched.
 *
 * Failure paths covered: the AI call throwing, a server-side timeout (the
 * provider's timeout error), an empty result, an unreadable result, and the
 * client disconnecting / the gateway timing out mid-request (before the model
 * finishes, and while the response is being sent).
 *
 * The sleeps keep database work strictly one at a time (the test Postgres is a
 * single PGlite session) and let the server notice a hang-up before the stubbed
 * model "finishes".
 */
import { vi } from 'vitest';

type Gate<T> = { promise: Promise<T>; resolve: (v: T) => void; reject: (e: unknown) => void };
const ai = vi.hoisted(() => ({
  generate: null as null | (() => Promise<{ text: string }>),
  stream: null as null | (() => AsyncGenerator<string>),
  pipeline: null as null | (() => Promise<unknown>),
  complete: null as null | (() => Promise<{ text: string; tokensIn: number; tokensOut: number }>),
  finished: 0,
}));

// The test Postgres (PGlite) runs one session: background queries that overlap
// the test's own break it, so the fire-and-forget low-credit check is stubbed.
vi.mock('../../services/credit-alerts.service', () => ({ creditAlerts: { check: async () => undefined } }));
vi.mock('../../services/permissions.service', async (orig) => ({
  ...(await orig<object>()),
  requireFeature: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));
vi.mock('../../middleware/rateLimit', async (orig) => ({
  ...(await orig<object>()),
  llmGenerationLimiter: (_req: unknown, _res: unknown, next: () => void) => next(),
}));
vi.mock('../../services/ai-usage.service', async (orig) => {
  const real = await orig<{ aiUsageService: object }>();
  return { ...real, aiUsageService: { ...real.aiUsageService, recordAsync: () => undefined } };
});
vi.mock('../../services/drafting.service', async (orig) => {
  const real = await orig<{ draftingService: object }>();
  return {
    ...real,
    draftingService: {
      ...real.draftingService,
      generate: async () => { try { return await ai.generate!(); } finally { ai.finished++; } },
      generateStream: async function* () { try { yield* ai.stream!(); } finally { ai.finished++; } },
    },
  };
});
vi.mock('../../services/drafting-orchestrator.service', async (orig) => {
  const real = await orig<{ draftingOrchestratorService: object }>();
  return {
    ...real,
    draftingOrchestratorService: {
      ...real.draftingOrchestratorService,
      run: async () => { try { return await ai.pipeline!(); } finally { ai.finished++; } },
    },
  };
});
vi.mock('../../lib/llm-drafting', async (orig) => ({
  ...(await orig<object>()),
  resolveProvider: () => 'anthropic',
  complete: async () => { try { return await ai.complete!(); } finally { ai.finished++; } },
}));

import express from 'express';
import http from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser } from '../../__tests__/integration-fixtures';
import { draftingRouter } from '../drafting.routes';
import { creditService } from '../../services/credit.service';
import { draftMeterService } from '../../services/draft-meter.service';
import type { ClientWatch } from '../../lib/client-watch';

function gate<T>(): Gate<T> {
  let resolve!: (v: T) => void; let reject!: (e: unknown) => void;
  const promise = new Promise<T>((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** About 1200 words: 3 credits at 400 words a credit. */
const LONG = Array.from({ length: 1200 }, (_, i) => `word${i}`).join(' ');

let server: Server;
let base: string;
let firmId: string;
let userId: string;

beforeAll(async () => {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use((req, _res, next) => { (req as unknown as { user: unknown }).user = { id: userId, email: 'drafter@integration.test' }; next(); });
  app.use('/drafting', draftingRouter);
  app.use((err: { status?: number; message?: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(err.status ?? 500).json({ error: err.message ?? 'error' });
  });
  server = await new Promise<Server>((r) => { const s = app.listen(0, () => r(s)); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => { await new Promise((r) => server.close(r)); });

beforeEach(async () => {
  const sql = getIntegrationSql();
  const firm = await seedFirm('Refund Firm', 'Solo');
  firmId = firm.id;
  userId = (await seedUser(firmId)).id;
  await sql`update firms set plan_status = 'active', selected_plan = 'advocate', seats = 1, free_plan = false,
    renews_at = now() + interval '20 days' where id = ${firmId}::uuid`;
  await creditService.balance(firmId);
  await sql`update credit_grants set remaining = 50 where firm_id = ${firmId}::uuid and source = 'plan'`;
  ai.generate = null; ai.stream = null; ai.pipeline = null; ai.complete = null; ai.finished = 0;
});

const balance = async () => (await creditService.balance(firmId)).balance;
/** Net credits the ledger took from this firm (spends minus refunds). */
async function netCharged(): Promise<number> {
  const [r] = await getIntegrationSql()<{ n: string }[]>`select coalesce(sum(credits), 0) as n from credit_ledger where firm_id = ${firmId}::uuid`;
  return Number(r!.n);
}
async function spends(): Promise<number> {
  const [r] = await getIntegrationSql()<{ n: number }[]>`select count(*)::int as n from credit_ledger where firm_id = ${firmId}::uuid and kind = 'spend'`;
  return r!.n;
}
/** Waits until the handler has run past the model call (and a little more). */
async function handlerDone(n = 1): Promise<void> {
  for (let i = 0; i < 200 && ai.finished < n; i++) await sleep(10);
  await sleep(400);
}

async function post(path: string, body: unknown): Promise<{ status: number; text: string }> {
  const res = await fetch(`${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const out = { status: res.status, text: await res.text() };
  await sleep(150); // let the handler's last (background) query finish
  return out;
}
/** Sends the request, then hangs up after `ms` (closed tab / gateway timeout). */
function postThenHangUp(path: string, body: unknown, ms: number): Promise<void> {
  return new Promise((done) => {
    const url = new URL(`${base}${path}`);
    const rq = http.request({ hostname: url.hostname, port: url.port, path: url.pathname, method: 'POST', headers: { 'content-type': 'application/json' } },
      (rs) => { rs.on('data', () => undefined); rs.on('error', () => done()); rs.on('close', () => done()); });
    rq.on('error', () => done());
    rq.end(JSON.stringify(body));
    setTimeout(() => { rq.destroy(); done(); }, ms);
  });
}

const GEN = { docType: 'Legal notice', language: 'EN', tone: 'Professional', fields: { party: 'A' } };
const PIPE = { docType: 'Bail application', forum: 'Sessions Court', brief: 'facts', blocks: [{ block: 'facts', instruction: 'draft the facts' }] };

describe('POST /drafting/generate', () => {
  it('control: a delivered draft is charged by its pages', async () => {
    ai.generate = async () => ({ text: LONG });
    const r = await post('/drafting/generate', GEN);
    expect(r.status).toBe(200);
    expect(await netCharged()).toBe(3);
    expect(await balance()).toBe(47);
  });

  it('the AI call throwing charges nothing', async () => {
    ai.generate = async () => { throw new Error('provider 529 overloaded'); };
    const r = await post('/drafting/generate', GEN);
    expect(r.status).toBe(500);
    expect(await spends()).toBe(0);
    expect(await balance()).toBe(50);
  });

  it('a server-side timeout (the provider SDK times out) charges nothing', async () => {
    ai.generate = async () => { await sleep(50); const e = new Error('Request timed out.'); e.name = 'APIConnectionTimeoutError'; throw e; };
    const r = await post('/drafting/generate', GEN);
    expect(r.status).toBe(500);
    expect(await spends()).toBe(0);
    expect(await balance()).toBe(50);
  });

  it('an empty result charges nothing', async () => {
    ai.generate = async () => ({ text: '   ' });
    const r = await post('/drafting/generate', GEN);
    expect(r.status).toBe(200);
    expect(await spends()).toBe(0);
    expect(await balance()).toBe(50);
  });

  it('the client hangs up (or the gateway times out) before the model finishes: the late draft is not charged', async () => {
    const g = gate<{ text: string }>();
    ai.generate = () => g.promise;
    await postThenHangUp('/drafting/generate', GEN, 150);
    await sleep(300);
    g.resolve({ text: LONG }); // the model finishes after the client has gone
    await handlerDone();
    expect(await netCharged()).toBe(0);
    expect(await balance()).toBe(50);
  });
});

describe('POST /drafting/generate/stream', () => {
  it('control: a stream that reaches the advocate in full is charged once', async () => {
    ai.stream = async function* () { yield LONG.slice(0, 3000); yield LONG.slice(3000); };
    const r = await post('/drafting/generate/stream', GEN);
    expect(r.text).toContain('event: done');
    expect(await netCharged()).toBe(3);
  });

  it('the client hangs up mid-stream: only the words already sent are charged, not the rest', async () => {
    const g = gate<void>();
    ai.stream = async function* () { yield LONG.slice(0, 3000); await g.promise; yield LONG.slice(3000); };
    await postThenHangUp('/drafting/generate/stream', GEN, 200);
    await sleep(300);
    g.resolve();
    await handlerDone();
    const charged = await netCharged();
    expect(charged).toBeGreaterThan(0); // reading part of a draft and leaving is not free
    expect(charged).toBeLessThan(3); // the part never sent is not charged
  });

  it('the client hangs up before any text was sent: nothing is charged', async () => {
    const g = gate<void>();
    ai.stream = async function* () { await g.promise; yield LONG; };
    await postThenHangUp('/drafting/generate/stream', GEN, 200);
    await sleep(300);
    g.resolve();
    await handlerDone();
    expect(await netCharged()).toBe(0);
    expect(await balance()).toBe(50);
  });

  it('the model failing mid-stream charges nothing', async () => {
    ai.stream = async function* () { yield 'part '; throw new Error('stream reset'); };
    const r = await post('/drafting/generate/stream', GEN);
    expect(r.text).toContain('event: error');
    expect(await spends()).toBe(0);
  });
});

describe('POST /drafting/pipeline', () => {
  it('control: a delivered pipeline draft is charged', async () => {
    ai.pipeline = async () => ({ draft: { facts: LONG }, blocked: false });
    const r = await post('/drafting/pipeline', PIPE);
    expect(r.status).toBe(200);
    expect(await netCharged()).toBe(3);
  });

  it('the client hangs up before the pipeline finishes: not charged', async () => {
    const g = gate<unknown>();
    ai.pipeline = () => g.promise;
    await postThenHangUp('/drafting/pipeline', PIPE, 150);
    await sleep(300);
    g.resolve({ draft: { facts: LONG }, blocked: false });
    await handlerDone();
    expect(await netCharged()).toBe(0);
  });

  it('a pipeline that produced no text (the orchestrator swallowed an AI failure) charges nothing', async () => {
    ai.pipeline = async () => ({ draft: { facts: '' }, blocked: true });
    await post('/drafting/pipeline', PIPE);
    expect(await spends()).toBe(0);
  });
});

describe('POST /drafting/revise (charged up front, refunded on every failure)', () => {
  const REVISE = { docType: 'Legal notice', instruction: 'make the prayer firmer and more formal', paragraphs: ['Facts here.', 'PRAYER: grant relief.'] };
  const good = JSON.stringify({ edits: [{ op: 'replace', index: 1, text: 'PRAYER: It is most humbly prayed that relief be granted.' }], summary: 'Firmer prayer.' });

  it('control: a usable proposal is charged', async () => {
    ai.complete = async () => ({ text: good, tokensIn: 1, tokensOut: 1 });
    const r = await post('/drafting/revise', REVISE);
    expect(r.status).toBe(200);
    expect(await netCharged()).toBeGreaterThan(0);
  });

  it.each([
    ['the AI call throwing', async () => { throw new Error('provider down'); }],
    ['a server-side timeout', async () => { const e = new Error('Request timed out.'); e.name = 'APIConnectionTimeoutError'; throw e; }],
    ['an unreadable answer', async () => ({ text: 'not json at all', tokensIn: 1, tokensOut: 1 })],
    ['an empty answer (no edits, no questions)', async () => ({ text: JSON.stringify({ edits: [], summary: '' }), tokensIn: 1, tokensOut: 1 })],
  ])('%s: charged, then refunded (net 0)', async (_label, fn) => {
    ai.complete = fn as typeof ai.complete;
    await post('/drafting/revise', REVISE);
    expect(await spends()).toBe(1);
    expect(await netCharged()).toBe(0);
    expect(await balance()).toBe(50);
  });

  it('the client hangs up before the proposal is ready: charged, then refunded', async () => {
    const g = gate<{ text: string; tokensIn: number; tokensOut: number }>();
    ai.complete = () => g.promise;
    await postThenHangUp('/drafting/revise', REVISE, 150);
    await sleep(300);
    g.resolve({ text: good, tokensIn: 1, tokensOut: 1 });
    await handlerDone();
    expect(await netCharged()).toBe(0);
    expect(await balance()).toBe(50);
  });
});

describe('the client leaves while the response is being sent (after the charge)', () => {
  /** Stands in for watchClient: `leave()` is the connection dropping. */
  function fakeClient(): ClientWatch & { leave: () => void } {
    let gone = false;
    const fns: Array<() => void> = [];
    return {
      gone: () => gone,
      onGone: (fn) => { if (gone) fn(); else fns.push(fn); },
      leave: () => { gone = true; fns.splice(0).forEach((f) => f()); },
    };
  }

  it('a plain-text draft: its charge is given back', async () => {
    const client = fakeClient();
    await draftMeterService.text({ firmId, userId }, LONG, { client });
    expect(await netCharged()).toBe(3);
    await sleep(100);
    client.leave();
    await sleep(300);
    expect(await netCharged()).toBe(0);
    expect(await balance()).toBe(50);
  });

  it('a pipeline draft: its charge is given back', async () => {
    const client = fakeClient();
    await draftMeterService.pipeline({ firmId, userId }, { draft: { a: LONG } }, { client });
    await sleep(100);
    client.leave();
    await sleep(300);
    expect(await netCharged()).toBe(0);
  });

  it('a stream whose text was all sent keeps its charge even if "done" was lost', async () => {
    const client = fakeClient();
    const m = await draftMeterService.stream({ firmId, userId }, { client });
    m.push(LONG);
    await m.finish(() => undefined);
    await m.abandon(); // a late abandon does not charge twice
    await sleep(100);
    client.leave();
    await sleep(300);
    expect(await netCharged()).toBe(3);
  });

  it('refundDraft is idempotent: a second call gives nothing more back', async () => {
    const client = fakeClient();
    await draftMeterService.text({ firmId, userId }, LONG, { client });
    const [row] = await getIntegrationSql()<{ ref_key: string }[]>`select ref_key from credit_ledger where firm_id = ${firmId}::uuid and kind = 'spend'`;
    const draftKey = row!.ref_key.slice(0, row!.ref_key.lastIndexOf('@'));
    await creditService.refundDraft(draftKey);
    await creditService.refundDraft(draftKey);
    expect(await netCharged()).toBe(0);
    expect(await balance()).toBe(50);
  });

  it('a delivered draft is not refunded when the connection closes normally afterwards', async () => {
    const r = await (async () => { ai.generate = async () => ({ text: LONG }); return post('/drafting/generate', GEN); })();
    expect(r.status).toBe(200);
    await sleep(300);
    expect(await netCharged()).toBe(3);
  });
});
