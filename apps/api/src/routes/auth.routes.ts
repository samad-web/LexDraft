import { Router, type Request } from 'express';
import { z } from 'zod';
import { authService } from '../services/auth.service';
import { firmEnquiriesService } from '../services/firm-enquiries.service';
import { demoRequestsService } from '../services/demo-requests.service';
import { requireAuth } from '../middleware/auth';
import { otpSendLimiter, signInLimiter, signUpLimiter } from '../middleware/rateLimit';
import { env } from '../env';
import { ForbiddenError } from '../lib/errors';
import { strongPassword } from '../lib/password';
import { normalizePhone, phoneOtpService } from '../services/phone-otp.service';
import { cleanCameFrom } from '../lib/came-from';
import { setPasswordFromInvite } from '../services/sales-team/staff.service';

/** IP + user agent stored with the sign-up consent record. */
const consentMeta = (req: Request) => ({
  ip: req.ip ?? null, userAgent: req.get('user-agent')?.slice(0, 512) ?? null,
});
/** "Send me set-up tips on WhatsApp" (whatsapp-nurture-v2.md). The web forms
 *  no longer show the box (owner 2026-12-25); when an API client or an older
 *  app build sends true, consent_log 'whatsapp_updates' v1 is recorded. */
const whatsappUpdates = z.boolean().optional();

/** First visit's source from the browser; malformed parts are dropped, never refused. */
const cameFrom = z.unknown().optional().transform((v) => cleanCameFrom(v) ?? undefined);

/** Optional contact phone: blank, or an Indian (+91) mobile number. */
const optionalIndianPhone = z.string().max(40).optional().transform((v, ctx) => {
  if (!v || !v.trim()) return undefined;
  try {
    return normalizePhone(v);
  } catch {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Only Indian (+91) mobile numbers are supported.' });
    return z.NEVER;
  }
});

const SignIn = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(128),
}).strict();
const SignUp = z.object({
  acceptTerms: z.literal(true, { errorMap: () => ({ message: 'Agree to the Terms of Service and Privacy Policy to continue.' }) }),
  email: z.string().email().max(254),
  // Min 8 retained for backwards-compat with existing accounts. Max 128
  // blocks bcrypt-truncation-at-72 attacks and stops memory-exhaustion
  // via gigabyte-long passwords.
  password: strongPassword,
  name: z.string().min(1).max(200),
  role: z.enum(['solo', 'student', 'group', 'firm']),
  firm: z.string().max(200).optional(),
  enrolment: z.string().max(80).optional(),
  primaryCourt: z.string().max(160).optional(),
  practiceAreas: z.string().max(280).optional(),
  /** What landed the user on the form. Determines the firm's plan_status:
   *   - 'trial' (default) → firm.status='trial', trial_ends_at=now()+14d
   *   - 'paid'            → firm.status='active', no trial clock
   *   - 'demo'            → firm.status='trial' + is_demo=true; same 14d clock
   *                         but the UI surfaces a Demo badge and pruning is
   *                         eligible on these tenants.
   * Existing clients that omit it default to 'trial' so behaviour matches
   * the new self-serve funnel without breaking any current caller. */
  intent: z.enum(['trial', 'paid', 'demo']).optional(),
  /** Recorded only (billing_events); old app builds still send free/solo/practice. */
  plan: z.enum(['free', 'advocate', 'chambers', 'law_firm']).optional(),
  billingCycle: z.enum(['monthly', 'annual']).optional(),
  cameFrom,
  whatsappUpdates,
}).strict();

const GoogleSignIn = z.object({
  credential: z.string().min(20).max(4096),
  /** 'signup' (the sign-up page's Google button): an existing account is
   *  refused with 409 instead of being signed in or linked. */
  intent: z.enum(['signin', 'signup']).optional(),
}).strict();
const SignupOtpStart = z.object({
  signupToken: z.string().min(20).max(4096),
  phone: z.string().min(8).max(24),
}).strict();
const SignupOtpVerify = z.object({
  signupToken: z.string().min(20).max(4096),
  challengeId: z.string().uuid(),
  code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code'),
}).strict();
const GoogleSignUp = z.object({
  acceptTerms: z.literal(true, { errorMap: () => ({ message: 'Agree to the Terms of Service and Privacy Policy to continue.' }) }),
  signupToken: z.string().min(20).max(4096),
  /** Optional (owner 2026-12-23: "continue with Google should not ask a
   *  password"). Without one the account signs in with Google; a password can
   *  be set later with Forgot password (WhatsApp code). */
  password: strongPassword.optional(),
  name: z.string().min(1).max(200).optional(),
  role: z.enum(['solo', 'student', 'group', 'firm']),
  firm: z.string().max(200).optional(),
  enrolment: z.string().max(80).optional(),
  primaryCourt: z.string().max(160).optional(),
  practiceAreas: z.string().max(280).optional(),
  city: z.string().max(120).optional(),
  state: z.string().max(80).optional(),
  college: z.string().max(200).optional(),
  studyYear: z.string().max(40).optional(),
  teamSize: z.string().max(40).optional(),
  intent: z.enum(['trial', 'paid', 'demo']).optional(),
  plan: z.enum(['free', 'advocate', 'chambers', 'law_firm']).optional(),
  billingCycle: z.enum(['monthly', 'annual']).optional(),
  cameFrom,
  whatsappUpdates,
}).strict();

const FirmEnquiry = z.object({
  name:          z.string().min(1).max(120),
  email:         z.string().email().max(254),
  phone:         optionalIndianPhone,
  firmName:      z.string().min(1).max(160),
  firmSize:      z.enum(['9-25', '26-50', '51-100', '100+']),
  primaryCourt:  z.string().max(160).optional(),
  practiceAreas: z.string().max(280).optional(),
  message:       z.string().max(2000).optional(),
});

const DemoRequest = z.object({
  name:          z.string().min(1).max(120),
  email:         z.string().email().max(254),
  firmName:      z.string().max(160).optional(),
  phone:         optionalIndianPhone,
  preferredTime: z.string().max(120).optional(),
  message:       z.string().max(2000).optional(),
  demoType:      z.enum(['contact', 'schedule']),
});

export const authRouter: Router = Router();

authRouter.post('/sign-in', signInLimiter, async (req, res, next) => {
  try {
    // Email + password is the main way in; Google (POST /google) sits
    // alongside it. PASSWORD_SIGNIN=false turns this off.
    if (!env.passwordSigninEnabled) {
      throw new ForbiddenError('Sign in with Google.', { code: 'password_signin_disabled' });
    }
    const body = SignIn.parse(req.body);
    res.json(await authService.signIn(body));
  } catch (err) {
    next(err);
  }
});

authRouter.post('/sign-up', signUpLimiter, async (req, res, next) => {
  try {
    // New accounts come in through Google + WhatsApp OTP (below). Existing
    // password users still sign in at /sign-in.
    if (!env.passwordSignupEnabled) {
      throw new ForbiddenError('Create your account with Google.', { code: 'password_signup_disabled' });
    }
    const body = SignUp.parse(req.body);
    res.status(201).json(await authService.signUp(body, consentMeta(req)));
  } catch (err) {
    next(err);
  }
});

// Superadmin console sign-in (/admin): username + password, no Google. Only
// superadmin accounts get through; everyone else gets the same 401.
const AdminSignIn = z.object({
  username: z.string().min(1).max(254),
  password: z.string().min(1).max(128),
}).strict();
authRouter.post('/admin/sign-in', signInLimiter, async (req, res, next) => {
  try {
    const body = AdminSignIn.parse(req.body);
    res.json(await authService.adminSignIn(body.username, body.password));
  } catch (err) {
    next(err);
  }
});

// Sales dashboard sign-in (/sales/login, sales-team.md): sales staff and
// superadmins only; everyone else gets the same 401 as a wrong password.
const SalesSignIn = z.object({
  email: z.string().min(1).max(254),
  password: z.string().min(1).max(128),
}).strict();
authRouter.post('/sales/sign-in', signInLimiter, async (req, res, next) => {
  try {
    const body = SalesSignIn.parse(req.body);
    res.json(await authService.salesSignIn(body.email, body.password));
  } catch (err) {
    next(err);
  }
});

// Sales staff set their password from the invite link (one use, 48 hours).
// Forgot password later: POST /password/forgot + /password/reset (email code).
const SalesSetPassword = z.object({
  token: z.string().min(20).max(2000),
  password: strongPassword,
}).strict();
authRouter.post('/sales/set-password', signInLimiter, async (req, res, next) => {
  try {
    const body = SalesSetPassword.parse(req.body);
    res.json(await setPasswordFromInvite(body.token, body.password));
  } catch (err) {
    next(err);
  }
});

// Google sign-in. Existing account -> same response shape as /sign-in.
// Unknown Google account -> { signupRequired, signupToken, profile }; the
// client then verifies a WhatsApp number and calls /google/sign-up.
authRouter.post('/google', signInLimiter, async (req, res, next) => {
  try {
    const body = GoogleSignIn.parse(req.body);
    res.json(await authService.googleSignIn(body.credential, body.intent ?? 'signin'));
  } catch (err) {
    next(err);
  }
});

// Sign in with Apple (iPhone app). Existing accounts only: same response shape
// as /sign-in; an unknown Apple ID gets 404 apple_account_not_found and no
// sign-up (accounts are created and paid for on the website).
const AppleSignIn = z.object({
  identityToken: z.string().min(20).max(8192),
  /** Raw nonce (required); the app sent its SHA-256 (hex) to Apple. */
  nonce: z.string().min(16).max(256),
  /** One-time authorization code from the same Apple sheet: swapped for the
   *  refresh token that account deletion revokes (App Store 5.1.1(v)). */
  authorizationCode: z.string().min(1).max(4096).optional(),
}).strict();
authRouter.post('/apple', signInLimiter, async (req, res, next) => {
  try {
    const body = AppleSignIn.parse(req.body);
    res.json(await authService.appleSignIn(body.identityToken, body.nonce, body.authorizationCode));
  } catch (err) {
    next(err);
  }
});

// Link an Apple ID to the signed-in account (after a password sign-in in the app).
authRouter.post('/apple/connect', requireAuth, signInLimiter, async (req, res, next) => {
  try {
    const body = AppleSignIn.parse(req.body);
    res.json(await authService.connectApple(req.user!.id, body.identityToken, body.nonce, body.authorizationCode));
  } catch (err) {
    next(err);
  }
});

authRouter.post('/signup/otp/send', otpSendLimiter, async (req, res, next) => {
  try {
    const body = SignupOtpStart.parse(req.body);
    res.json(await authService.startSignupOtp({ ...body, ip: req.ip ?? null }));
  } catch (err) {
    next(err);
  }
});

/** Has the WhatsApp code reached the phone? The code screen asks every few
 *  seconds and says so when WhatsApp could not deliver it (owner 2026-12-25).
 *  The challenge id is a random uuid only its own screen knows. */
authRouter.get('/phone-code/:challengeId/delivery', async (req, res, next) => {
  try {
    const id = z.string().uuid().safeParse(req.params.challengeId);
    if (!id.success) { res.json({ status: 'pending' }); return; }
    res.json({ status: await phoneOtpService.delivery(id.data) });
  } catch (err) { next(err); }
});

authRouter.post('/signup/otp/verify', signInLimiter, async (req, res, next) => {
  try {
    const body = SignupOtpVerify.parse(req.body);
    res.json(await authService.verifySignupOtp(body));
  } catch (err) {
    next(err);
  }
});

// New accounts are Google only (signup-hardening.md): the email + password
// sign-up form (/signup/email/*) was removed. Existing password users keep
// signing in at /sign-in and can connect Google below.
const GoogleConnect = z.object({ credential: z.string().min(20).max(4096) }).strict();
// Sign-up form (restored 2026-11-17, owner): name, email, WhatsApp number ->
// code on WhatsApp; then the code + password create the account (unpaid; plan
// and payment on /onboarding).
const EmailSignupStart = z.object({
  name: z.string().trim().min(1, 'Enter your name').max(200),
  email: z.string().email('Enter a valid email').max(254),
  phone: z.string().min(8).max(24),
}).strict();
const EmailSignupComplete = z.object({
  signupToken: z.string().min(20).max(4096),
  challengeId: z.string().uuid(),
  code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code'),
  password: strongPassword,
  acceptTerms: z.literal(true, { errorMap: () => ({ message: 'Agree to the Terms of Service and Privacy Policy to continue.' }) }),
  cameFrom,
  whatsappUpdates,
}).strict();

authRouter.post('/signup/email/start', otpSendLimiter, async (req, res, next) => {
  try {
    const body = EmailSignupStart.parse(req.body);
    res.json(await authService.startEmailSignup({ ...body, ip: req.ip ?? null }));
  } catch (err) {
    next(err);
  }
});

authRouter.post('/signup/email/complete', signUpLimiter, async (req, res, next) => {
  try {
    const body = EmailSignupComplete.parse(req.body);
    res.status(201).json(await authService.completeEmailSignup(body, consentMeta(req)));
  } catch (err) {
    next(err);
  }
});

authRouter.post('/google/connect', requireAuth, signInLimiter, async (req, res, next) => {
  try {
    const body = GoogleConnect.parse(req.body);
    res.json(await authService.connectGoogle(req.user!.id, body.credential));
  } catch (err) {
    next(err);
  }
});

authRouter.post('/google/sign-up', signUpLimiter, async (req, res, next) => {
  try {
    const body = GoogleSignUp.parse(req.body);
    res.status(201).json(await authService.googleSignUp(body, consentMeta(req)));
  } catch (err) {
    next(err);
  }
});

// Firm-tier prospects skip self-serve sign-up entirely (see AuthView). This
// endpoint captures their contact details so a partner can reach out. Shares
// the sign-up rate limiter so the same IP can't flood the table.
// Forgot password: code on the account's WhatsApp, then a new password
// (forgot-password-whatsapp.md).
const PasswordForgot = z.object({ email: z.string().email('Enter a valid email').max(254) }).strict();
const PasswordReset = z.object({
  challengeId: z.string().uuid(),
  code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code'),
  password: strongPassword,
}).strict();

authRouter.post('/password/forgot', otpSendLimiter, async (req, res, next) => {
  try {
    const body = PasswordForgot.parse(req.body);
    res.json(await authService.startPasswordReset({ email: body.email, ip: req.ip ?? null }));
  } catch (err) {
    next(err);
  }
});

authRouter.post('/password/reset', signInLimiter, async (req, res, next) => {
  try {
    res.json(await authService.completePasswordReset(PasswordReset.parse(req.body)));
  } catch (err) {
    next(err);
  }
});

authRouter.post('/firm-enquiry', signUpLimiter, async (req, res, next) => {
  try {
    const body = FirmEnquiry.parse(req.body);
    const created = await firmEnquiriesService.create(body, {
      ipAddress: req.ip ?? null,
      userAgent: req.get('user-agent') ?? null,
    });
    res.status(201).json({ ok: true, id: created.id });
  } catch (err) {
    next(err);
  }
});

// Public demo capture from the landing-page "Get a demo" funnel. Same rate
// limit as sign-up so the same IP can't flood the table.
authRouter.post('/demo-request', signUpLimiter, async (req, res, next) => {
  try {
    const body = DemoRequest.parse(req.body);
    const created = await demoRequestsService.create(body, {
      ipAddress: req.ip ?? null,
      userAgent: req.get('user-agent') ?? null,
    });
    res.status(201).json({ ok: true, id: created.id });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    const user = await authService.getById(req.user!.id);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    res.json({ user });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/sign-out', requireAuth, (_req, res) => {
  // Stateless JWT - client just discards the token. Endpoint exists for symmetry.
  res.status(204).end();
});
