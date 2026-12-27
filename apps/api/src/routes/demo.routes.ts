import { Router } from 'express';
import { z } from 'zod';
import { env } from '../env';
import { logger } from '../logger';
import { shareOpenLimiter, signUpLimiter } from '../middleware/rateLimit';
import { demoBookingService } from '../services/demo-booking.service';
import { normalizePhone } from '../services/phone-otp.service';

// DifAi's own demo booking page (owner 2026-12-27). Public: status, free
// slots and booking; the Google consent screen returns to /google-callback.
export const demoRouter: Router = Router();

const Book = z.object({
  start: z.string().datetime(),
  name: z.string().trim().min(1, 'Enter your name').max(120),
  email: z.string().trim().email('Enter a valid email').max(254),
  phone: z.string().max(40).optional().transform((v, ctx) => {
    if (!v || !v.trim()) return undefined;
    try { return normalizePhone(v); } catch {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Enter a 10-digit Indian mobile number.' });
      return z.NEVER;
    }
  }),
  firmName: z.string().trim().max(160).optional(),
  notes: z.string().trim().max(1000).optional(),
}).strict();

demoRouter.get('/status', async (_req, res, next) => {
  try { res.json(await demoBookingService.publicStatus()); } catch (err) { next(err); }
});

demoRouter.get('/slots', shareOpenLimiter, async (_req, res, next) => {
  try { res.json(await demoBookingService.slots()); } catch (err) { next(err); }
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
