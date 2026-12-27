/**
 * WhatsApp OTP challenges for sign-up phone verification. Same shape as the
 * e-sign email OTP (esign.service): 6 digits, SHA-256 at rest, 10 minute
 * TTL, 5 attempts. A sign-up code is bound to the Google account that asked
 * for it; a password-reset code (forgot-password-whatsapp.md) to the account.
 */
import { createHash, randomInt } from 'node:crypto';
import { db } from '../db/client';
import { BadRequestError, TooManyRequestsError, UnauthorizedError } from '../lib/errors';
import { logger } from '../logger';
import { emailService } from './email.service';
import { whatsappService, type OtpDelivery } from './whatsapp.service';

const OTP_TTL_MINUTES = 10;
const OTP_MAX_ATTEMPTS = 5;
const RESEND_AFTER_SECONDS = 30;
const MAX_SENDS_PER_HOUR = 5;

function hashOtp(code: string): string {
  return createHash('sha256').update(code).digest('hex');
}

/** Normalise to E.164. A bare 10-digit Indian mobile gets +91. */
export function normalizePhone(raw: string): string {
  const compact = raw.replace(/[\s\-().]/g, '');
  let e164 = compact;
  if (/^[6-9]\d{9}$/.test(compact)) e164 = `+91${compact}`;
  else if (/^0[6-9]\d{9}$/.test(compact)) e164 = `+91${compact.slice(1)}`;
  else if (/^91[6-9]\d{9}$/.test(compact)) e164 = `+${compact}`;
  // DifAi accepts Indian mobile numbers only (+91, 10 digits starting 6-9).
  if (/^\+(?!91)/.test(e164)) {
    throw new BadRequestError('Only Indian (+91) mobile numbers are supported. Enter your 10-digit WhatsApp number.');
  }
  if (!/^\+91[6-9]\d{9}$/.test(e164)) {
    throw new BadRequestError('Enter a valid 10-digit Indian WhatsApp number, e.g. +91 98765 43210.');
  }
  return e164;
}

type Challenge = {
  id: string; phone: string; purpose: string; google_sub: string | null; user_id: string | null;
  code_hash: string; attempts: number; expires_at: Date; verified_at: Date | null;
  /** The code sent by email (owner 2026-12-26), if one was. */
  email_code_hash: string | null;
};

/** "sayed98.cse@gmail.com" -> "s*****@gmail.com", for "we emailed it to ...". */
export function maskEmail(email: string): string {
  const [user = '', domain = ''] = email.split('@');
  return `${user.slice(0, 1)}${'*'.repeat(Math.max(3, Math.min(8, user.length - 1)))}@${domain}`;
}

/** The email copy of a code. Never throws; true when the mail server took it. */
async function emailCode(to: string, code: string, purpose: 'signup' | 'password_reset' | 'demo', alsoWhatsapp: boolean): Promise<boolean> {
  const why = purpose === 'password_reset' ? 'reset your DifAi password'
    : purpose === 'demo' ? 'book your DifAi demo call' : 'finish creating your DifAi account';
  return emailService.send({
    to,
    subject: `${code} is your DifAi code`,
    body: [
      `Your DifAi code is: ${code}`,
      '',
      `Enter it to ${why}. It works for ${OTP_TTL_MINUTES} minutes.`,
      ...(alsoWhatsapp ? ['We also sent a code on WhatsApp. Either code works.'] : []),
      '',
      'If you did not ask for this, ignore this email. Never share this code with anyone.',
      '',
      'Team DifAi',
    ].join('\n'),
  }).catch((err: unknown) => { logger.warn({ err }, 'otp email not sent'); return false; });
}

/**
 * Checks the code for a challenge `owns` accepts. WhatsApp codes can arrive
 * minutes late, after the person asked for another one, so any unexpired,
 * unused code sent for the SAME sign-up (same phone + same Google account /
 * email) or the SAME password reset (same phone + same account) is accepted,
 * not only the newest one (owner 2026-12-22).
 *
 * Guessing does not get easier: every guess counts against EVERY code it is
 * checked against, and a code stops being checked after 5 guesses. So each
 * code still faces at most 5 guesses, exactly as before (5 codes an hour x 5
 * guesses = the same odds). A fresh code starts at 0, so typos are fixed by
 * resending. A right code uses up all codes of that sign-up / reset.
 */
async function consume(challengeId: string, code: string, owns: (c: Challenge) => boolean): Promise<Challenge & { via: 'whatsapp' | 'email' }> {
  const sql = db();
  if (!sql) throw new Error('DATABASE_URL not configured');
  const [c] = await sql<Challenge[]>`
    select id, phone, purpose, google_sub, user_id, code_hash, attempts, expires_at, verified_at, email_code_hash
    from phone_otp_challenges where id = ${challengeId}::uuid
  `;
  if (!c || !owns(c) || c.verified_at) {
    throw new UnauthorizedError('That code is no longer valid. Request a new one.');
  }
  // Demo-booking codes belong to the number alone (no account yet).
  const sameOwner = c.purpose === 'password_reset'
    ? sql`user_id = ${c.user_id}::uuid`
    : c.purpose === 'demo' ? sql`true` : sql`google_sub = ${c.google_sub}`;
  // Claim one guess on every live code of this sign-up / reset at once.
  const live = await sql<Challenge[]>`
    update phone_otp_challenges set attempts = attempts + 1
    where phone = ${c.phone} and purpose = ${c.purpose} and ${sameOwner}
      and verified_at is null and expires_at > now() and attempts < ${OTP_MAX_ATTEMPTS}
    returning id, phone, purpose, google_sub, user_id, code_hash, attempts, expires_at, verified_at, email_code_hash
  `;
  if (!live.length) {
    throw new UnauthorizedError('That code has expired. Request a new one.', { code: 'otp_expired' });
  }
  const hash = hashOtp(code);
  const match = live.find((l) => (l.code_hash === hash || l.email_code_hash === hash) && owns(l));
  if (!match) {
    // Guesses left = the best any live code still has.
    const left = OTP_MAX_ATTEMPTS - Math.min(...live.map((l) => l.attempts));
    throw left > 0
      ? new UnauthorizedError(`Incorrect code. ${left} attempt${left === 1 ? '' : 's'} left.`)
      : new UnauthorizedError('Incorrect code. Request a new one.', { code: 'otp_expired' });
  }
  // One use: this code and its siblings, so a late code can't be used again.
  const [won] = await sql<{ id: string }[]>`
    update phone_otp_challenges set verified_at = now() where id = ${match.id}::uuid and verified_at is null returning id`;
  if (!won) throw new UnauthorizedError('That code is no longer valid. Request a new one.');
  await sql`update phone_otp_challenges set verified_at = now()
    where id = any(${live.map((l) => l.id)}::uuid[]) and verified_at is null`;
  // Only the WhatsApp code proves the number; the email code proves the email.
  return { ...match, via: match.code_hash === hash ? 'whatsapp' : 'email' };
}

/** IST clock time, e.g. "4:05 pm", for "try again after". */
const istTime = (d: Date) =>
  new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).format(d).toLowerCase();

/** challengeId -> provider message id, kept in memory for the code's life
 *  (one API process; after a restart the screen just stops asking). */
const sentMessages = new Map<string, { messageId: string; until: number; final?: OtpDelivery }>();
function rememberMessage(challengeId: string, messageId: string): void {
  const now = Date.now();
  for (const [k, v] of sentMessages) if (v.until < now) sentMessages.delete(k);
  sentMessages.set(challengeId, { messageId, until: now + (OTP_TTL_MINUTES + 5) * 60_000 });
}

export const phoneOtpService = {
  /** googleSub = sign-up code; userId = password-reset code for that account.
   *  `email`: a second code also goes there (owner 2026-12-26), so a WhatsApp
   *  failure never leaves the person without a code. `whatsapp: false` sends
   *  the email code only (a reset for an account whose number is unproved). */
  async start(input: { phone: string; ip: string | null; email?: string | null; whatsapp?: boolean } & (
    | { googleSub: string; userId?: never; demo?: never }
    | { userId: string; googleSub?: never; demo?: never }
    | { demo: true; googleSub?: never; userId?: never })): Promise<{
    challengeId: string;
    expiresAt: string;
    resendAfterSeconds: number;
    /** Masked address the email code went to, or null. */
    emailedTo: string | null;
    /** False when WhatsApp refused the number (the email code still works). */
    whatsappSent: boolean;
  }> {
    const sql = db();
    if (!sql) throw new Error('DATABASE_URL not configured');

    const [recent] = await sql<{ sent_last_hour: number; last_sent: Date | null; first_sent: Date | null; now: Date }[]>`
      select count(*)::int as sent_last_hour, max(created_at) as last_sent, min(created_at) as first_sent, now() as now
      from phone_otp_challenges
      where phone = ${input.phone} and created_at > now() - interval '1 hour'
    `;
    const now = recent ? new Date(recent.now).getTime() : Date.now();
    if (recent && recent.last_sent && now - new Date(recent.last_sent).getTime() < RESEND_AFTER_SECONDS * 1000) {
      const wait = Math.max(1, Math.ceil((new Date(recent.last_sent).getTime() + RESEND_AFTER_SECONDS * 1000 - now) / 1000));
      throw new TooManyRequestsError(`Wait ${wait} second${wait === 1 ? '' : 's'} before requesting another code.`, {
        code: 'otp_wait', details: { retryAfterSeconds: wait },
      });
    }
    if (recent && recent.first_sent && recent.sent_last_hour >= MAX_SENDS_PER_HOUR) {
      // The oldest code of the hour drops out of the count first.
      const at = new Date(new Date(recent.first_sent).getTime() + 60 * 60_000);
      const wait = Math.max(1, Math.ceil((at.getTime() - now) / 1000));
      const mins = Math.ceil(wait / 60);
      throw new TooManyRequestsError(
        `${MAX_SENDS_PER_HOUR} codes have been sent to this number in the last hour. Try again in ${mins} minute${mins === 1 ? '' : 's'} (after ${istTime(at)}). Any code already sent still works until it expires.`,
        { code: 'otp_limit', details: { retryAfterSeconds: wait } },
      );
    }

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    let mailCode = String(randomInt(0, 1_000_000)).padStart(6, '0');
    while (mailCode === code) mailCode = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60_000);
    const purpose = input.demo ? 'demo' : input.userId ? 'password_reset' : 'signup';
    // Send first: if nothing could be sent we don't burn the caller's hourly
    // budget on a code that never arrived.
    const useWhatsapp = input.whatsapp !== false;
    let messageId: string | null = null;
    let whatsappError: unknown = null;
    if (useWhatsapp) {
      try { messageId = await whatsappService.sendOtp(input.phone, code); } catch (err) { whatsappError = err; }
    }
    const to = input.email?.trim().toLowerCase() || null;
    const emailed = to ? await emailCode(to, mailCode, purpose, useWhatsapp && !whatsappError) : false;
    if (!emailed && (whatsappError || !useWhatsapp)) {
      throw whatsappError ?? new BadRequestError('We could not send a code just now. Try again in a minute.');
    }
    const [row] = await sql<{ id: string }[]>`
      insert into phone_otp_challenges (phone, purpose, google_sub, user_id, code_hash, email_code_hash, email_to, expires_at, ip_address)
      values (${input.phone}, ${purpose}, ${input.googleSub ?? null},
              ${input.userId ?? null}, ${hashOtp(code)}, ${emailed ? hashOtp(mailCode) : null}, ${emailed ? to : null}, ${expiresAt}, ${input.ip})
      returning id
    `;
    if (messageId) rememberMessage(row!.id, messageId);
    return {
      challengeId: row!.id, expiresAt: expiresAt.toISOString(), resendAfterSeconds: RESEND_AFTER_SECONDS,
      emailedTo: emailed && to ? maskEmail(to) : null,
      whatsappSent: useWhatsapp && !whatsappError,
    };
  },

  /** Was this code delivered on WhatsApp? 'pending' when unknown (other
   *  provider, API restarted, or WhatsApp has not said yet). */
  async delivery(challengeId: string): Promise<OtpDelivery> {
    const m = sentMessages.get(challengeId);
    if (!m || m.until < Date.now()) return 'pending';
    if (m.final) return m.final;
    const state = await whatsappService.otpDelivery(m.messageId);
    if (state !== 'pending') m.final = state;
    return state;
  },

  /** Sign-up: returns the number, and whether the WhatsApp code (not the
   *  email one) was used, i.e. whether the number is proved. Throws if wrong. */
  async verify(input: { challengeId: string; code: string; googleSub: string }): Promise<{ phone: string; phoneVerified: boolean }> {
    const c = await consume(input.challengeId, input.code, (c) => c.purpose === 'signup' && c.google_sub === input.googleSub);
    return { phone: c.phone, phoneVerified: c.via === 'whatsapp' };
  },

  /** Demo booking (owner 2026-12-27): returns the number and whether the
   *  WhatsApp code (which proves it) was used rather than the email one. */
  async verifyDemo(input: { challengeId: string; code: string }): Promise<{ phone: string; phoneVerified: boolean }> {
    const c = await consume(input.challengeId, input.code, (c) => c.purpose === 'demo');
    return { phone: c.phone, phoneVerified: c.via === 'whatsapp' };
  },

  /** Password reset: returns the account the code was sent for, or throws. */
  async verifyReset(input: { challengeId: string; code: string }): Promise<string> {
    const c = await consume(input.challengeId, input.code, (c) => c.purpose === 'password_reset' && !!c.user_id);
    return c.user_id!;
  },
};
