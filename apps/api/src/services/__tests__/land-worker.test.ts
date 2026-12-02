import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import express from 'express';
import { createLandWorkerApp, SECRET_HEADER, type LandImpl } from '../land-worker-app';
import { remoteLandClient } from '../land-worker-client';
import { LandRecordsError, __testing } from '../tn-land-records.service';
import { logger } from '../../logger';

// build-docs/features/land-worker.md - acceptance criteria AC1..AC6.

const SECRET = 'x'.repeat(40);
const MOBILE = '9876543210';
const PDF = Buffer.from('%PDF-1.4 land record fixture \u0000ÿ bytes');

const fake = {
  prepareLandRecords: () => undefined,
  startLandSession: async (_u: string, service: string) => ({ sessionId: 's1', service, title: 'View Patta', gate: 'otp', form: 'rural', districts: [{ value: '01', label: 'Ariyalur' }] }),
  selectLandField: async () => { throw new LandRecordsError(404, 'This Land Records session has expired - start again.'); },
  loadSubdivisions: async () => ({ next: null, options: [] }),
  sendLandOtp: async () => ({ message: 'OTP sent' }),
  verifyLandOtp: async () => { throw new LandRecordsError(400, 'Invalid otp', 'OTP_REJECTED'); },
  refreshLandCaptcha: async () => { throw new Error('internal page.evaluate detail'); },
  submitLandCaptcha: async () => ({ status: 'retry', captchaImage: 'data:image/png;base64,AA', reason: 'Incorrect Value' }),
  landSessionPdf: () => ({ pdf: PDF, filename: 'patta.pdf', label: 'Patta', summary: { Village: 'X' }, service: 'patta', result: { title: 'Patta', fields: [], sections: [], text: '', hasPdf: true } }),
  landSessionService: () => 'app-status',
  endLandSession: async () => undefined,
} as unknown as LandImpl;

let server: Server;
let url: string;

beforeAll(async () => {
  server = createLandWorkerApp(fake, SECRET).listen(0);
  await new Promise((r) => server.once('listening', r));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

const post = (fn: string, headers: Record<string, string> = {}) =>
  fetch(`${url}/land/${fn}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ args: [] }) });

describe('AC4 - the worker refuses callers without the secret', () => {
  it('no secret -> 401', async () => { expect((await post('startLandSession')).status).toBe(401); });
  it('wrong secret -> 401', async () => { expect((await post('startLandSession', { [SECRET_HEADER]: 'y'.repeat(40) })).status).toBe(401); });
  it('will not start with a short secret', () => { expect(() => createLandWorkerApp(fake, 'short')).toThrow(/at least 32/); });
  it('only the listed service calls are reachable', async () => {
    expect((await post('warmLandBrowser', { [SECRET_HEADER]: SECRET })).status).toBe(404);
    expect((await post('__testing', { [SECRET_HEADER]: SECRET })).status).toBe(404);
  });
  it('health needs no secret and reveals nothing', async () => {
    expect(await (await fetch(`${url}/health`)).json()).toEqual({ ok: true });
  });
});

describe('AC5 - the API gets the same answers and errors through the worker', () => {
  const client = () => remoteLandClient(url, SECRET);
  it('returns the service value', async () => {
    const out = await client().startLandSession('u1', 'patta');
    expect(out).toMatchObject({ sessionId: 's1', districts: [{ value: '01', label: 'Ariyalur' }] });
  });
  it('keeps status + code of service errors (404 expired drives the screen revive)', async () => {
    await expect(client().selectLandField('s1', 'u1', 'district', '01')).rejects.toMatchObject({ status: 404, code: 'LAND_RECORDS' });
    await expect(client().verifyLandOtp('s1', 'u1', '123456')).rejects.toMatchObject({ status: 400, code: 'OTP_REJECTED', message: 'Invalid otp' });
  });
  it('hides internal error text', async () => {
    await expect(client().refreshLandCaptcha('s1', 'u1')).rejects.toMatchObject({ status: 500, message: expect.not.stringContaining('page.evaluate') });
  });
  it('carries the PDF byte for byte', async () => {
    const out = await client().landSessionPdf('s1', 'u1');
    expect(Buffer.compare(out.pdf, PDF)).toBe(0);
    expect(out.filename).toBe('patta.pdf');
  });
  it('sync service calls become async values', async () => {
    expect(await client().landSessionService('s1', 'u1')).toBe('app-status');
    await expect(client().endLandSession('s1', 'u1')).resolves.toBeNull();
  });
});

describe('AC1 - a dead or hung worker answers 503 instead of hanging the API', () => {
  it('worker not running -> 503 LAND_WORKER_UNAVAILABLE', async () => {
    const dead = remoteLandClient('http://127.0.0.1:9', SECRET);
    await expect(dead.startLandSession('u1', 'patta')).rejects.toMatchObject({ status: 503, code: 'LAND_WORKER_UNAVAILABLE' });
  });
  it('worker hangs -> 503 after the timeout', async () => {
    const hung = express().post('/land/:fn', () => { /* never answers */ }).listen(0);
    await new Promise((r) => hung.once('listening', r));
    const c = remoteLandClient(`http://127.0.0.1:${(hung.address() as AddressInfo).port}`, SECRET, 300);
    await expect(c.startLandSession('u1', 'patta')).rejects.toMatchObject({ status: 503 });
    hung.closeAllConnections();
    hung.close();
  });
  it('API without the secret -> 503, no call made', async () => {
    await expect(remoteLandClient(url, 'short').startLandSession('u1', 'patta')).rejects.toMatchObject({ status: 503 });
  });
  it('warming never throws', async () => {
    await expect(remoteLandClient('http://127.0.0.1:9', SECRET).prepareLandRecords()).resolves.toBeUndefined();
  });
});

describe('AC6 - worker logs carry call, timing and outcome, never the arguments', () => {
  it('no mobile number in any log line', async () => {
    const info = vi.spyOn(logger, 'info');
    const warn = vi.spyOn(logger, 'warn');
    const c = remoteLandClient(url, SECRET);
    await c.sendLandOtp('s1', 'u1', MOBILE, { surveyNo: '12' });
    await c.verifyLandOtp('s1', 'u1', '654321').catch(() => {});
    const lines = [...info.mock.calls, ...warn.mock.calls].map((a) => JSON.stringify(a));
    expect(lines.some((l) => l.includes('"outcome":"ok"') && l.includes('"ms"'))).toBe(true);
    expect(lines.some((l) => l.includes('"outcome":"portal_rejected"'))).toBe(true);
    expect(lines.join('\n')).not.toContain(MOBILE);
    expect(lines.join('\n')).not.toContain('654321');
    info.mockRestore();
    warn.mockRestore();
  });
});

describe('search cap (memory guard)', () => {
  it('refuses a new search at LAND_MAX_SESSIONS (default 4)', () => {
    expect(__testing.atCapacity(3)).toBe(false);
    expect(__testing.atCapacity(4)).toBe(true);
  });
});
