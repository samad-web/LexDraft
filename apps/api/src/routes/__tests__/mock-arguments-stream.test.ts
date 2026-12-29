// Mock-argument turn streams stop the AI when the advocate leaves. They used
// req.on('close'), which since Node 16 fires as soon as the body is read and
// never again, so a hang-up went unseen and the AI reply ran to the end.
import { vi } from 'vitest';

const fake = vi.hoisted(() => ({
  /** Chunks the fake AI produced (pulled by the route). */
  produced: 0,
  /** The fake AI stream was closed (the route stopped reading). */
  closed: false,
  /** The whole reply was produced and the AI turn finished. */
  finished: false,
  chunks: 40,
  gapMs: 25,
}));

vi.mock('../../services/permissions.service', () => ({
  requireFeature: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));
vi.mock('../../middleware/rateLimit', () => ({
  llmGenerationLimiter: (_req: unknown, _res: unknown, next: () => void) => next(),
}));
vi.mock('../../services/tenant', () => ({ firmIdForUser: async () => '00000000-0000-4000-8000-000000000001' }));
vi.mock('../../services/storage-usage.service', () => ({ storageUsageService: {} }));
vi.mock('../../services/credit.service', () => ({ creditService: {} }));
vi.mock('../../services/mock-arguments.service', () => ({
  mockArgumentsService: {
    beginTurn: async () => {
      const turn = { id: 't1', turnNumber: 1, speaker: 'user', transcript: 'My lord' };
      let resolveFinal!: (t: unknown) => void;
      const finalAiTurn = new Promise((r) => { resolveFinal = r; });
      const stream = (async function* () {
        try {
          for (let i = 0; i < fake.chunks; i++) {
            await new Promise((r) => setTimeout(r, fake.gapMs));
            fake.produced++;
            yield `word${i} `;
          }
          fake.finished = true;
          resolveFinal({ id: 't2', turnNumber: 2, speaker: 'ai', transcript: 'reply' });
        } finally {
          if (!fake.finished) fake.closed = true;
        }
      })();
      return { userTurn: turn, citations: [], stream, finalAiTurn };
    },
  },
}));

import express from 'express';
import http from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { mockArgumentsRouter } from '../mock-arguments.routes';

const SESSION = '00000000-0000-4000-8000-0000000000aa';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let server: Server;
let base: string;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { (req as unknown as { user: unknown }).user = { id: 'u1' }; next(); });
  app.use('/mock-arguments', mockArgumentsRouter);
  server = await new Promise<Server>((r) => { const s = app.listen(0, () => r(s)); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => { await new Promise((r) => server.close(r)); });
beforeEach(() => { fake.produced = 0; fake.closed = false; fake.finished = false; fake.chunks = 40; fake.gapMs = 25; });

/** Sends a turn, then hangs up after `ms` (closed tab / lost signal). */
function postThenHangUp(ms: number): Promise<void> {
  return new Promise((done) => {
    const url = new URL(`${base}/mock-arguments/sessions/${SESSION}/turns/stream`);
    const rq = http.request({ hostname: url.hostname, port: url.port, path: url.pathname, method: 'POST', headers: { 'content-type': 'application/json' } },
      (rs) => { rs.on('data', () => undefined); rs.on('error', () => undefined); });
    rq.on('error', () => undefined);
    rq.end(JSON.stringify({ transcript: 'My lord, the accused was not present.' }));
    setTimeout(() => { rq.destroy(); done(); }, ms);
  });
}

describe('POST /mock-arguments/sessions/:id/turns/stream', () => {
  it('control: a connected advocate gets the whole reply, then ai_turn and done', async () => {
    fake.chunks = 5; fake.gapMs = 5;
    const res = await fetch(`${base}/mock-arguments/sessions/${SESSION}/turns/stream`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ transcript: 'My lord' }),
    });
    const text = await res.text();
    expect(text).toContain('event: user_turn');
    expect(text.match(/event: delta/g)).toHaveLength(5);
    expect(text).toContain('event: ai_turn');
    expect(text).toContain('event: done');
    expect(fake.finished).toBe(true);
    expect(fake.closed).toBe(false);
  });

  it('the advocate hangs up mid-reply: the AI stream is closed, not run to the end', async () => {
    await postThenHangUp(200);
    await sleep(300);
    const at = fake.produced;
    expect(fake.closed).toBe(true);
    expect(fake.finished).toBe(false);
    expect(at).toBeLessThan(fake.chunks);
    await sleep(300);
    expect(fake.produced).toBe(at); // nothing more is generated
  });
});
