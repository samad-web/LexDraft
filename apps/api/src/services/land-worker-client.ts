import { env } from '../env';
import { logger } from '../logger';
import * as local from './tn-land-records.service';
import { LandRecordsError } from './tn-land-records.service';
import { MIN_SECRET_LENGTH, SECRET_HEADER, type LandCall, type LandImpl } from './land-worker-app';

// The API's handle on Land Records: the land worker when LAND_WORKER_URL is
// set (prod), otherwise the service in this process (local dev, tests).
// Same functions and errors either way, all async.

type Async<F> = F extends (...a: infer A) => infer R ? (...a: A) => Promise<Awaited<R>> : never;
export type LandClient = { [K in LandCall]: Async<LandImpl[K]> };

/** Longest a step may take: opening a service retries the site up to 3 times. */
const CALL_TIMEOUT_MS = 180_000;

const unavailable = () => new LandRecordsError(503, 'Land Records is restarting - try again in a minute.', 'LAND_WORKER_UNAVAILABLE');

export function remoteLandClient(baseUrl: string, secret: string, timeoutMs = CALL_TIMEOUT_MS): LandClient {
  const call = async (fn: LandCall, args: unknown[]): Promise<unknown> => {
    if (secret.length < MIN_SECRET_LENGTH) {
      logger.error('LAND_WORKER_SECRET missing or too short - Land Records is off');
      throw unavailable();
    }
    let res: Response;
    try {
      res = await fetch(`${baseUrl.replace(/\/$/, '')}/land/${fn}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', [SECRET_HEADER]: secret },
        body: JSON.stringify({ args }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      logger.warn({ fn, err: String(err) }, 'land worker unreachable');
      throw unavailable();
    }
    const body = (await res.json().catch(() => null)) as { value?: unknown; error?: { status: number; message: string; code: string } } | null;
    if (res.ok && body && 'value' in body) return body.value;
    if (body?.error) throw new LandRecordsError(body.error.status, body.error.message, body.error.code);
    throw unavailable();
  };
  const c = (fn: LandCall) => (...args: unknown[]) => call(fn, args);
  return {
    // Warming is best-effort - the screen must not fail because of it.
    prepareLandRecords: () => call('prepareLandRecords', []).then(() => undefined, () => undefined),
    startLandSession: c('startLandSession'),
    selectLandField: c('selectLandField'),
    loadSubdivisions: c('loadSubdivisions'),
    sendLandOtp: c('sendLandOtp'),
    verifyLandOtp: c('verifyLandOtp'),
    refreshLandCaptcha: c('refreshLandCaptcha'),
    submitLandCaptcha: c('submitLandCaptcha'),
    landSessionPdf: async (...args) => {
      const v = (await call('landSessionPdf', args)) as Omit<ReturnType<LandImpl['landSessionPdf']>, 'pdf'> & { pdf: string };
      return { ...v, pdf: Buffer.from(v.pdf, 'base64') };
    },
    landSessionService: c('landSessionService'),
    endLandSession: c('endLandSession'),
  } as LandClient;
}

const inProcess: LandClient = {
  prepareLandRecords: async () => local.prepareLandRecords(),
  startLandSession: local.startLandSession,
  selectLandField: local.selectLandField,
  loadSubdivisions: local.loadSubdivisions,
  sendLandOtp: local.sendLandOtp,
  verifyLandOtp: local.verifyLandOtp,
  refreshLandCaptcha: local.refreshLandCaptcha,
  submitLandCaptcha: local.submitLandCaptcha,
  landSessionPdf: async (...a) => local.landSessionPdf(...a),
  landSessionService: async (...a) => local.landSessionService(...a),
  endLandSession: local.endLandSession,
};

export const usesLandWorker = env.LAND_WORKER_URL.length > 0;
export const land: LandClient = usesLandWorker ? remoteLandClient(env.LAND_WORKER_URL, env.LAND_WORKER_SECRET) : inProcess;
