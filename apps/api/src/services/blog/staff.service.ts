/**
 * Blog managers: accounts, sign-in and session (build-docs/features/blog-manager.md).
 *
 * They are not `users`. The session token is signed with a key made for this
 * purpose only, so a DifAi account token never opens /api/blog-manager and a
 * blog session never opens anything else. Every request checks the account
 * again (removed, new password, signed out).
 */
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import type { BlogSignInStarted, BlogStaffMe } from '@lexdraft/types';
import { db } from '../../db/client';
import { env } from '../../env';
import { BadRequestError, HttpError, TooManyRequestsError, UnauthorizedError } from '../../lib/errors';
import { cleanLine } from '../../lib/guide-input';
import { logger } from '../../logger';
import { emailService } from '../email.service';

export const SESSION_HOURS = 12;
export const MAX_WRONG_PASSWORDS = 5;
export const LOCK_MINUTES = 15;
export const CODE_MINUTES = 10;
export const MAX_CODE_TRIES = 5;
export const INVITE_DAYS = 7;
/** Codes one account can be sent: with 5 tries each this also bounds guessing by someone who has the password. */
const CODES_PER_15_MIN = 5;
const CODES_PER_DAY = 20;
/** Every refused password takes at least this long, whether or not the account exists. */
const REFUSED_AFTER_MS = 400;
const BCRYPT_COST = 10;
const AUDIENCE = 'difai-blog-manager';

/** A key for one purpose, from the server's secret (HKDF): knowing one does not give another. */
const keyFor = (purpose: string): Buffer =>
  Buffer.from(crypto.hkdfSync('sha256', env.JWT_SECRET, 'difai', `blog-manager:${purpose}:v1`, 32));
const SESSION_KEY = keyFor('session');
const CODE_KEY = keyFor('sign-in-code');

const sha256 = (s: string): string => crypto.createHash('sha256').update(s).digest('hex');
/** Keyed, because a bare hash of six digits can be guessed from a copy of the table. */
export const codeHash = (challengeId: string, code: string): string =>
  crypto.createHmac('sha256', CODE_KEY).update(`${challengeId}:${code}`).digest('hex');
const sameHash = (a: string, b: string): boolean => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

/** Compared against when there is no such account, so both take the same work. */
const NOBODY = bcrypt.hashSync(crypto.randomBytes(24).toString('hex'), BCRYPT_COST);

export const normalEmail = (s: string): string => s.trim().toLowerCase();

/** "ab***@example.com" */
export function emailHint(email: string): string {
  const [user = '', host = ''] = email.split('@');
  return `${user.slice(0, user.length > 3 ? 2 : 1)}***@${host}`;
}

// bcrypt reads only the first 72 bytes: a longer password is refused, not cut.
export const NewPassword = z.string()
  .min(12, 'Use at least 12 characters.')
  .refine((p) => Buffer.byteLength(p) <= 72, 'Use at most 72 characters.')
  .refine((p) => new Set(p).size >= 5, 'Use a password that is harder to guess.');

export const signSession = (id: string, version: number): string =>
  jwt.sign({ sub: id, sv: version }, SESSION_KEY, { algorithm: 'HS256', audience: AUDIENCE, expiresIn: `${SESSION_HOURS}h` });

/** The claims of a blog session, or null for anything else (another key, expired, junk). */
export function readSession(token: string | undefined): { id: string; version: number } | null {
  if (!token) return null;
  try {
    const c = jwt.verify(token, SESSION_KEY, { algorithms: ['HS256'], audience: AUDIENCE }) as jwt.JwtPayload;
    return typeof c.sub === 'string' && typeof c.sv === 'number' ? { id: c.sub, version: c.sv } : null;
  } catch {
    return null;
  }
}

function database() {
  const sql = db();
  if (!sql) throw new HttpError(503, 'This is not available right now. Try again in a few minutes.', { code: 'unavailable', expose: true });
  return sql;
}

/** One answer for a wrong password, an unknown email, a locked, removed or not yet set up account. */
const refused = () => new UnauthorizedError(
  `Wrong email or password. After ${MAX_WRONG_PASSWORDS} wrong tries an account is locked for ${LOCK_MINUTES} minutes.`,
  { code: 'sign_in_failed' },
);
const inviteInvalid = () => new BadRequestError('This link has expired or was already used. Ask for a new one.', { code: 'invite_invalid' });

export const blogStaff = {
  // ---- sign-in -----------------------------------------------------------------

  async startSignIn(emailRaw: string, password: string): Promise<BlogSignInStarted> {
    const sql = database();
    const startedAt = Date.now();
    // The try is counted before the password is looked at, so many guesses sent
    // at once cannot pass the limit. No row: unknown, removed, not set up or locked.
    const [staff] = await sql<{ id: string; name: string; email: string; password_hash: string }[]>`
      update blog_staff set
        failed_count = case when failed_count + 1 >= ${MAX_WRONG_PASSWORDS} then 0 else failed_count + 1 end,
        locked_until = case when failed_count + 1 >= ${MAX_WRONG_PASSWORDS} then now() + make_interval(mins => ${LOCK_MINUTES}) else null end
      where email = ${normalEmail(emailRaw)} and removed_at is null and password_hash is not null
        and (locked_until is null or locked_until <= now())
      returning id, name, email, password_hash`;
    const right = await bcrypt.compare(password, staff?.password_hash ?? NOBODY);
    if (!staff || !right) {
      await new Promise((r) => setTimeout(r, Math.max(0, startedAt + REFUSED_AFTER_MS - Date.now())));
      throw refused();
    }

    const challengeId = crypto.randomUUID();
    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    const allowed = await sql.begin(async (tx) => {
      await tx`update blog_staff set failed_count = 0, locked_until = null where id = ${staff.id}::uuid`;
      const [c] = await tx<{ recent: number; today: number }[]>`
        select count(*) filter (where created_at > now() - interval '15 minutes')::int as recent, count(*)::int as today
        from blog_sign_in_codes where staff_id = ${staff.id}::uuid and created_at > now() - interval '1 day'`;
      if (c!.recent >= CODES_PER_15_MIN || c!.today >= CODES_PER_DAY) return false;
      // Only the newest code works.
      await tx`update blog_sign_in_codes set used_at = now() where staff_id = ${staff.id}::uuid and used_at is null`;
      await tx`insert into blog_sign_in_codes (id, staff_id, code_hash, expires_at)
               values (${challengeId}::uuid, ${staff.id}::uuid, ${codeHash(challengeId, code)}, now() + make_interval(mins => ${CODE_MINUTES}))`;
      return true;
    });
    if (!allowed) throw new TooManyRequestsError('Too many codes were sent. Try again in 15 minutes.', { code: 'too_many_codes' });

    // Without a mail server the email service writes the message to the log:
    // right on a developer's machine, never in production.
    const mailable = env.hasSmtp || !env.isProd;
    const sent = mailable && await emailService.send({
      to: staff.email,
      subject: 'Your DifAi Blogs sign-in code',
      body: `Hello ${staff.name},\n\nYour code to sign in to DifAi Blogs is ${code}. It works for ${CODE_MINUTES} minutes and only once.\n\n`
        + 'If you did not try to sign in, someone else has your password: ask for a new invite link.\n',
    });
    if (!sent && (env.hasSmtp || env.isProd)) {
      await sql`update blog_sign_in_codes set used_at = now() where id = ${challengeId}::uuid`;
      throw new HttpError(503, 'The code could not be emailed. Try again in a few minutes.', { code: 'mail_failed', expose: true });
    }
    return { challengeId, emailHint: emailHint(staff.email) };
  },

  async finishSignIn(challengeId: string, code: string): Promise<{ me: BlogStaffMe; token: string }> {
    const sql = database();
    // Counted first, like the password.
    const [c] = await sql<{ code_hash: string }[]>`
      update blog_sign_in_codes set attempts = attempts + 1
      where id = ${challengeId}::uuid and used_at is null and expires_at > now() and attempts < ${MAX_CODE_TRIES}
      returning code_hash`;
    if (!c) throw new UnauthorizedError('This code has expired. Sign in again for a new one.', { code: 'code_expired' });
    if (!sameHash(c.code_hash, codeHash(challengeId, code))) {
      throw new UnauthorizedError('That code is not right. Check the newest email from DifAi.', { code: 'code_wrong' });
    }
    const [staff] = await sql<(BlogStaffMe & { session_version: number })[]>`
      with used as (
        update blog_sign_in_codes set used_at = now() where id = ${challengeId}::uuid and used_at is null returning staff_id
      )
      update blog_staff s set last_sign_in_at = now() from used
      where s.id = used.staff_id and s.removed_at is null and s.password_hash is not null
      returning s.id, s.name, s.email, s.session_version`;
    if (!staff) throw new UnauthorizedError('This code has expired. Sign in again for a new one.', { code: 'code_expired' });
    logger.info({ staffId: staff.id }, 'blog manager signed in');
    return { me: { id: staff.id, name: staff.name, email: staff.email }, token: signSession(staff.id, staff.session_version) };
  },

  /** The account behind a session cookie, checked in the database on every request. */
  async bySession(token: string | undefined): Promise<BlogStaffMe | null> {
    const s = readSession(token);
    if (!s) return null;
    const [row] = await database()<BlogStaffMe[]>`
      select id, name, email from blog_staff
      where id = ${s.id}::uuid and session_version = ${s.version} and removed_at is null and password_hash is not null`;
    return row ? { id: row.id, name: row.name, email: row.email } : null;
  },

  /** Ends every session of this account: a copied cookie must not outlive the sign-out. */
  async signOut(id: string): Promise<void> {
    await database()`update blog_staff set session_version = session_version + 1 where id = ${id}::uuid`;
  },

  async setPassword(token: string, password: string): Promise<void> {
    const sql = database();
    const hash = sha256(token);
    const [open] = await sql`
      select 1 from blog_staff where invite_token_hash = ${hash} and invite_expires_at > now() and removed_at is null`;
    if (!open) throw inviteInvalid();
    const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
    // The same condition again: the link works once even when opened twice at the same time.
    const [done] = await sql<{ id: string }[]>`
      update blog_staff set password_hash = ${passwordHash}, password_set_at = now(), invite_token_hash = null, invite_expires_at = null,
        failed_count = 0, locked_until = null, session_version = session_version + 1
      where invite_token_hash = ${hash} and invite_expires_at > now() and removed_at is null returning id`;
    if (!done) throw inviteInvalid();
    await sql`update blog_sign_in_codes set used_at = now() where staff_id = ${done.id}::uuid and used_at is null`;
    logger.info({ staffId: done.id }, 'blog manager password set');
  },

  // ---- accounts (only scripts/blog-staff.ts) --------------------------------------

  /** Makes the account, or a new link for it: the older link stops. A removed account comes back without its password. */
  async invite(emailRaw: string, nameRaw: string): Promise<{ email: string; name: string; token: string; expiresAt: Date; isNew: boolean }> {
    const email = z.string().email('That is not an email address.').max(254).parse(normalEmail(emailRaw));
    const name = z.string().min(2, 'Give a name of 2 to 80 characters.').max(80, 'Give a name of 2 to 80 characters.').parse(cleanLine(nameRaw));
    const token = crypto.randomBytes(32).toString('base64url');
    const [row] = await database()<{ expires_at: Date; is_new: boolean }[]>`
      insert into blog_staff as s (email, name, invite_token_hash, invite_expires_at)
      values (${email}, ${name}, ${sha256(token)}, now() + make_interval(days => ${INVITE_DAYS}))
      on conflict (email) do update set name = excluded.name,
        invite_token_hash = excluded.invite_token_hash, invite_expires_at = excluded.invite_expires_at,
        password_hash = case when s.removed_at is null then s.password_hash end,
        password_set_at = case when s.removed_at is null then s.password_set_at end,
        session_version = s.session_version + case when s.removed_at is null then 0 else 1 end,
        removed_at = null
      returning invite_expires_at as expires_at, (xmax = 0) as is_new`;
    return { email, name, token, expiresAt: row!.expires_at, isNew: row!.is_new };
  },

  async list(): Promise<Array<{ email: string; name: string; state: 'active' | 'invited' | 'invite expired' | 'removed'; lastSignInAt: Date | null }>> {
    const rows = await database()<{ email: string; name: string; has_password: boolean; open: boolean; removed: boolean; last: Date | null }[]>`
      select email, name, password_hash is not null as has_password, coalesce(invite_expires_at > now(), false) as open,
             removed_at is not null as removed, last_sign_in_at as last
      from blog_staff order by removed_at nulls first, email`;
    return rows.map((r) => ({
      email: r.email, name: r.name, lastSignInAt: r.last,
      state: r.removed ? 'removed' : r.has_password ? 'active' : r.open ? 'invited' : 'invite expired',
    }));
  },

  /** Out at once: password, link, codes and sessions all stop. The row stays, so past replies keep their name. */
  async remove(emailRaw: string): Promise<boolean> {
    const sql = database();
    const [row] = await sql<{ id: string }[]>`
      update blog_staff set removed_at = now(), password_hash = null, invite_token_hash = null, invite_expires_at = null,
        session_version = session_version + 1
      where email = ${normalEmail(emailRaw)} and removed_at is null returning id`;
    if (!row) return false;
    await sql`update blog_sign_in_codes set used_at = now() where staff_id = ${row.id}::uuid and used_at is null`;
    return true;
  },
};
