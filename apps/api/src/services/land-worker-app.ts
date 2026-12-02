import express, { type Express } from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import { logger } from '../logger';
import { HttpError } from '../lib/errors';
import type * as Land from './tn-land-records.service';

// =============================================================================
// Land Records worker (build-docs/features/land-worker.md)
//
// The browser that drives the government site runs in its own container, so a
// hung or memory-hungry Chromium can never take the API down, and API deploys
// no longer end open searches. The API calls the service functions below over
// the internal network (POST /land/:fn {args}); auth, firm checks and filing
// stay in the API.
// =============================================================================

/** Service functions the API may call - nothing else is reachable. */
export const LAND_CALLS = [
  'prepareLandRecords', 'startLandSession', 'selectLandField', 'loadSubdivisions',
  'sendLandOtp', 'verifyLandOtp', 'refreshLandCaptcha', 'submitLandCaptcha',
  'landSessionPdf', 'landSessionService', 'endLandSession',
] as const;
export type LandCall = (typeof LAND_CALLS)[number];
export type LandImpl = Pick<typeof Land, LandCall>;

export const SECRET_HEADER = 'x-land-worker-secret';
export const MIN_SECRET_LENGTH = 32;

const digest = (v: string): Buffer => createHash('sha256').update(v).digest();
export function secretMatches(given: unknown, secret: string): boolean {
  return typeof given === 'string' && timingSafeEqual(digest(given), digest(secret));
}

/** Outcome for the log line - never the arguments (mobile numbers, survey numbers). */
function outcome(status: number, code: string): string {
  if (status === 502 || status === 504) return 'portal_down';
  if (status >= 500) return 'worker_error';
  if (code === 'OTP_REJECTED' || code === 'CAPTCHA_REJECTED') return 'portal_rejected';
  return 'refused';
}

export function createLandWorkerApp(impl: LandImpl, secret: string): Express {
  if (secret.length < MIN_SECRET_LENGTH) throw new Error(`LAND_WORKER_SECRET must be at least ${MIN_SECRET_LENGTH} characters`);
  const calls = new Set<string>(LAND_CALLS);
  const app = express();
  app.disable('x-powered-by');
  app.get('/health', (_req, res) => { res.json({ ok: true }); });
  app.use((req, res, next) => {
    if (!secretMatches(req.headers[SECRET_HEADER], secret)) { res.status(401).json({ error: { status: 401, message: 'Not allowed', code: 'LAND_WORKER_AUTH' } }); return; }
    next();
  });
  app.use(express.json({ limit: '64kb' }));
  app.post('/land/:fn', async (req, res) => {
    const fn = req.params.fn;
    const args = (req.body as { args?: unknown })?.args;
    if (!calls.has(fn) || !Array.isArray(args)) { res.status(404).json({ error: { status: 404, message: 'Unknown call', code: 'LAND_WORKER_CALL' } }); return; }
    const started = Date.now();
    try {
      let value: unknown = await (impl[fn as LandCall] as (...a: unknown[]) => unknown)(...args);
      // The filed PDF travels as base64 (Buffer has no compact JSON form).
      if (fn === 'landSessionPdf') {
        const v = value as ReturnType<LandImpl['landSessionPdf']>;
        value = { ...v, pdf: v.pdf.toString('base64') };
      }
      logger.info({ fn, ms: Date.now() - started, outcome: 'ok' }, 'land-worker call');
      res.json({ value: value ?? null });
    } catch (err) {
      const http = err instanceof HttpError ? err : null;
      const status = http?.status ?? 500;
      const code = http?.code ?? 'LAND_WORKER_ERROR';
      const message = http?.expose ? http.message : 'Land Records ran into a problem - try again.';
      logger[status >= 500 ? 'warn' : 'info']({ fn, ms: Date.now() - started, outcome: outcome(status, code), code, ...(http ? {} : { err }) }, 'land-worker call failed');
      res.status(status).json({ error: { status, message, code } });
    }
  });
  return app;
}
