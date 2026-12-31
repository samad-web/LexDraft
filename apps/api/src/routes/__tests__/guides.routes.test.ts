import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// build-docs/features/blog-manager.md: the public guide endpoints and the locked door of the
// blog manager, without a database.

const calls = vi.hoisted(() => ({ event: [] as unknown[], comment: [] as unknown[][], response: [] as unknown[][], fail: null as unknown }));
vi.mock('../../services/blog/guide-engagement.service', async (orig) => ({
  ...(await orig<typeof import('../../services/blog/guide-engagement.service')>()),
  guideEngagement: {
    event: async (e: unknown) => { calls.event.push(e); },
    addComment: async (...a: unknown[]) => { calls.comment.push(a); if (calls.fail) throw calls.fail; return calls.comment.length <= 5; },
    addResponse: async (...a: unknown[]) => { calls.response.push(a); return true; },
    publicComments: async () => ({ items: [] }),
  },
}));
const errorLog = vi.hoisted(() => ({ capture: vi.fn(async () => undefined) }));
vi.mock('../../services/error-log.service', async (orig) => ({
  ...(await orig<typeof import('../../services/error-log.service')>()), errorLogService: errorLog,
}));

import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import jwt from 'jsonwebtoken';
import { createApp } from '../../app';
import { env } from '../../env';
import { logger } from '../../logger';

let server: Server;
let base = '';
beforeAll(async () => {
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));
let ip = 0;
beforeEach(() => { calls.event.length = 0; calls.comment.length = 0; calls.response.length = 0; calls.fail = null; ip += 1; });

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const r = await fetch(base + path, {
    method, headers: { 'user-agent': CHROME, 'x-forwarded-for': `10.0.0.${ip}`, ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  const text = await r.text();
  return { status: r.status, json: (text ? JSON.parse(text) : null) as { code?: string; error?: string } | null, headers: r.headers };
}
const event = { vid: 'v_abcdefgh1234', sid: 's_abcdefgh5678', slug: 'zero-fir', kind: 'check', q: 'q1', choice: 'a', ok: true };
const text = { 'content-type': 'text/plain;charset=UTF-8' };

describe('POST /api/guides/events', () => {
  it('records a sendBeacon body, always 204', async () => {
    expect((await call('POST', '/api/guides/events', event, text)).status).toBe(204);
    expect(calls.event).toEqual([event]);
  });
  it('204 and nothing kept for bots, opted-out browsers, junk and big bodies', async () => {
    for (const [body, h] of [
      [event, { 'user-agent': 'Googlebot/2.1 (+http://www.google.com/bot.html)' }], [event, { 'sec-gpc': '1' }], [event, { dnt: '1' }],
      ['{', {}], [{ ...event, kind: 'x' }, {}], [{ ...event, kind: 'reaction', q: 'guide', choice: 'angry' }, {}], ['x'.repeat(5000), {}],
    ] as Array<[unknown, Record<string, string>]>) {
      expect((await call('POST', '/api/guides/events', body, { ...text, ...h })).status).toBe(204);
    }
    expect(calls.event).toEqual([]);
  });
});

describe('comments and responses', () => {
  const good = { name: 'Asha', body: 'Is this right?', vid: 'v1' };
  it('201 { ok: true } and stored clean', async () => {
    const r = await call('POST', '/api/guides/zero-fir/comments', { ...good, body: 'Is\u0000 this right?', status: 'approved' });
    expect([r.status, r.json]).toEqual([201, { ok: true }]);
    expect(calls.comment).toEqual([['zero-fir', { name: 'Asha', body: 'Is  this right?' }]]);
    expect((await call('POST', '/api/guides/zero-fir/responses', { body: 'Drafting takes long', choice: 'k1' })).status).toBe(201);
    expect(calls.response[0]).toEqual(['zero-fir', { body: 'Drafting takes long', choice: 'k1' }]);
  });
  it('the trap field: the same 201, nothing stored', async () => {
    const r = await call('POST', '/api/guides/zero-fir/comments', { ...good, website: 'http://spam.test' });
    expect([r.status, r.json]).toEqual([201, { ok: true }]);
    expect((await call('POST', '/api/guides/zero-fir/responses', { website: 'x' })).status).toBe(201);
    expect(calls.comment.length + calls.response.length).toBe(0);
  });
  it('400 for bad text, 404 for a bad slug, 415 when it is not JSON, 413 when far too long', async () => {
    const bad = await call('POST', '/api/guides/zero-fir/comments', { name: 'A', body: 'x' });
    expect(bad.status).toBe(400);
    expect(bad.json).toMatchObject({ code: 'VALIDATION_ERROR', details: { fieldErrors: { name: [expect.any(String)], body: [expect.any(String)] } } });
    expect((await call('POST', '/api/guides/No_Such/comments', good)).status).toBe(404);
    expect((await call('GET', '/api/guides/zero-fir/other')).status).toBe(404);
    expect((await call('POST', '/api/guides/zero-fir/comments', good, text)).json?.code).toBe('json_only');
    expect((await call('POST', '/api/guides/zero-fir/comments', '{bad')).status).toBe(400);
    expect((await call('POST', '/api/guides/zero-fir/comments', { ...good, body: 'x'.repeat(20_000) })).status).toBe(413);
    expect(calls.comment).toEqual([]);
  });
  it('a visitor id sent along is never stored, and an opted-out browser keeps what it pressed to itself', async () => {
    await call('POST', '/api/guides/zero-fir/comments', good);
    expect(calls.comment[0]![1]).not.toHaveProperty('vid');
    await call('POST', '/api/guides/zero-fir/responses', { body: 'Drafting takes long', choice: 'confused' }, { 'sec-gpc': '1' });
    expect(calls.response[0]).toEqual(['zero-fir', { body: 'Drafting takes long' }]);
  });
  it('429 too_many from the address after 10 in an hour', async () => {
    const codes: Array<string | undefined> = [];
    for (let i = 0; i < 11; i++) codes.push((await call('POST', '/api/guides/zero-fir/comments', good)).json?.code);
    expect(codes.slice(0, 10)).toEqual(Array(10).fill(undefined));
    expect(codes[10]).toBe('too_many');
  });
  it('a failure says nothing, and neither the text nor the address reaches a log', async () => {
    const lines: string[] = [];
    const spies = (['info', 'warn', 'error'] as const).map((k) => vi.spyOn(logger, k).mockImplementation((...a: unknown[]) => { lines.push(JSON.stringify(a)); }));
    calls.fail = Object.assign(new Error('Failing row contains (Asha, my secret client)'), { code: '23514', detail: 'my secret client' });
    const r = await call('POST', '/api/guides/zero-fir/comments', { ...good, body: 'my secret client' });
    for (const s of spies) s.mockRestore();
    expect([r.status, r.json]).toEqual([500, { error: 'Internal Server Error' }]);
    expect(lines.join()).toContain('23514');
    expect(lines.join()).not.toMatch(/secret|Asha|10\.0\.0|Mozilla/);
    expect(errorLog.capture).not.toHaveBeenCalled();
  });
  it('comments may be kept for a minute', async () => {
    const r = await call('GET', '/api/guides/zero-fir/comments');
    expect([r.status, r.json, r.headers.get('cache-control')]).toEqual([200, { items: [] }, 'public, max-age=60']);
  });
});

describe('/api/blog-manager without a blog session', () => {
  const id = '11111111-2222-4333-8444-555555555555';
  const doors: Array<[string, string, unknown?]> = [
    ['GET', '/me'], ['GET', '/overview?days=7'], ['GET', '/guides/zero-fir'], ['GET', '/inbox'], ['GET', '/nothing-here'],
    ['POST', `/comments/${id}/decision`, { status: 'approved' }], ['POST', `/comments/${id}/reply`, { body: 'Hello' }], ['POST', `/responses/${id}/done`, { done: true }],
  ];
  it.each(doors)('%s %s: 401 blog_signed_out', async (m, p, b) => {
    const r = await call(m, `/api/blog-manager${p}`, b);
    expect([r.status, r.json]).toEqual([401, { error: 'Sign in to DifAi Blogs.', code: 'blog_signed_out' }]);
  });
  it('a customer, sales or admin token opens nothing, as a header or in the cookie', async () => {
    for (const extra of [{}, { salesRole: 'manager' }, { isSuperadmin: true }]) {
      const t = jwt.sign({ sub: id, email: 'a@b.test', role: 'Firm Admin', isSuperadmin: false, sv: 1, ...extra }, env.JWT_SECRET, { expiresIn: '1h' });
      for (const h of [{ authorization: `Bearer ${t}` }, { cookie: `difai_blog=${t}` }] as Array<Record<string, string>>) {
        expect((await call('GET', '/api/blog-manager/me', undefined, h)).status).toBe(401);
      }
    }
  });
  it('changes must be JSON', async () => {
    const r = await call('POST', '/api/blog-manager/sign-in', 'email=a', { 'content-type': 'application/x-www-form-urlencoded' });
    expect([r.status, r.json?.code]).toEqual([415, 'json_only']);
    expect((await call('POST', '/api/blog-manager/sign-out')).status).toBe(415);
  });
  it('sign-out without a session still clears the cookie', async () => {
    const r = await call('POST', '/api/blog-manager/sign-out', {});
    expect([r.status, r.json]).toEqual([200, { ok: true }]);
    expect(r.headers.get('set-cookie')).toMatch(/^difai_blog=; Path=\/api\/blog-manager; Expires=Thu, 01 Jan 1970.*HttpOnly; SameSite=Strict/);
  });
});
