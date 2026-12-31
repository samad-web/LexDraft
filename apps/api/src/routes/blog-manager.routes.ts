import express, { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import type { BlogStaffMe } from '@lexdraft/types';
import { env } from '../env';
import { FORM_MAX_BYTES, ReplyInput, SLUG } from '../lib/guide-input';
import { jsonOnly } from '../middleware/jsonOnly';
import { blogManagerLimiter, blogSignInLimiter } from '../middleware/rateLimit';
import { blogInbox, parseBefore } from '../services/blog/inbox.service';
import { blogNumbers } from '../services/blog/numbers.service';
import { NewPassword, SESSION_HOURS, blogStaff } from '../services/blog/staff.service';
import { isUuid } from '../services/tenant';

/**
 * The blog manager app's API (build-docs/features/blog-manager.md). Its own
 * accounts and its own session cookie: an Authorization header is never read
 * here, so no DifAi, sales or admin token opens it. Everything below the
 * session check needs a blog manager.
 */
export const blogManagerRouter: Router = Router();

export const BLOG_COOKIE = 'difai_blog';
const COOKIE = { httpOnly: true, secure: env.isProd, sameSite: 'strict', path: '/api/blog-manager' } as const;

function cookieOf(req: Request): string | undefined {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === BLOG_COOKIE) return v.join('=');
  }
  return undefined;
}

type Handler = (req: Request, res: Response) => Promise<void>;
const run = (h: Handler) => (req: Request, res: Response, next: NextFunction): void => { h(req, res).catch(next); };
const me = (res: Response): BlogStaffMe => res.locals.blogStaff as BlogStaffMe;

blogManagerRouter.use(blogManagerLimiter, jsonOnly, express.json({ limit: FORM_MAX_BYTES }), (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

// ---- before sign-in ----------------------------------------------------------

const SetPassword = z.object({ token: z.string().min(1).max(200), password: NewPassword });
const SignIn = z.object({ email: z.string().trim().email('Enter your email address.').max(254), password: z.string().min(1, 'Enter your password.').max(200) });
const Verify = z.object({ challengeId: z.string().uuid(), code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code.') });

blogManagerRouter.post('/set-password', blogSignInLimiter, run(async (req, res) => {
  const b = SetPassword.parse(req.body);
  await blogStaff.setPassword(b.token, b.password);
  res.json({ ok: true });
}));

blogManagerRouter.post('/sign-in', blogSignInLimiter, run(async (req, res) => {
  const b = SignIn.parse(req.body);
  res.json(await blogStaff.startSignIn(b.email, b.password));
}));

blogManagerRouter.post('/sign-in/verify', blogSignInLimiter, run(async (req, res) => {
  const b = Verify.parse(req.body);
  const out = await blogStaff.finishSignIn(b.challengeId, b.code);
  res.cookie(BLOG_COOKIE, out.token, { ...COOKIE, maxAge: SESSION_HOURS * 3_600_000 });
  res.json(out.me);
}));

blogManagerRouter.post('/sign-out', run(async (req, res) => {
  res.clearCookie(BLOG_COOKIE, COOKIE);
  const staff = await blogStaff.bySession(cookieOf(req));
  if (staff) await blogStaff.signOut(staff.id);
  res.json({ ok: true });
}));

// ---- the session check: everything after this line needs it ---------------------

blogManagerRouter.use((req: Request, res: Response, next: NextFunction) => {
  blogStaff.bySession(cookieOf(req)).then((staff) => {
    if (!staff) {
      res.status(401).json({ error: 'Sign in to DifAi Blogs.', code: 'blog_signed_out' });
      return;
    }
    res.locals.blogStaff = staff;
    next();
  }).catch(next);
});

const notFound = (res: Response): void => { res.status(404).json({ error: 'Not found', code: 'not_found' }); };
blogManagerRouter.param('id', (_req, res, next, id: string) => { if (isUuid(id)) next(); else notFound(res); });
blogManagerRouter.param('slug', (_req, res, next, slug: string) => { if (SLUG.test(slug)) next(); else notFound(res); });

const Days = z.object({ days: z.enum(['7', '30', '90']).default('30').transform(Number) });
const STATUS = z.enum(['pending', 'approved', 'rejected']);
const Inbox = z.object({
  type: z.enum(['comment', 'response']).optional(),
  status: STATUS.optional(),
  slug: z.string().regex(SLUG).optional(),
  before: z.string().max(100).transform((v, ctx) => {
    const b = parseBefore(v);
    if (b) return b;
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Use a time, or the "next" of the page before.' });
    return z.NEVER;
  }).optional(),
});
/** `?status=` (nothing chosen) means no filter. */
const query = (req: Request) => Object.fromEntries(Object.entries(req.query).filter(([, v]) => v !== ''));

blogManagerRouter.get('/me', (_req, res) => { res.json(me(res)); });
blogManagerRouter.get('/overview', run(async (req, res) => { res.json(await blogNumbers.overview(Days.parse(query(req)).days)); }));
blogManagerRouter.get('/guides/:slug', run(async (req, res) => {
  res.json(await blogNumbers.guide(String(req.params.slug), Days.parse(query(req)).days));
}));
blogManagerRouter.get('/inbox', run(async (req, res) => { res.json(await blogInbox.list(Inbox.parse(query(req)))); }));

blogManagerRouter.post('/comments/:id/decision', run(async (req, res) => {
  const { status } = z.object({ status: STATUS }).parse(req.body);
  res.json(await blogInbox.decide(String(req.params.id), status, me(res).id));
}));
blogManagerRouter.post('/comments/:id/reply', run(async (req, res) => {
  const { body } = ReplyInput.parse(req.body);
  res.status(201).json(await blogInbox.reply(String(req.params.id), body, me(res).id));
}));
blogManagerRouter.post('/responses/:id/done', run(async (req, res) => {
  const { done } = z.object({ done: z.boolean() }).parse(req.body);
  res.json(await blogInbox.setDone(String(req.params.id), done, me(res).id));
}));

blogManagerRouter.post('/comments/:id/delete', run(async (req, res) => { await blogInbox.remove('comment', String(req.params.id)); res.json({ ok: true }); }));
blogManagerRouter.post('/responses/:id/delete', run(async (req, res) => { await blogInbox.remove('response', String(req.params.id)); res.json({ ok: true }); }));
blogManagerRouter.post('/replies/:id/delete', run(async (req, res) => { res.json(await blogInbox.removeReply(String(req.params.id))); }));

// Never on to the DifAi routes behind this mount.
blogManagerRouter.use((_req, res) => { notFound(res); });
