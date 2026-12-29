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
 * Background drafts (2026-12-29): a full draft whose client leaves keeps
 * generating, is saved to My drafts, charged once as delivered and the
 * advocate notified. The AI failing, saving failing or the time limit: nothing
 * saved, nothing charged. An explicit Stop is not continued (the words sent
 * are charged). At most 2 per user; the rest are dropped as before.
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
  auto: null as null | (() => Promise<unknown>),
  complete: null as null | (() => Promise<{ text: string; tokensIn: number; tokensOut: number }>),
  finished: 0,
  /** Makes saving a draft fail (background save failure path). */
  saveFails: false,
  /** Pushes sent to the advocate's phone / browser. */
  pushes: [] as Array<{ userId: string; title: string; view?: string }>,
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
vi.mock('../../services/drafts.service', async (orig) => {
  const real = await orig<{ draftsService: { create: (...a: unknown[]) => Promise<unknown> } }>();
  return {
    ...real,
    draftsService: {
      ...real.draftsService,
      create: async (...a: unknown[]) => {
        if (ai.saveFails) throw new Error('database unavailable');
        return real.draftsService.create(...a);
      },
    },
  };
});
vi.mock('../../services/push.service', () => ({
  pushService: {
    sendToUser: async (userId: string, msg: { title: string; view?: string }) => { ai.pushes.push({ userId, title: msg.title, view: msg.view }); return 1; },
  },
}));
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
vi.mock('../../services/draft-agent.service', async (orig) => {
  const real = await orig<{ draftAgentService: object }>();
  return {
    ...real,
    draftAgentService: {
      ...real.draftAgentService,
      run: async function* () { try { yield* ai.stream!(); } finally { ai.finished++; } },
    },
  };
});
vi.mock('../../services/draft-auto.service', async (orig) => {
  const real = await orig<{ draftAutoService: object }>();
  return {
    ...real,
    draftAutoService: {
      ...real.draftAutoService,
      run: async () => { try { return await ai.auto!(); } finally { ai.finished++; } },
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
import { backgroundDraftLimits, backgroundDrafts } from '../../services/background-draft.service';
import type { ClientWatch } from '../../lib/client-watch';
import crypto from 'node:crypto';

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
  ai.generate = null; ai.stream = null; ai.pipeline = null; ai.auto = null; ai.complete = null; ai.finished = 0;
  ai.saveFails = false; ai.pushes = [];
});

const balance = async () => (await creditService.balance(firmId)).balance;
/** Net credits the ledger took from this firm (spends minus refunds). */
async function netCharged(): Promise<number> {
  const [r] = await getIntegrationSql()<{ n: string }[]>`select coalesce(sum(credits), 0) as n from credit_ledger where firm_id = ${firmId}::uuid`;
  return Number(r!.n);
}
/** The advocate's saved drafts. */
async function savedDrafts(): Promise<Array<{ id: string; title: string; doc_type: string; body_text: string; matter: string; language: string }>> {
  return getIntegrationSql()<Array<{ id: string; title: string; doc_type: string; body_text: string; matter: string; language: string }>>`
    select id, title, doc_type, body_text, matter, language::text as language from drafts where user_id = ${userId}::uuid order by created_at`;
}
async function notices(): Promise<Array<{ title: string; body: string; view: string; dedupe_key: string }>> {
  return getIntegrationSql()<Array<{ title: string; body: string; view: string; dedupe_key: string }>>`
    select title, body, view, dedupe_key from notifications where user_id = ${userId}::uuid order by created_at`;
}
const UNFINISHED_BODY = 'A draft you left running could not be finished. Nothing was charged. Please draft it again.';
/** Nothing saved, nothing charged. `told`: a background draft that ended
 *  unsaved tells the advocate (migration 0154); anything else tells nobody. */
async function expectDropped(told: 'could-not-finish' | 'nobody'): Promise<void> {
  expect(await savedDrafts()).toHaveLength(0);
  const n = await notices();
  if (told === 'nobody') expect(n).toHaveLength(0);
  else expect(n).toEqual([expect.objectContaining({ title: 'Your draft could not finish', body: UNFINISHED_BODY, view: 'draft' })]);
  expect(await netCharged()).toBe(0);
  expect(await balance()).toBe(50);
}
async function runRows(): Promise<Array<{ outcome: string | null }>> {
  return getIntegrationSql()<Array<{ outcome: string | null }>>`
    select outcome from background_draft_runs where user_id = ${userId}::uuid order by started_at`;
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

async function get(path: string): Promise<{ status: number; text: string }> {
  const res = await fetch(`${base}${path}`);
  return { status: res.status, text: await res.text() };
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

  it('the client hangs up before the model finishes: the draft finishes in the background, is saved, charged once and the advocate told', async () => {
    const g = gate<{ text: string }>();
    ai.generate = () => g.promise;
    await postThenHangUp('/drafting/generate', GEN, 150);
    await sleep(300);
    expect(backgroundDrafts.running(userId)).toBe(1);
    g.resolve({ text: LONG }); // the model finishes after the client has gone
    await handlerDone();
    const drafts = await savedDrafts();
    expect(drafts).toHaveLength(1);
    expect(drafts[0]!.title).toBe('Legal notice, finished while you were away');
    expect(drafts[0]!.doc_type).toBe('Legal notice');
    expect(drafts[0]!.body_text).toBe(LONG);
    expect(await spends()).toBe(1);
    expect(await netCharged()).toBe(3); // same word price as a delivered draft
    expect(await balance()).toBe(47);
    const n = await notices();
    expect(n).toHaveLength(1);
    expect(n[0]!.title).toBe('Your draft is ready');
    expect(n[0]!.body).toBe('Your Legal notice draft finished while you were away. Open it.');
    expect(n[0]!.view).toBe(`draft?draft=${drafts[0]!.id}`);
    expect(ai.pushes).toEqual([{ userId, title: 'Your draft is ready', view: `draft?draft=${drafts[0]!.id}` }]);
    expect(backgroundDrafts.running(userId)).toBe(0);
    expect(await runRows()).toEqual([{ outcome: 'saved' }]);
    // The drafting page's "finished while you were away" prompt.
    const away = JSON.parse((await get('/drafting/away')).text) as { items: Array<{ draftId: string; docType: string }> };
    expect(away.items).toEqual([expect.objectContaining({ draftId: drafts[0]!.id, docType: 'Legal notice' })]);
    await getIntegrationSql()`update notifications set read_at = now() where user_id = ${userId}::uuid`;
    expect(JSON.parse((await get('/drafting/away')).text).items).toEqual([]);
  });

  it('a background draft is filed to the case the request named (by id: another case has the same title)', async () => {
    const sql = getIntegrationSql();
    const addCase = async () => (await sql<{ id: string }[]>`insert into cases (firm_id, cnr, title, court, stage, client, status, type)
      values (${firmId}::uuid, ${`CNR-BG-${Math.random().toString(36).slice(2, 8)}`}, 'Kumar v State', 'Madras HC', 'Filing', 'Client', 'Active', 'Civil') returning id`)[0]!;
    await addCase();
    const c = await addCase();
    const g = gate<{ text: string }>();
    ai.generate = () => g.promise;
    await postThenHangUp('/drafting/generate', { ...GEN, caseId: c.id, includeNotes: false }, 200);
    await sleep(300);
    g.resolve({ text: LONG });
    await handlerDone();
    const drafts = await savedDrafts();
    expect(drafts).toHaveLength(1);
    expect(drafts[0]!.matter).toBe('Kumar v State');
    const [row] = await sql<{ case_id: string | null }[]>`select case_id from drafts where id = ${drafts[0]!.id}::uuid`;
    expect(row!.case_id).toBe(c.id);
    expect(await netCharged()).toBe(3);
  });

  it('the client hangs up, then the AI call fails: nothing saved, nothing charged', async () => {
    const g = gate<{ text: string }>();
    ai.generate = () => g.promise;
    await postThenHangUp('/drafting/generate', GEN, 150);
    await sleep(300);
    g.reject(new Error('provider 529 overloaded'));
    await handlerDone();
    await expectDropped('could-not-finish');
    expect(backgroundDrafts.running(userId)).toBe(0);
  });

  it('the client hangs up, then the model returns nothing: nothing saved, nothing charged', async () => {
    const g = gate<{ text: string }>();
    ai.generate = () => g.promise;
    await postThenHangUp('/drafting/generate', GEN, 150);
    await sleep(300);
    g.resolve({ text: '  ' });
    await handlerDone();
    await expectDropped('could-not-finish');
  });

  it('the client hangs up, then saving the draft fails: not charged, the advocate told it could not finish', async () => {
    const g = gate<{ text: string }>();
    ai.generate = () => g.promise;
    await postThenHangUp('/drafting/generate', GEN, 150);
    await sleep(300);
    ai.saveFails = true;
    g.resolve({ text: LONG });
    await handlerDone();
    await expectDropped('could-not-finish');
    expect(await spends()).toBe(0);
    expect(ai.pushes).toEqual([{ userId, title: 'Your draft could not finish', view: 'draft' }]);
    expect(await runRows()).toEqual([{ outcome: 'dropped' }]);
  });

  it('at most 2 background drafts per user: a third disconnect is dropped as before (not charged)', async () => {
    const gates = [gate<{ text: string }>(), gate<{ text: string }>(), gate<{ text: string }>()];
    let i = 0;
    ai.generate = () => gates[i++]!.promise;
    for (let k = 0; k < 3; k++) {
      await postThenHangUp('/drafting/generate', GEN, 150);
      await sleep(300);
    }
    expect(backgroundDrafts.running(userId)).toBe(2);
    for (let k = 0; k < 3; k++) {
      gates[k]!.resolve({ text: LONG });
      await handlerDone(k + 1);
    }
    expect(await savedDrafts()).toHaveLength(2);
    expect(await notices()).toHaveLength(2);
    expect(await netCharged()).toBe(6); // the third (no slot) is not charged
    expect(backgroundDrafts.running(userId)).toBe(0);
  });

  it('the time limit: a background draft still running after it is dropped and not charged', async () => {
    const before = backgroundDraftLimits.timeLimitMs;
    backgroundDraftLimits.timeLimitMs = 600;
    try {
      const g = gate<{ text: string }>();
      ai.generate = () => g.promise;
      await postThenHangUp('/drafting/generate', GEN, 150);
      await sleep(300);
      expect(backgroundDrafts.running(userId)).toBe(1);
      await sleep(600); // past the limit
      expect(backgroundDrafts.running(userId)).toBe(0); // the slot is free again
      g.resolve({ text: LONG }); // the model finishing late changes nothing
      await handlerDone();
      await expectDropped('could-not-finish');
      expect(await runRows()).toEqual([{ outcome: 'dropped' }]);
    } finally {
      backgroundDraftLimits.timeLimitMs = before;
    }
  });

  it('control: a delivered draft is not also saved in the background or notified', async () => {
    ai.generate = async () => ({ text: LONG });
    const r = await post('/drafting/generate', GEN);
    expect(r.status).toBe(200);
    expect(JSON.parse(r.text).text).toBe(LONG);
    expect(await savedDrafts()).toHaveLength(0);
    expect(await notices()).toHaveLength(0);
    expect(await netCharged()).toBe(3);
    expect(await runRows()).toEqual([]);
  });
});

describe('a background draft lost with its API process (migration 0154)', () => {
  const LOST_BODY = 'A draft you left running stopped when DifAi restarted. Nothing was charged. Please draft it again.';

  it('a run whose process stopped beating is marked lost and the advocate told, once', async () => {
    const sql = getIntegrationSql();
    await sql`insert into background_draft_runs (user_id, firm_id, instance_id, started_at, heartbeat_at)
      values (${userId}::uuid, ${firmId}::uuid, 'a-process-that-crashed', now() - interval '6 minutes', now() - interval '5 minutes')`;
    // Fresh heartbeat from another process (a deploy runs two): left alone.
    await sql`insert into background_draft_runs (user_id, firm_id, instance_id)
      values (${userId}::uuid, ${firmId}::uuid, 'the-other-process')`;
    expect(await backgroundDrafts.sweep()).toBe(1);
    const n = await notices();
    expect(n).toEqual([expect.objectContaining({ title: 'Your draft could not finish', body: LOST_BODY, view: 'draft' })]);
    expect((await runRows()).map((r) => r.outcome).sort()).toEqual(['lost', null].sort());
    // A second sweep (or the other process's) finds nothing new.
    expect(await backgroundDrafts.sweep()).toBe(0);
    expect(await notices()).toHaveLength(1);
    expect(await netCharged()).toBe(0);
    await sql`update background_draft_runs set ended_at = now(), outcome = 'saved' where instance_id = 'the-other-process'`;
  });

  it('a draft this process is still running is never swept, even before its first heartbeat', async () => {
    const g = gate<{ text: string }>();
    ai.generate = () => g.promise;
    await postThenHangUp('/drafting/generate', GEN, 150);
    await sleep(300);
    expect(backgroundDrafts.running(userId)).toBe(1);
    expect(await backgroundDrafts.sweep(0)).toBe(0);
    g.resolve({ text: LONG });
    await handlerDone();
    expect(await runRows()).toEqual([{ outcome: 'saved' }]);
    expect((await notices()).map((x) => x.title)).toEqual(['Your draft is ready']);
  });

  it('rows older than 30 days are forgotten', async () => {
    const sql = getIntegrationSql();
    await sql`insert into background_draft_runs (user_id, firm_id, instance_id, started_at, heartbeat_at, ended_at, outcome)
      values (${userId}::uuid, ${firmId}::uuid, 'old', now() - interval '31 days', now() - interval '31 days', now() - interval '31 days', 'saved')`;
    await backgroundDrafts.sweep();
    expect(await runRows()).toEqual([]);
  });
});

describe('POST /drafting/generate/stream', () => {
  it('control: a stream that reaches the advocate in full is charged once', async () => {
    ai.stream = async function* () { yield LONG.slice(0, 3000); yield LONG.slice(3000); };
    const r = await post('/drafting/generate/stream', GEN);
    expect(r.text).toContain('event: done');
    expect(await netCharged()).toBe(3);
  });

  it('the client hangs up mid-stream: the rest is generated in the background, the whole draft saved and charged once', async () => {
    const g = gate<void>();
    ai.stream = async function* () { yield LONG.slice(0, 3000); await g.promise; yield LONG.slice(3000); };
    await postThenHangUp('/drafting/generate/stream', GEN, 200);
    await sleep(300);
    g.resolve();
    await handlerDone();
    const drafts = await savedDrafts();
    expect(drafts).toHaveLength(1);
    expect(drafts[0]!.body_text).toBe(LONG);
    expect(drafts[0]!.title).toBe('Legal notice, finished while you were away');
    expect(await spends()).toBe(1);
    expect(await netCharged()).toBe(3);
    expect(await notices()).toHaveLength(1);
  });

  it('the agent stream: a disconnect also finishes in the background', async () => {
    const g = gate<void>();
    ai.stream = async function* () { yield LONG.slice(0, 3000); await g.promise; yield LONG.slice(3000); };
    await postThenHangUp('/drafting/agent/stream', GEN, 200);
    await sleep(300);
    g.resolve();
    await handlerDone();
    expect((await savedDrafts()).map((d) => d.body_text)).toEqual([LONG]);
    expect(await netCharged()).toBe(3);
  });

  it('the client hangs up before any text was sent, then the model fails: nothing saved, nothing charged', async () => {
    const g = gate<void>();
    ai.stream = async function* () { await g.promise; throw new Error('stream reset'); };
    await postThenHangUp('/drafting/generate/stream', GEN, 200);
    await sleep(300);
    g.resolve();
    await handlerDone();
    await expectDropped('could-not-finish');
  });

  it('the client hangs up mid-stream, then the model fails: nothing saved, nothing charged', async () => {
    const g = gate<void>();
    ai.stream = async function* () { yield LONG.slice(0, 3000); await g.promise; throw new Error('stream reset'); };
    await postThenHangUp('/drafting/generate/stream', GEN, 200);
    await sleep(300);
    g.resolve();
    await handlerDone();
    await expectDropped('could-not-finish');
  });

  it('Stop (an explicit cancel) is not continued: charged only for the words already sent', async () => {
    const g = gate<void>();
    ai.stream = async function* () { yield LONG.slice(0, 3000); await g.promise; yield LONG.slice(3000); };
    const runId = crypto.randomUUID();
    const hangUp = postThenHangUp('/drafting/generate/stream', { ...GEN, runId }, 500);
    await sleep(250);
    // The web Stop button: cancel first, then drop the connection.
    expect(JSON.parse((await post('/drafting/cancel', { runId })).text)).toEqual({ cancelled: true });
    await hangUp;
    await sleep(300);
    g.resolve();
    await handlerDone();
    expect(await savedDrafts()).toHaveLength(0);
    expect(await notices()).toHaveLength(0);
    const charged = await netCharged();
    expect(charged).toBeGreaterThan(0); // the words sent are paid for
    expect(charged).toBeLessThan(3); // the rest is never generated or charged
    expect(backgroundDrafts.running(userId)).toBe(0);
  });

  it('Stop while still connected: the stream ends with "cancelled", no "done"', async () => {
    const g = gate<void>();
    ai.stream = async function* () { yield LONG.slice(0, 3000); await g.promise; yield LONG.slice(3000); };
    const runId = crypto.randomUUID();
    const res = await fetch(`${base}/drafting/generate/stream`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...GEN, runId }) });
    const reader = res.body!.getReader();
    const first = new TextDecoder().decode((await reader.read()).value);
    expect(first).toContain('event: delta');
    await sleep(150);
    expect(JSON.parse((await post('/drafting/cancel', { runId })).text)).toEqual({ cancelled: true });
    let rest = '';
    for (;;) { const { value, done } = await reader.read(); if (done) break; rest += new TextDecoder().decode(value); }
    expect(rest).toContain('event: cancelled');
    expect(rest).not.toContain('event: done');
    g.resolve();
    await sleep(300);
    const charged = await netCharged();
    expect(charged).toBeGreaterThan(0);
    expect(charged).toBeLessThan(3);
    expect(await savedDrafts()).toHaveLength(0);
  });

  it('a Stop that overtakes its draft request: the draft starts stopped, is not continued in the background, charges nothing', async () => {
    ai.stream = async function* () { yield LONG.slice(0, 3000); await sleep(200); yield LONG.slice(3000); };
    const runId = crypto.randomUUID();
    // The cancel reaches the server first (it came on another connection).
    expect(JSON.parse((await post('/drafting/cancel', { runId })).text)).toEqual({ cancelled: false });
    await postThenHangUp('/drafting/generate/stream', { ...GEN, runId }, 300);
    await sleep(800);
    await expectDropped('nobody');
    expect(backgroundDrafts.running(userId)).toBe(0);
  });

  it('a remembered early Stop applies once, and only to its own run id and user', async () => {
    const fake: ClientWatch = { gone: () => false, onGone: () => undefined };
    const runId = crypto.randomUUID();
    expect(backgroundDrafts.cancel(userId, runId)).toBe(false);
    const other = backgroundDrafts.begin(crypto.randomUUID(), runId, fake);
    expect(other.cancelled).toBe(false); // someone else's run with the same id
    other.end();
    const first = backgroundDrafts.begin(userId, runId, fake);
    expect(first.cancelled).toBe(true);
    first.end();
    const again = backgroundDrafts.begin(userId, runId, fake);
    expect(again.cancelled).toBe(false);
    again.end();
  });

  it('a cancel for an unknown run, or someone else\'s, does nothing', async () => {
    expect(JSON.parse((await post('/drafting/cancel', { runId: crypto.randomUUID() })).text)).toEqual({ cancelled: false });
    expect((await post('/drafting/cancel', { runId: 'not-a-uuid' })).status).toBe(400);
  });

  it('a disconnect with both background slots taken: the words already sent are charged, as before', async () => {
    const gates = [gate<void>(), gate<void>(), gate<void>()];
    let i = 0;
    ai.stream = async function* () { const g = gates[i++]!; yield LONG.slice(0, 3000); await g.promise; yield LONG.slice(3000); };
    for (let k = 0; k < 3; k++) {
      await postThenHangUp('/drafting/generate/stream', GEN, 200);
      await sleep(300);
    }
    expect(backgroundDrafts.running(userId)).toBe(2);
    for (let k = 0; k < 3; k++) {
      gates[k]!.resolve();
      await handlerDone(k + 1);
    }
    expect(await savedDrafts()).toHaveLength(2);
    const charged = await netCharged();
    expect(charged).toBeGreaterThan(6); // two whole drafts, plus the third's sent words
    expect(charged).toBeLessThan(9);
  });

  it('the time limit on a background stream: dropped, not charged (not even the words sent)', async () => {
    const before = backgroundDraftLimits.timeLimitMs;
    backgroundDraftLimits.timeLimitMs = 700;
    try {
      const g = gate<void>();
      ai.stream = async function* () { yield LONG.slice(0, 3000); await g.promise; yield LONG.slice(3000); };
      await postThenHangUp('/drafting/generate/stream', GEN, 200);
      await sleep(900);
      expect(backgroundDrafts.running(userId)).toBe(0);
      g.resolve();
      await handlerDone();
      await expectDropped('could-not-finish');
    } finally {
      backgroundDraftLimits.timeLimitMs = before;
    }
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

  it('the client hangs up before the pipeline finishes: saved in the background with its headings, charged once', async () => {
    const g = gate<unknown>();
    ai.pipeline = () => g.promise;
    await postThenHangUp('/drafting/pipeline', PIPE, 150);
    await sleep(300);
    g.resolve({ draft: { facts: LONG }, blocked: false });
    await handlerDone();
    const drafts = await savedDrafts();
    expect(drafts).toHaveLength(1);
    expect(drafts[0]!.title).toBe('Bail application, finished while you were away');
    expect(drafts[0]!.body_text).toBe(`FACTS\n\n${LONG}`);
    expect(await netCharged()).toBe(3);
    expect(await notices()).toHaveLength(1);
  });

  it('the client hangs up and the audit blocks the pipeline draft: not saved, not charged', async () => {
    const g = gate<unknown>();
    ai.pipeline = () => g.promise;
    await postThenHangUp('/drafting/pipeline', PIPE, 150);
    await sleep(300);
    g.resolve({ draft: { facts: LONG }, blocked: true });
    await handlerDone();
    await expectDropped('could-not-finish');
  });

  it('a pipeline that produced no text (the orchestrator swallowed an AI failure) charges nothing', async () => {
    ai.pipeline = async () => ({ draft: { facts: '' }, blocked: true });
    await post('/drafting/pipeline', PIPE);
    expect(await spends()).toBe(0);
  });
});

describe('POST /drafting/auto', () => {
  const TRIAGE = { docType: 'Anticipatory bail application', forum: 'Sessions Court', confidence: 'high', reasoning: '', alternatives: [] };

  it('control: a delivered auto draft is charged, not saved', async () => {
    ai.auto = async () => ({ triage: TRIAGE, pipeline: { draft: { facts: LONG }, blocked: false } });
    const r = await post('/drafting/auto', { brief: 'facts' });
    expect(r.status).toBe(200);
    expect(await netCharged()).toBe(3);
    expect(await savedDrafts()).toHaveLength(0);
  });

  it('the client hangs up: saved under the detected document type, charged once', async () => {
    const g = gate<unknown>();
    ai.auto = () => g.promise;
    await postThenHangUp('/drafting/auto', { brief: 'facts' }, 150);
    await sleep(300);
    g.resolve({ triage: TRIAGE, pipeline: { draft: { facts: LONG }, blocked: false } });
    await handlerDone();
    const drafts = await savedDrafts();
    expect(drafts.map((d) => d.title)).toEqual(['Anticipatory bail application, finished while you were away']);
    expect(await netCharged()).toBe(3);
    expect((await notices())[0]!.body).toBe('Your Anticipatory bail application draft finished while you were away. Open it.');
  });

  it('the client hangs up and triage asks to confirm the document: nothing saved, nothing charged', async () => {
    const g = gate<unknown>();
    ai.auto = () => g.promise;
    await postThenHangUp('/drafting/auto', { brief: 'facts' }, 150);
    await sleep(300);
    g.resolve({ triage: TRIAGE, pipeline: null, needsConfirmation: true });
    await handlerDone();
    await expectDropped('could-not-finish');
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
