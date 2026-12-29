import express from 'express';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { watchClient, type ClientWatch } from '../client-watch';

// Code review item 24: tells "the client hung up / the gateway timed out" from
// a normal request, over a real HTTP connection (express.json reads the body
// first, which is what made the old req 'close' check useless).

const seen: Array<{ goneAtReply: boolean; goneCalls: number; lateGoneCalls: number }> = [];
let server: http.Server;
let port: number;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.post('/slow', (req, res) => {
    const client: ClientWatch = watchClient(res);
    const rec = { goneAtReply: false, goneCalls: 0, lateGoneCalls: 0 };
    seen.push(rec);
    client.onGone(() => { rec.goneCalls++; });
    setTimeout(() => {
      rec.goneAtReply = client.gone();
      // Registered after the client left: runs at once.
      client.onGone(() => { rec.lateGoneCalls++; });
      res.json({ ok: true });
    }, (req.body as { wait: number }).wait);
  });
  server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  port = (server.address() as AddressInfo).port;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

function call(wait: number, hangUpAfter?: number): Promise<number | null> {
  return new Promise((done) => {
    const rq = http.request({ port, path: '/slow', method: 'POST', headers: { 'content-type': 'application/json' } }, (rs) => {
      rs.resume();
      rs.on('end', () => done(rs.statusCode ?? null));
    });
    rq.on('error', () => done(null));
    rq.end(JSON.stringify({ wait }));
    if (hangUpAfter) setTimeout(() => rq.destroy(), hangUpAfter);
  });
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('watchClient', () => {
  it('a normal request: never gone, onGone never runs (also not after the response is sent)', async () => {
    seen.length = 0;
    expect(await call(150)).toBe(200);
    await sleep(100);
    expect(seen[0]).toEqual({ goneAtReply: false, goneCalls: 0, lateGoneCalls: 0 });
  });

  it('the client hangs up mid-request: gone, onGone runs once, and at once when registered late', async () => {
    seen.length = 0;
    await call(300, 80);
    await sleep(400);
    expect(seen[0]).toEqual({ goneAtReply: true, goneCalls: 1, lateGoneCalls: 1 });
  });
});
