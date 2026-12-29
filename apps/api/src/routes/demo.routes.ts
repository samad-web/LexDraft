import { Router } from 'express';
import { z } from 'zod';
import { env } from '../env';
import { logger } from '../logger';
import { otpSendLimiter, shareOpenLimiter, signInLimiter, signUpLimiter } from '../middleware/rateLimit';
import { demoBookingService } from '../services/demo-booking.service';
import { normalizePhone } from '../services/phone-otp.service';
import { cleanCameFrom } from '../lib/came-from';

// DifAi's own demo booking form (owner 2026-12-27, modelled on NUSI's).
// Public: status, free times, verify the WhatsApp number, book. The Google
// consent screen (admin connecting the calendar) returns to /google-callback.
export const demoRouter: Router = Router();

const phoneField = z.string().max(40).transform((v, ctx) => {
  try { return normalizePhone(v); } catch {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Enter a 10-digit Indian mobile number.' });
    return z.NEVER;
  }
});
const VerifyStart = z.object({
  phone: phoneField,
  email: z.string().trim().email().max(254).optional(),
}).strict();
const VerifyCheck = z.object({
  challengeId: z.string().uuid(),
  code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code.'),
}).strict();
const words = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;
const Book = z.object({
  start: z.string().datetime(),
  verifyToken: z.string().min(10).max(2000),
  name: z.string().trim().min(1, 'Enter your name').max(120),
  email: z.string().trim().email('Enter a valid email').max(254),
  city: z.string().trim().max(80).optional(),
  practiceSize: z.enum(['solo', 'small', 'large']).optional(),
  isAdvocate: z.boolean().optional(),
  purpose: z.string().trim().max(1000).refine((t) => words(t) >= 10, 'Tell us a little more: at least 10 words.'),
  // Where the booker first came from (came-from.md); malformed is dropped, never refused.
  cameFrom: z.unknown().optional().transform((v) => cleanCameFrom(v) ?? undefined),
}).strict();

demoRouter.get('/status', async (_req, res, next) => {
  try { res.json(await demoBookingService.publicStatus()); } catch (err) { next(err); }
});

demoRouter.get('/slots', shareOpenLimiter, async (_req, res, next) => {
  try { res.json(await demoBookingService.slots()); } catch (err) { next(err); }
});

demoRouter.post('/verify/start', otpSendLimiter, async (req, res, next) => {
  try {
    const body = VerifyStart.parse(req.body);
    res.json(await demoBookingService.startVerify({ ...body, ip: req.ip ?? null }));
  } catch (err) { next(err); }
});

demoRouter.post('/verify/check', signInLimiter, async (req, res, next) => {
  try { res.json(await demoBookingService.checkVerify(VerifyCheck.parse(req.body))); } catch (err) { next(err); }
});

demoRouter.post('/book', signUpLimiter, async (req, res, next) => {
  try {
    const body = Book.parse(req.body);
    res.status(201).json(await demoBookingService.book(body, { ipAddress: req.ip ?? null, userAgent: req.get('user-agent') ?? null }));
  } catch (err) { next(err); }
});

demoRouter.get('/google-callback', async (req, res) => {
  const back = `${env.webPublicBaseUrl.replace(/\/$/, '')}/admin/demo-requests`;
  try {
    if (typeof req.query.error === 'string') throw new Error(req.query.error === 'access_denied' ? 'You cancelled on the Google screen.' : req.query.error);
    const code = String(req.query.code ?? '');
    const state = String(req.query.state ?? '');
    if (!code || !state) throw new Error('Google did not send a code back.');
    await demoBookingService.finishConnect(code, state);
    res.redirect(303, `${back}?calendar=connected`);
  } catch (err) {
    logger.warn({ err }, 'demo calendar connect failed');
    res.redirect(303, `${back}?calendar=error&reason=${encodeURIComponent((err as Error).message.slice(0, 160))}`);
  }
});
