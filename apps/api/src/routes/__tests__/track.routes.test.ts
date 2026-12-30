import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// build-docs/features/admin-analytics.md: the public beacon always answers 204,
// drops bots / opted-out browsers / junk, and the heartbeat ignores the owner's
// own use and act-as sessions.

const calls = vi.hoisted(() => ({ beacon: [] as unknown[][], heartbeat: [] as unknown[][] }));
vi.mock('../../services/web-analytics.service', () => ({
  webAnalytics: {
    beacon: async (...a: unknown[]) => { calls.beacon.push(a); },
    heartbeat: async (...a: unknown[]) => { calls.heartbeat.push(a); },
  },
}));
vi.mock('../../middleware/auth', () => ({
  // Bearer <id>[:super][:actas]
  requireAuth: (req: { header: (n: string) => string | undefined; user?: unknown }, res: { status: (n: number) => { json: (b: unknown) => void } }, next: () => void) => {
    const h = req.header('authorization') ?? '';
    if (!h.startsWith('Bearer ')) { res.status(401).json({ error: 'Missing bearer token' }); return; }
    const [id, ...flags] = h.slice(7).split(':');
    req.user = { id, email: 'x@y.z', role: 'Advocate', isSuperadmin: flags.includes('super'),
      ...(flags.includes('actas') ? { actAs: { adminId: 'a', adminEmail: 'a@b.c' } } : {}) };
    next();
  },
}));

// The beacon's optional Bearer header: "tok-<id>[:super][:actas]" verifies, anything else does not.
vi.mock('../../services/auth.service', () => ({
  authService: {
    verify: (token: string) => {
      if (!token.startsWith('tok-')) throw new Error('invalid token');
      const [id, ...flags] = token.slice(4).split(':');
      return { sub: id, email: 'x@y.z', role: 'Advocate', isSuperadmin: flags.includes('super'),
        ...(flags.includes('actas') ? { actAs: { adminId: 'a', adminEmail: 'a@b.c' } } : {}) };
    },
  },
}));
vi.mock('../../env', async (orig) => {
  const real = await orig<typeof import('../../env')>();
  return { ...real, env: { ...real.env, hasDatabase: true } };
});

import express from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { trackRouter } from '../track.routes';

let server: Server;
let base = '';
beforeAll(async () => {
  const app = express();
  app.use('/api/t', trackRouter);
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));
beforeEach(() => { calls.beacon.length = 0; calls.heartbeat.length = 0; });

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const beacon = { vid: 'v_abcdefgh1234', sid: 's_abcdefgh5678', type: 'page_view', path: '/', platform: 'web', ref: 'www.google.com' };
const tick = () => new Promise((r) => setTimeout(r, 20));

async function post(path: string, body: string, headers: Record<string, string> = {}) {
  const r = await fetch(`${base}${path}`, { method: 'POST', headers: { 'user-agent': CHROME, ...headers }, body });
  await tick();
  return r.status;
}

describe('POST /api/t (beacon)', () => {
  it('sendBeacon text/plain body: 204 and recorded', async () => {
    expect(await post('/api/t', JSON.stringify(beacon), { 'content-type': 'text/plain;charset=UTF-8' })).toBe(204);
    expect(calls.beacon).toHaveLength(1);
    expect(calls.beacon[0]![0]).toMatchObject({ vid: beacon.vid, ref: 'www.google.com' });
    expect(calls.beacon[0]![1]).toBe(CHROME);
  });

  it('application/json body works too', async () => {
    expect(await post('/api/t', JSON.stringify(beacon), { 'content-type': 'application/json' })).toBe(204);
    expect(calls.beacon).toHaveLength(1);
  });

  it('junk, unknown keys, broken JSON and oversized bodies: still 204, nothing recorded', async () => {
    for (const body of ['', 'nope', '{"vid":1}', JSON.stringify({ ...beacon, extra: 1 }), JSON.stringify({ ...beacon, path: `/${'a'.repeat(9000)}` })]) {
      expect(await post('/api/t', body, { 'content-type': 'text/plain' })).toBe(204);
    }
    expect(await post('/api/t', '{bad json', { 'content-type': 'application/json' })).toBe(204);
    expect(calls.beacon).toHaveLength(0);
  });

  it('anonymous beacon: no user', async () => {
    await post('/api/t', JSON.stringify(beacon), { 'content-type': 'text/plain' });
    expect(calls.beacon[0]![2]).toBeNull();
  });

  it('a signed-in beacon (Bearer header, as the apps send it) carries the user id to link the session', async () => {
    const uid = '11111111-1111-4111-8111-111111111111';
    expect(await post('/api/t', JSON.stringify({ ...beacon, platform: 'ios' }), { 'content-type': 'text/plain', authorization: `Bearer tok-${uid}` })).toBe(204);
    expect(calls.beacon).toHaveLength(1);
    expect(calls.beacon[0]![2]).toBe(uid);
  });

  it('a bad token, a superadmin or an act-as session is recorded as anonymous (never linked)', async () => {
    const uid = '22222222-2222-4222-8222-222222222222';
    for (const auth of ['Bearer junk', `Bearer tok-${uid}:super`, `Bearer tok-${uid}:actas`, 'Bearer tok-not-a-uuid', `Basic tok-${uid}`]) {
      expect(await post('/api/t', JSON.stringify(beacon), { 'content-type': 'text/plain', authorization: auth })).toBe(204);
    }
    expect(calls.beacon).toHaveLength(5);
    expect(calls.beacon.every((c) => c[2] === null)).toBe(true);
  });

  it('bots and opted-out browsers are dropped', async () => {
    expect(await post('/api/t', JSON.stringify(beacon), { 'content-type': 'text/plain', 'user-agent': 'Googlebot/2.1' })).toBe(204);
    expect(await post('/api/t', JSON.stringify(beacon), { 'content-type': 'text/plain', 'sec-gpc': '1' })).toBe(204);
    expect(await post('/api/t', JSON.stringify(beacon), { 'content-type': 'text/plain', dnt: '1' })).toBe(204);
    expect(calls.beacon).toHaveLength(0);
  });
});

describe('POST /api/t/active (signed-in heartbeat)', () => {
  const hb = JSON.stringify({ vid: beacon.vid, sid: beacon.sid, path: '/app/dashboard', platform: 'android' });
  const json = { 'content-type': 'application/json' };

  it('needs sign-in', async () => {
    expect(await post('/api/t/active', hb, json)).toBe(401);
  });

  it('records a customer', async () => {
    expect(await post('/api/t/active', hb, { ...json, authorization: 'Bearer user-1' })).toBe(204);
    expect(calls.heartbeat).toHaveLength(1);
    expect(calls.heartbeat[0]!.slice(0, 2)).toEqual(['user-1', { vid: beacon.vid, sid: beacon.sid, path: '/app/dashboard', platform: 'android' }]);
  });

  it('ignores superadmins, act-as sessions and bad bodies', async () => {
    expect(await post('/api/t/active', hb, { ...json, authorization: 'Bearer admin-1:super' })).toBe(204);
    expect(await post('/api/t/active', hb, { ...json, authorization: 'Bearer user-2:actas' })).toBe(204);
    expect(await post('/api/t/active', '{"vid":"x"}', { ...json, authorization: 'Bearer user-3' })).toBe(204);
    expect(calls.heartbeat).toHaveLength(0);
  });
});
