/**
 * Code review item 24, the features other than drafting: an AI feature is never
 * charged when the advocate does not get a usable result. Real Postgres (credit
 * ledger, grants), real routes over real HTTP; only the model calls are stubbed
 * (every provider entry point is replaced, so nothing here reaches the network).
 *
 * For each feature: the AI call throwing, an empty or unreadable answer, and the
 * client hanging up before the result arrives. Results saved where the advocate
 * can reopen them free (matter summary / brief, a saved matter-chat answer, a
 * cached judgment insight) stay charged when the client leaves; that is checked
 * too. Same harness as draft-refunds.integration.test.ts.
 *
 * The sleeps keep database work one at a time (the test Postgres is a single
 * PGlite session) and let the server notice a hang-up before the stub finishes.
 */
import { vi } from 'vitest';

type Llm = { text: string; tokensIn: number; tokensOut: number; cacheRead?: number; cacheWrite?: number };
const ai = vi.hoisted(() => {
  const state = {
    complete: null as null | (() => Promise<{ text: string; tokensIn: number; tokensOut: number }>),
    stream: null as null | (() => AsyncGenerator<string>),
    formatRead: null as null | (() => Promise<unknown>),
    finished: 0,
    /** Every text-completion entry point runs this. */
    stubbed: async () => { try { return await state.complete!(); } finally { state.finished++; } },
  };
  return state;
});

// Background writes that would overlap the test's own queries on one PGlite session.
vi.mock('../../services/credit-alerts.service', () => ({ creditAlerts: { check: async () => undefined } }));
vi.mock('../../services/audit.service', () => ({ auditService: { write: async () => undefined } }));
vi.mock('../../services/ai-quota.service', async (orig) => {
  const real = await orig<{ aiQuotaService: object }>();
  return { ...real, aiQuotaService: { ...real.aiQuotaService, record: async () => undefined } };
});
vi.mock('../../services/ai-usage.service', async (orig) => {
  const real = await orig<{ aiUsageService: object }>();
  return { ...real, aiUsageService: { ...real.aiUsageService, recordAsync: () => undefined } };
});
vi.mock('../../services/permissions.service', async (orig) => ({
  ...(await orig<object>()),
  requireFeature: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));
vi.mock('../../middleware/rateLimit', async (orig) => ({
  ...(await orig<object>()),
  llmGenerationLimiter: (_req: unknown, _res: unknown, next: () => void) => next(),
}));
// A provider "is configured" (the key is a dummy: every client below is stubbed).
vi.mock('../../env', async (orig) => {
  const real = await orig<{ env: object }>();
  return { ...real, env: { ...real.env, llmProvider: 'anthropic', ANTHROPIC_API_KEY: 'test-dummy-key' } };
});
vi.mock('../../lib/llm-drafting', async (orig) => ({
  ...(await orig<object>()),
  resolveProvider: () => 'anthropic',
  complete: () => ai.stubbed(),
}));
vi.mock('../../lib/anthropic-client', async (orig) => ({
  ...(await orig<object>()),
  anthropic: () => { throw new Error('network blocked in tests'); },
  claudeComplete: () => ai.stubbed(),
  claudeStream: async function* () { try { yield* ai.stream!(); } finally { ai.finished++; } },
  withKeys: async (call: (c: unknown) => Promise<unknown>) => call({
    messages: {
      create: async () => {
        const r = await ai.stubbed();
        return { content: [{ type: 'text', text: r.text }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } };
      },
    },
  }),
}));
vi.mock('../../lib/grok-client', async (orig) => ({
  ...(await orig<object>()),
  grok: () => { throw new Error('network blocked in tests'); },
  grokComplete: async () => { throw new Error('network blocked in tests'); },
  grokStream: async function* () { throw new Error('network blocked in tests'); },
}));
vi.mock('../../lib/claude-code-dev', async (orig) => ({
  ...(await orig<object>()),
  devViaClaudeCode: () => false,
  claudeCodeComplete: async () => { throw new Error('network blocked in tests'); },
}));
vi.mock('../../services/judgments.service', async (orig) => ({
  ...(await orig<object>()),
  judgmentsService: {
    configured: async () => true,
    search: async () => [{
      id: '00000000-0000-4000-8000-000000000001', paragraphId: 'p1', caseTitle: 'A v. B', cite: 'A v. B, (2020) 1 SCC 1',
      court: 'Supreme Court of India', courtCode: 'SC', neutralCitation: null, reportedCitations: ['(2020) 1 SCC 1'],
      decisionDate: '2020-01-01', paraNo: 4, excerpt: 'Bail is the rule and jail the exception.', url: null, score: 1,
    }],
  },
}));
vi.mock('../../services/format-reader.service', async (orig) => ({
  ...(await orig<object>()),
  formatReader: { read: async () => { try { return await ai.formatRead!(); } finally { ai.finished++; } } },
}));

import express from 'express';
import http from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser } from '../../__tests__/integration-fixtures';
import { draftingRouter } from '../drafting.routes';
import { researchRouter } from '../research.routes';
import { matterChatRouter } from '../matter-chat.routes';
import { matterIntelRouter } from '../matter-intel.routes';
import { firmFormatsRouter } from '../firm-formats.routes';
import { diaryAssistantRouter } from '../diary-assistant.routes';
import { creditService } from '../../services/credit.service';
import { notBillable } from '../../lib/billable';
import type { ClientWatch } from '../../lib/client-watch';

type Gate<T> = { promise: Promise<T>; resolve: (v: T) => void };
function gate<T>(): Gate<T> {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((a) => { resolve = a; });
  return { promise, resolve };
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const llm = (text: string): Llm => ({ text, tokensIn: 1, tokensOut: 1 });
const timeout = async (): Promise<Llm> => { await sleep(30); const e = new Error('Request timed out.'); e.name = 'APIConnectionTimeoutError'; throw e; };
const boom = async (): Promise<Llm> => { throw new Error('provider 529 overloaded'); };

let server: Server;
let base: string;
let firmId: string;
let userId: string;
let caseId: string;

beforeAll(async () => {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use((req, _res, next) => { (req as unknown as { user: unknown }).user = { id: userId, email: 'ai-refunds@integration.test' }; next(); });
  app.use('/drafting', draftingRouter);
  app.use('/research', researchRouter);
  app.use('/matter-chat', matterChatRouter);
  app.use('/matter-intel', matterIntelRouter);
  app.use('/firm-formats', firmFormatsRouter);
  app.use('/diary-assistant', diaryAssistantRouter);
  app.use((err: { status?: number; message?: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (!res.headersSent) res.status(err.status ?? 500).json({ error: err.message ?? 'error' });
  });
  server = await new Promise<Server>((r) => { const s = app.listen(0, () => r(s)); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => { await new Promise((r) => server.close(r)); });

beforeEach(async () => {
  const sql = getIntegrationSql();
  const firm = await seedFirm('AI Refund Firm', 'Solo');
  firmId = firm.id;
  userId = (await seedUser(firmId)).id;
  await sql`update firms set plan_status = 'active', selected_plan = 'advocate', seats = 1, free_plan = false,
    renews_at = now() + interval '20 days' where id = ${firmId}::uuid`;
  await creditService.balance(firmId);
  await sql`update credit_grants set remaining = 50 where firm_id = ${firmId}::uuid and source = 'plan'`;
  const [c] = await sql<{ id: string }[]>`insert into cases (firm_id, cnr, title, court, stage, client, status, type)
    values (${firmId}::uuid, ${`CNR-AIREF-${Math.random().toString(36).slice(2, 8)}`}, 'Refund matter', 'Madras HC', 'Filing', 'Client', 'Active', 'Civil') returning id`;
  caseId = c!.id;
  ai.complete = null; ai.stream = null; ai.formatRead = null; ai.finished = 0;
});

const balance = async () => (await creditService.balance(firmId)).balance;
/** Net credits the ledger took from this firm (spends minus refunds). */
async function netCharged(): Promise<number> {
  const [r] = await getIntegrationSql()<{ n: string }[]>`select coalesce(sum(credits), 0) as n from credit_ledger where firm_id = ${firmId}::uuid`;
  return Number(r!.n);
}
async function count(kind: 'spend' | 'refund'): Promise<number> {
  const [r] = await getIntegrationSql()<{ n: number }[]>`select count(*)::int as n from credit_ledger where firm_id = ${firmId}::uuid and kind = ${kind}`;
  return r!.n;
}
/** Waits until the handler has run past the model call (and a little more). */
async function handlerDone(n = 1): Promise<void> {
  for (let i = 0; i < 200 && ai.finished < n; i++) await sleep(10);
  await sleep(400);
}

async function call(method: 'GET' | 'POST', path: string, body?: unknown): Promise<{ status: number; text: string }> {
  const res = await fetch(`${base}${path}`, {
    method,
    ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  });
  const out = { status: res.status, text: await res.text() };
  await sleep(150); // let the handler's last (background) query finish
  return out;
}
/** Sends the request, then hangs up after `ms` (closed tab / gateway timeout). */
function callThenHangUp(method: 'GET' | 'POST', path: string, body: unknown, ms: number): Promise<void> {
  return new Promise((done) => {
    const url = new URL(`${base}${path}`);
    const rq = http.request({ hostname: url.hostname, port: url.port, path: `${url.pathname}${url.search}`, method,
      headers: body === undefined ? {} : { 'content-type': 'application/json' } },
    (rs) => { rs.on('data', () => undefined); rs.on('error', () => done()); rs.on('close', () => done()); });
    rq.on('error', () => done());
    rq.end(body === undefined ? undefined : JSON.stringify(body));
    setTimeout(() => { rq.destroy(); done(); }, ms);
  });
}

/** The four checks every request/response AI feature gets. */
function refundSuite(o: {
  method: 'GET' | 'POST';
  path: () => string;
  body?: () => unknown;
  cost: number;
  good: string;
  /** Answers that are empty or unreadable (each must net 0). */
  unusable: Array<[string, string]>;
  /** Model calls one request makes on an unusable answer (a retry counts). */
  callsOnUnusable?: number;
}) {
  it(`control: a usable result is charged ${o.cost}`, async () => {
    ai.complete = async () => llm(o.good);
    const r = await call(o.method, o.path(), o.body?.());
    expect(r.status).toBeLessThan(300);
    expect(await netCharged()).toBe(o.cost);
    expect(await balance()).toBe(50 - o.cost);
  });

  it.each([['the AI call throwing', boom], ['a provider timeout', timeout]])('%s: nothing is kept', async (_l, fn) => {
    ai.complete = fn;
    await call(o.method, o.path(), o.body?.());
    expect(await netCharged()).toBe(0);
    expect(await balance()).toBe(50);
  });

  it.each(o.unusable)('%s: charged, then refunded (net 0)', async (_l, text) => {
    ai.complete = async () => llm(text);
    await call(o.method, o.path(), o.body?.());
    await handlerDone(o.callsOnUnusable ?? 1);
    expect(await count('spend')).toBe(1);
    expect(await count('refund')).toBe(1);
    expect(await netCharged()).toBe(0);
    expect(await balance()).toBe(50);
  });

  it('the client hangs up before the result is ready: refunded', async () => {
    const g = gate<Llm>();
    ai.complete = () => g.promise;
    await callThenHangUp(o.method, o.path(), o.body?.(), 150);
    await sleep(300);
    g.resolve(llm(o.good)); // the model finishes after the client has gone
    await handlerDone();
    expect(await count('spend')).toBe(1);
    expect(await netCharged()).toBe(0);
    expect(await balance()).toBe(50);
  });
}

// ---------------------------------------------------------------------------

describe('GET /research (2 credits, not saved)', () => {
  refundSuite({
    method: 'GET', path: () => '/research?q=bail%20rule', cost: 2,
    good: 'Bail is the rule [S1].',
    unusable: [['an empty answer', '   ']],
  });
});

describe('GET /research with an Idempotency-Key (a retried question is charged once)', () => {
  const Q = '/research?q=bail%20rule';
  const KEY = 'research-0b9c5c1e-6d1f-4c3a-9f1e-2a7b8c9d0e1f';
  const ask = async (path: string, key?: string) => {
    const res = await fetch(`${base}${path}`, key ? { headers: { 'Idempotency-Key': key } } : {});
    const out = { status: res.status, text: await res.text(), replay: res.headers.get('Idempotent-Replay') };
    await sleep(150);
    return out;
  };
  const hangUp = (path: string, key: string, ms: number) => new Promise<void>((done) => {
    const url = new URL(`${base}${path}`);
    const rq = http.request({ hostname: url.hostname, port: url.port, path: `${url.pathname}${url.search}`, method: 'GET',
      headers: { 'Idempotency-Key': key } }, (rs) => { rs.on('data', () => undefined); rs.on('error', () => done()); rs.on('close', () => done()); });
    rq.on('error', () => done());
    rq.end();
    setTimeout(() => { rq.destroy(); done(); }, ms);
  });

  it('the same question sent again with the same key: answered once, charged once, the same answer back', async () => {
    ai.complete = async () => llm('Bail is the rule [S1].');
    const first = await ask(Q, KEY);
    const retry = await ask(Q, KEY);
    expect(first.status).toBe(200);
    expect(retry.status).toBe(200);
    expect(retry.replay).toBe('true');
    expect(JSON.parse(retry.text)).toEqual(JSON.parse(first.text));
    expect(ai.finished).toBe(1);
    expect(await netCharged()).toBe(2);
    expect(await count('spend')).toBe(1);
  });

  it('control: without a key, asking twice is two answers and two charges (as before)', async () => {
    ai.complete = async () => llm('Bail is the rule [S1].');
    await ask(Q);
    await ask(Q);
    expect(ai.finished).toBe(2);
    expect(await netCharged()).toBe(4);
  });

  it('the same key for another question is a new request (charged)', async () => {
    ai.complete = async () => llm('Bail is the rule [S1].');
    await ask(Q, KEY);
    await ask('/research?q=anticipatory%20bail', KEY);
    expect(ai.finished).toBe(2);
    expect(await netCharged()).toBe(4);
  });

  it('a retry while the first is still running is told to wait (409), not charged', async () => {
    const g = gate<Llm>();
    ai.complete = () => g.promise;
    const first = fetch(`${base}${Q}`, { headers: { 'Idempotency-Key': KEY } });
    await sleep(250);
    const retry = await ask(Q, KEY);
    expect(retry.status).toBe(409);
    expect(JSON.parse(retry.text)).toMatchObject({ error: 'request_in_progress' });
    g.resolve(llm('Bail is the rule [S1].'));
    expect((await first).status).toBe(200);
    await handlerDone();
    expect(await count('spend')).toBe(1);
    expect(await netCharged()).toBe(2);
  });

  it('the first try never arrived (hang-up, refunded): the retry runs and is charged once', async () => {
    const g = gate<Llm>();
    ai.complete = () => g.promise;
    await hangUp(Q, KEY, 150);
    await sleep(300);
    g.resolve(llm('Bail is the rule [S1].'));
    await handlerDone();
    expect(await netCharged()).toBe(0); // the lost answer was given back
    ai.complete = async () => llm('Bail is the rule [S1].');
    const retry = await ask(Q, KEY);
    expect(retry.status).toBe(200);
    expect(retry.replay).toBeNull(); // a fresh answer, not the refunded one
    expect(await netCharged()).toBe(2);
    expect(await balance()).toBe(48);
  });

  it('a failed first try (the AI call threw, nothing kept) frees the key: the retry is answered and charged once', async () => {
    ai.complete = boom;
    expect((await ask(Q, KEY)).status).toBeGreaterThanOrEqual(500);
    ai.complete = async () => llm('Bail is the rule [S1].');
    expect((await ask(Q, KEY)).status).toBe(200);
    expect(await netCharged()).toBe(2);
  });

  it('a malformed key is refused before anything runs', async () => {
    ai.complete = async () => llm('Bail is the rule [S1].');
    expect((await ask(Q, 'bad key!')).status).toBe(400);
    expect(ai.finished).toBe(0);
    expect(await netCharged()).toBe(0);
  });
});

describe('POST /drafting/review (draft review, 1 credit, not saved)', () => {
  const PARAS = { docType: 'Legal notice', paragraphs: ['1. Facts here.', '2. PRAYER: grant relief.'] };
  refundSuite({
    method: 'POST', path: () => '/drafting/review', body: () => PARAS, cost: 1,
    good: JSON.stringify({ summary: 'Sound, one gap.', findings: [{ severity: 'major', category: 'substance', paragraph: 1, issue: 'No date of the cause of action.', excerpt: 'Facts here.' }] }),
    unusable: [['an unreadable answer', 'not json at all'], ['an empty review', JSON.stringify({ summary: '', findings: [] })]],
  });
});

describe('POST /drafting/document/ask (½ credit, session only)', () => {
  const ASK = { fileName: 'deed.txt', pages: [{ page: 1, text: 'The rent is Rs. 10,000 a month, payable by the 5th.' }], question: 'What is the rent?' };
  refundSuite({
    method: 'POST', path: () => '/drafting/document/ask', body: () => ASK, cost: 0.5,
    good: JSON.stringify({ found: true, answer: 'Rs. 10,000 a month [p.1].', quotes: [{ page: 1, text: 'The rent is Rs. 10,000 a month' }] }),
    unusable: [['an unreadable answer', 'not json'], ['an empty answer', '']],
  });
});

describe('POST /drafting/engine/intake/check-brief (1 credit, nothing created)', () => {
  refundSuite({
    method: 'POST', path: () => '/drafting/engine/intake/check-brief', body: () => ({ message: 'My client gave a cheque that bounced last month.' }), cost: 1,
    good: JSON.stringify({ docLabel: '', notListed: 'Cheque bounce notice', question: false, missing: ['Date of the dishonour memo'] }),
    unusable: [['an unreadable answer', 'sorry'], ['an answer that says nothing', JSON.stringify({ docLabel: '', notListed: '', question: false, missing: [] })]],
  });
});

describe('POST /drafting/extract-fields (½ credit, not saved)', () => {
  const EX = { docType: 'Legal notice', brief: 'Notice to Ravi for Rs. 50,000 due since March.', fields: [{ key: 'amount', label: 'Amount', type: 'currency' }, { key: 'party', label: 'Party', type: 'text' }] };
  refundSuite({
    method: 'POST', path: () => '/drafting/extract-fields', body: () => EX, cost: 0.5,
    good: JSON.stringify({ amount: '50000', party: 'Ravi' }),
    unusable: [['an unreadable answer', 'no json'], ['an extraction with no values', JSON.stringify({ amount: '', other: 'x' })]],
  });
});

describe('POST /diary-assistant/parse (½ credit, nothing saved until confirmed)', () => {
  refundSuite({
    method: 'POST', path: () => '/diary-assistant/parse', body: () => ({ text: 'hearing in Ravi v State tomorrow at 10:30' }), cost: 0.5,
    good: JSON.stringify({ action: 'create_entry', kind: 'hearing', caseLabel: 'Ravi v State', date: '2027-01-05', time: '10:30' }),
    unusable: [['an unreadable answer (the free heuristic is shown)', 'not json']],
  });
});

describe('POST /diary-assistant/judgment/:id/analyze (½ credit, cached when usable)', () => {
  let entryId: string;
  beforeEach(async () => {
    const text = 'JUDGMENT. The appeal is allowed. The order of the trial court is set aside and the matter remanded. '.repeat(5);
    const [e] = await getIntegrationSql()<{ id: string }[]>`
      insert into diary_entries (firm_id, entry_date, kind, case_label, attachment_file_name, attachment_mime, attachment_size_bytes, attachment_base64)
      values (${firmId}::uuid, current_date, 'judgment', 'Ravi v State', 'judgment.txt', 'text/plain', ${text.length}, ${Buffer.from(text).toString('base64')})
      returning id`;
    entryId = e!.id;
  });
  const path = () => `/diary-assistant/judgment/${entryId}/analyze`;
  const good = JSON.stringify({ summary: 'Appeal allowed; remanded.', holding: 'Trial order set aside.', followUps: [] });

  it('control: a usable insight is charged and cached', async () => {
    ai.complete = async () => llm(good);
    expect((await call('POST', path())).status).toBe(200);
    expect(await netCharged()).toBe(0.5);
    const r = await call('POST', path()); // reopening is free (cache)
    expect(JSON.parse(r.text).cached).toBe(true);
    expect(await netCharged()).toBe(0.5);
  });

  it.each([['the AI call throwing', boom], ['an unreadable answer', async () => llm('nope')], ['an empty summary', async () => llm(JSON.stringify({ summary: '', holding: '', followUps: [] }))]])(
    '%s: not charged, nothing cached', async (_l, fn) => {
      ai.complete = fn;
      await call('POST', path());
      expect(await netCharged()).toBe(0);
      const [row] = await getIntegrationSql()<{ n: number }[]>`select count(*)::int as n from diary_entry_insights where diary_entry_id = ${entryId}::uuid`;
      expect(row!.n).toBe(0);
    });

  it('the client hangs up: a usable insight stays charged (it is cached and reopens free)', async () => {
    const g = gate<Llm>();
    ai.complete = () => g.promise;
    await callThenHangUp('POST', path(), undefined, 150);
    await sleep(300);
    g.resolve(llm(good));
    await handlerDone();
    expect(await netCharged()).toBe(0.5);
    const r = await call('POST', path());
    expect(JSON.parse(r.text).cached).toBe(true);
    expect(await netCharged()).toBe(0.5);
  });
});

describe('POST /firm-formats/read (2 credits, nothing saved until the advocate saves)', () => {
  const FILE = { fileName: 'format.txt', mime: 'text/plain', dataBase64: Buffer.from('IN THE COURT OF ...').toString('base64') };
  const read = (blocks: unknown[], isLegalFormat = true) => ({
    isLegalFormat, title: 'Vakalat', spec: { title: 'Vakalat', court_issued: false, fields: [], blocks },
    reviewNotes: { summary: '', corrections: [], law_updates: [], uncertain: [] },
    ok: true, problems: [], preview: null, equivalent: null, sourceName: 'format.txt', sourceSha256: 'x',
    usage: { model: 'test-model', tokensIn: 1, tokensOut: 1 },
  });

  it('control: a readable format is charged 2', async () => {
    ai.formatRead = async () => read([{ text: 'IN THE COURT OF {{court}}' }]);
    expect((await call('POST', '/firm-formats/read', FILE)).status).toBe(200);
    expect(await netCharged()).toBe(2);
  });

  it('"not a legal format" is an answer: charged', async () => {
    ai.formatRead = async () => read([], false);
    await call('POST', '/firm-formats/read', FILE);
    expect(await netCharged()).toBe(2);
  });

  it.each([['the reader throwing', async () => { throw new Error('provider down'); }], ['a provider timeout', timeout]])('%s: refunded', async (_l, fn) => {
    ai.formatRead = fn as () => Promise<unknown>;
    await call('POST', '/firm-formats/read', FILE);
    expect(await count('spend')).toBe(1);
    expect(await netCharged()).toBe(0);
  });

  it('a legal format with no blocks read: refunded', async () => {
    ai.formatRead = async () => read([]);
    await call('POST', '/firm-formats/read', FILE);
    expect(await count('spend')).toBe(1);
    expect(await netCharged()).toBe(0);
  });

  it('the client hangs up before the read finishes: refunded', async () => {
    const g = gate<unknown>();
    ai.formatRead = () => g.promise;
    await callThenHangUp('POST', '/firm-formats/read', FILE, 150);
    await sleep(300);
    g.resolve(read([{ text: 'IN THE COURT OF {{court}}' }]));
    await handlerDone();
    expect(await count('spend')).toBe(1);
    expect(await netCharged()).toBe(0);
  });
});

describe('matter intelligence (2 credits, saved: reopens free)', () => {
  let docId: string;
  const GOOD_SUMMARY = JSON.stringify({ document_type: 'order', parties: [], key_dates: [], operative_content: 'Bail granted.', citations: [], executive_summary: 'Bail granted on conditions.' });
  beforeEach(async () => {
    const [d] = await getIntegrationSql()<{ id: string }[]>`
      insert into matter_documents (firm_id, case_id, ingested_by, source_type, file_name, extracted_text, status)
      values (${firmId}::uuid, ${caseId}::uuid, ${userId}::uuid, 'upload', 'order.pdf', 'ORDER. Bail is granted on conditions.', 'ready')
      returning id`;
    docId = d!.id;
  });
  const summaryOf = async () => {
    const [s] = await getIntegrationSql()<{ executive_summary: string | null }[]>`select executive_summary from matter_document_summaries where matter_document_id = ${docId}::uuid`;
    return s?.executive_summary ?? null;
  };

  it('control: a summary is charged 2 and saved', async () => {
    ai.complete = async () => llm(GOOD_SUMMARY);
    expect((await call('POST', `/matter-intel/documents/${docId}/summarise`)).status).toBe(200);
    expect(await netCharged()).toBe(2);
    expect(await summaryOf()).toBe('Bail granted on conditions.');
  });

  it.each([
    ['the AI call throwing', boom, 1],
    ['a provider timeout', timeout, 1],
    ['an unreadable answer (twice)', async () => llm('no json here'), 2],
    ['an empty answer (twice)', async () => llm(''), 2],
  ])('%s: refunded, and a good earlier summary is not replaced', async (_l, fn, calls) => {
    ai.complete = async () => llm(GOOD_SUMMARY);
    await call('POST', `/matter-intel/documents/${docId}/summarise`);
    ai.complete = fn as () => Promise<Llm>; ai.finished = 0;
    const r = await call('POST', `/matter-intel/documents/${docId}/summarise`);
    await handlerDone(calls as number);
    expect(r.status).toBe(502);
    expect(await count('spend')).toBe(2);
    expect(await netCharged()).toBe(2); // only the first, good summary
    expect(await summaryOf()).toBe('Bail granted on conditions.');
  });

  it('a first summary that fails: the document stays ready with no summary (the case page then offers "Summarise"), nothing charged', async () => {
    ai.complete = boom;
    expect((await call('POST', `/matter-intel/documents/${docId}/summarise`)).status).toBe(502);
    expect(await summaryOf()).toBeNull();
    expect(await netCharged()).toBe(0);
    const r = await call('GET', `/matter-intel/documents/${docId}`);
    expect(r.status).toBe(200);
    const doc = JSON.parse(r.text) as { status: string; statusError: string | null; summary?: unknown };
    expect(doc.status).toBe('ready');
    expect(doc.statusError ?? null).toBeNull();
    expect(doc.summary).toBeUndefined();
    const list = JSON.parse((await call('GET', `/matter-intel/${caseId}/documents`)).text) as { items: Array<{ id: string; status: string; summary?: unknown }> };
    expect(list.items.find((d) => d.id === docId)).toMatchObject({ status: 'ready' });
    expect(list.items.find((d) => d.id === docId)?.summary).toBeUndefined();
  });

  it('the client hangs up: the summary is still saved, so it stays charged', async () => {
    const g = gate<Llm>();
    ai.complete = () => g.promise;
    await callThenHangUp('POST', `/matter-intel/documents/${docId}/summarise`, undefined, 150);
    await sleep(300);
    g.resolve(llm(GOOD_SUMMARY));
    await handlerDone();
    expect(await netCharged()).toBe(2);
    expect(await summaryOf()).toBe('Bail granted on conditions.');
  });

  it('brief regenerate: a failed model call is refunded and the current brief stays', async () => {
    ai.complete = async () => llm(JSON.stringify({ posture: 'Bail stage.', key_facts: ['Arrested'], disputed_issues: [], timeline: [], open_questions: [] }));
    expect((await call('POST', `/matter-intel/${caseId}/brief/regenerate`)).status).toBe(200);
    expect(await netCharged()).toBe(2);
    ai.complete = boom;
    expect((await call('POST', `/matter-intel/${caseId}/brief/regenerate`)).status).toBe(502);
    expect(await netCharged()).toBe(2);
    const rows = await getIntegrationSql()<{ posture: string }[]>`select posture from matter_briefs where case_id = ${caseId}::uuid and superseded_at is null`;
    expect(rows.map((r) => r.posture)).toEqual(['Bail stage.']);
  });
});

describe('POST /matter-chat/threads/:id/messages (½ credit per answer, streamed, saved to the thread)', () => {
  let threadId: string;
  beforeEach(async () => {
    const [t] = await getIntegrationSql()<{ id: string }[]>`
      insert into matter_chat_threads (firm_id, case_id, user_id, title) values (${firmId}::uuid, ${caseId}::uuid, ${userId}::uuid, 'Q') returning id`;
    threadId = t!.id;
  });
  const path = () => `/matter-chat/threads/${threadId}/messages`;
  const assistantRows = async () => {
    const [r] = await getIntegrationSql()<{ n: number }[]>`select count(*)::int as n from matter_chat_messages where thread_id = ${threadId}::uuid and role = 'assistant'`;
    return r!.n;
  };

  it('control: an answer saved to the thread is charged ½', async () => {
    ai.stream = async function* () { yield 'The order '; yield 'grants bail.'; };
    const r = await call('POST', path(), { content: 'What did the order say?' });
    expect(r.text).toContain('event: assistant_message');
    expect(await netCharged()).toBe(0.5);
  });

  it('the model failing (the stand-in reply is saved) is not charged', async () => {
    ai.stream = async function* () { yield 'part '; throw new Error('stream reset'); };
    await call('POST', path(), { content: 'What did the order say?' });
    expect(await count('spend')).toBe(1);
    expect(await netCharged()).toBe(0);
  });

  it('an empty answer is not charged', async () => {
    ai.stream = async function* () { /* nothing */ };
    await call('POST', path(), { content: 'What did the order say?' });
    expect(await count('spend')).toBe(1);
    expect(await netCharged()).toBe(0);
  });

  it('the advocate leaves (or stops) after part of the answer was shown: the stream stops and the ½ stays charged', async () => {
    const g = gate<void>();
    ai.stream = async function* () { yield 'The order '; await g.promise; yield 'grants bail.'; };
    await callThenHangUp('POST', path(), { content: 'What did the order say?' }, 200);
    await sleep(300);
    g.resolve();
    await handlerDone();
    expect(await count('spend')).toBe(1);
    expect(await count('refund')).toBe(0);
    expect(await netCharged()).toBe(0.5);
    expect(await assistantRows()).toBe(0);
  });

  it('the advocate leaves before any of the answer was shown: refunded', async () => {
    const g = gate<void>();
    ai.stream = async function* () { await g.promise; yield 'The order grants bail.'; };
    await callThenHangUp('POST', path(), { content: 'What did the order say?' }, 200);
    await sleep(300);
    g.resolve();
    await handlerDone();
    expect(await count('spend')).toBe(1);
    expect(await netCharged()).toBe(0);
    expect(await assistantRows()).toBe(0);
  });
});

describe('withCredits: refunds are idempotent', () => {
  function goneClient(): ClientWatch {
    return { gone: () => true, onGone: (fn) => fn() };
  }

  it('an unusable result for a client that is also gone is refunded once', async () => {
    await creditService.withCredits({ firmId, userId }, 'research', 2, async () => notBillable({ answer: '' }), {}, { client: goneClient() });
    await sleep(200);
    expect(await count('spend')).toBe(1);
    expect(await count('refund')).toBe(1);
    expect(await balance()).toBe(50);
  });

  it('a client leaving twice, plus a manual refund, gives back once', async () => {
    let leave: (() => void) | null = null;
    const client: ClientWatch = { gone: () => false, onGone: (fn) => { leave = fn; } };
    const c = await creditService.charge({ firmId, userId }, 'document_ask', 0.5);
    await creditService.refundIfUndelivered(c, client, 'test');
    leave!(); await sleep(200);
    leave!(); await sleep(200);
    await c.refund();
    expect(await count('refund')).toBe(1);
    expect(await netCharged()).toBe(0);
  });

  it('a retried charge with the same key counts once', async () => {
    await creditService.charge({ firmId, userId }, 'diary_assistant', 0.5, 'diary-briefing:test-key');
    await creditService.charge({ firmId, userId }, 'diary_assistant', 0.5, 'diary-briefing:test-key');
    expect(await count('spend')).toBe(1);
    expect(await netCharged()).toBe(0.5);
  });
});
