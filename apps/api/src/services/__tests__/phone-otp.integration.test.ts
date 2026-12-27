/**
 * WhatsApp codes that arrive late (owner 2026-12-22, signup-code-ux): any
 * unexpired code of the same sign-up / reset works, the guess limit is not
 * loosened, and the send limits say when to try again. Real Postgres; the
 * WhatsApp send is stubbed (no real message).
 */
import { vi } from 'vitest';

const otp = vi.hoisted(() => ({
  sent: [] as Array<{ phone: string; code: string }>,
  mail: [] as Array<{ to: string; subject: string; body: string }>,
  whatsappFails: false,
}));
vi.mock('../whatsapp.service', () => ({
  whatsappService: {
    sendOtp: async (phone: string, code: string) => {
      if (otp.whatsappFails) throw Object.assign(new Error('This number is not on WhatsApp.'), { status: 400 });
      otp.sent.push({ phone, code });
    },
    sendTemplate: async () => undefined,
  },
}));
vi.mock('../email.service', () => ({
  emailService: { send: async (m: { to: string; subject: string; body: string }) => { otp.mail.push(m); return true; } },
}));

import { beforeEach, describe, expect, it } from 'vitest';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser } from '../../__tests__/integration-fixtures';
import { phoneOtpService } from '../phone-otp.service';

const sql = () => getIntegrationSql();
let n = 0;
const nextPhone = () => `+9196${String(10_000_000 + ++n).slice(-8)}`;
const lastCode = () => otp.sent[otp.sent.length - 1]!.code;
const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, '0');
/** Make earlier codes to this number older, past the 30 s resend wait. */
const age = (phone: string, seconds = 40) =>
  sql()`update phone_otp_challenges set created_at = created_at - make_interval(secs => ${seconds}) where phone = ${phone}`;

async function signupCode(phone: string, googleSub = 'google-sub-1') {
  const r = await phoneOtpService.start({ phone, googleSub, ip: null });
  return { id: r.challengeId, code: lastCode(), r };
}
const verify = (challengeId: string, code: string, googleSub = 'google-sub-1') => phoneOtpService.verify({ challengeId, code, googleSub }).then((r) => r.phone);
const mailCode = () => /^(\d{6}) is your DifAi code$/.exec(otp.mail[otp.mail.length - 1]!.subject)![1]!;

beforeEach(async () => {
  otp.sent.length = 0;
  otp.mail.length = 0;
  otp.whatsappFails = false;
  await sql()`delete from phone_otp_challenges`;
});

describe('a late code still works', () => {
  it('the first code, arriving after a resend, verifies the sign-up; then every code of it is used up', async () => {
    const phone = nextPhone();
    const first = await signupCode(phone);
    await age(phone);
    const second = await signupCode(phone);
    expect(second.r).toMatchObject({ resendAfterSeconds: 30, expiresAt: expect.any(String) });
    // The page only knows the newest challenge; the slow first code arrives now.
    await expect(verify(second.id, first.code)).resolves.toBe(phone);
    await expect(verify(second.id, second.code)).rejects.toThrow(/no longer valid/);
    await expect(verify(first.id, first.code)).rejects.toThrow(/no longer valid/);
  });

  it('only codes of the SAME sign-up: another Google account / email or another number never counts', async () => {
    const phone = nextPhone();
    const other = await signupCode(phone, 'email:someone-else@example.in');
    await age(phone);
    const mine = await signupCode(phone, 'google-sub-1');
    await expect(verify(mine.id, other.code)).rejects.toThrow(/Incorrect code/);

    const phone2 = nextPhone();
    const otherNumber = await signupCode(phone2, 'google-sub-1');
    await expect(verify(mine.id, otherNumber.code)).rejects.toThrow(/Incorrect code/);
    await expect(verify(mine.id, mine.code)).resolves.toBe(phone);
  });

  it('an expired code is not accepted; the reply says expired (the page offers Resend)', async () => {
    const phone = nextPhone();
    const first = await signupCode(phone);
    await sql()`update phone_otp_challenges set expires_at = now() - interval '1 second' where id = ${first.id}::uuid`;
    await expect(verify(first.id, first.code)).rejects.toMatchObject({ status: 401, code: 'otp_expired', message: /expired/ });
  });
});

describe('guessing does not get easier', () => {
  it('each guess counts against every live code; after 5 wrong guesses no code of that sign-up works', async () => {
    const phone = nextPhone();
    const first = await signupCode(phone);
    await age(phone);
    const second = await signupCode(phone);
    const bad = [first.code, second.code].includes(wrong(first.code)) ? wrong(wrong(first.code)) : wrong(first.code);

    await expect(verify(second.id, bad)).rejects.toThrow('Incorrect code. 4 attempts left.');
    for (let i = 0; i < 3; i++) await verify(second.id, bad).catch(() => undefined);
    await expect(verify(second.id, bad)).rejects.toThrow('Incorrect code. Request a new one.');
    const rows = await sql()<{ attempts: number }[]>`select attempts from phone_otp_challenges where phone = ${phone}`;
    expect(rows.map((r) => r.attempts)).toEqual([5, 5]);
    // Both real codes are now dead.
    await expect(verify(second.id, first.code)).rejects.toThrow(/expired/);
    await expect(verify(second.id, second.code)).rejects.toThrow(/expired/);
  });

  it('a fresh code after typos starts with 5 guesses of its own', async () => {
    const phone = nextPhone();
    const first = await signupCode(phone);
    for (let i = 0; i < 5; i++) await verify(first.id, wrong(first.code)).catch(() => undefined);
    await age(phone);
    const fresh = await signupCode(phone);
    await expect(verify(fresh.id, fresh.code)).resolves.toBe(phone);
  });
});

describe('password reset uses the same rules, scoped to the account', () => {
  it('a late reset code works once; a sign-up code to the same number never resets', async () => {
    const f = await seedFirm('Reset firm', 'Solo');
    const u = await seedUser(f.id);
    const phone = nextPhone();
    const signup = await signupCode(phone);
    await age(phone);
    await phoneOtpService.start({ phone, userId: u.id, ip: null });
    const late = lastCode();
    await age(phone);
    const { challengeId } = await phoneOtpService.start({ phone, userId: u.id, ip: null });

    await expect(phoneOtpService.verifyReset({ challengeId, code: signup.code })).rejects.toThrow(/Incorrect code/);
    await expect(phoneOtpService.verifyReset({ challengeId, code: late })).resolves.toBe(u.id);
    await expect(phoneOtpService.verifyReset({ challengeId, code: lastCode() })).rejects.toThrow(/no longer valid/);
    // The sign-up code is untouched by the reset.
    await expect(verify(signup.id, signup.code)).resolves.toBe(phone);
  });
});

describe('send limits say when to try again', () => {
  it('resend too soon: seconds left', async () => {
    const phone = nextPhone();
    await signupCode(phone);
    await expect(signupCode(phone)).rejects.toMatchObject({ status: 429, code: 'otp_wait', message: expect.stringMatching(/^Wait (29|30) seconds/) });
  });

  it('5 an hour: minutes left and the IST time, and earlier codes still work', async () => {
    const phone = nextPhone();
    for (let i = 0; i < 5; i++) { await signupCode(phone); await age(phone, 600); }
    // Oldest of the five is now ~50 minutes old -> about 10 minutes to wait.
    type Limit = { status: number; code: string; message: string; details: { retryAfterSeconds: number } };
    const err = await signupCode(phone).then(() => null, (e: unknown) => e as Limit);
    if (!err) throw new Error('expected the 6th code to be refused');
    expect(err).toMatchObject({ status: 429, code: 'otp_limit' });
    expect(err.message).toMatch(/^5 codes have been sent to this number in the last hour\. Try again in 1[01] minutes \(after \d{1,2}:\d{2} (am|pm)\)\. Any code already sent still works until it expires\.$/);
    expect(err.details.retryAfterSeconds).toBeGreaterThan(540);
  });
});

describe('the code also goes by email (owner 2026-12-26)', () => {
  it('a different code goes to the email; either works, but only the WhatsApp code proves the number', async () => {
    const phone = nextPhone();
    const r = await phoneOtpService.start({ phone, googleSub: 'google-sub-1', email: 'Sayed.Test@Example.in', ip: null });
    expect(r).toMatchObject({ emailedTo: 's********@example.in', whatsappSent: true });
    expect(otp.mail[0]).toMatchObject({ to: 'sayed.test@example.in' });
    expect(otp.mail[0]!.body).toContain('We also sent a code on WhatsApp');
    expect(mailCode()).not.toBe(lastCode());
    await expect(phoneOtpService.verify({ challengeId: r.challengeId, code: mailCode(), googleSub: 'google-sub-1' }))
      .resolves.toEqual({ phone, phoneVerified: false });
    // One use: the WhatsApp code of the same send no longer works.
    await expect(verify(r.challengeId, lastCode())).rejects.toThrow(/no longer valid/);

    await age(phone);
    const again = await phoneOtpService.start({ phone, googleSub: 'google-sub-1', email: 'sayed.test@example.in', ip: null });
    await expect(phoneOtpService.verify({ challengeId: again.challengeId, code: lastCode(), googleSub: 'google-sub-1' }))
      .resolves.toEqual({ phone, phoneVerified: true });
  });

  it('WhatsApp refuses the number: the email code still goes out and works; with no email the error stands', async () => {
    otp.whatsappFails = true;
    const phone = nextPhone();
    const r = await phoneOtpService.start({ phone, googleSub: 'google-sub-1', email: 'a@example.in', ip: null });
    expect(r).toMatchObject({ whatsappSent: false, emailedTo: 'a***@example.in' });
    expect(otp.mail[0]!.body).not.toContain('WhatsApp');
    await expect(phoneOtpService.verify({ challengeId: r.challengeId, code: mailCode(), googleSub: 'google-sub-1' }))
      .resolves.toEqual({ phone, phoneVerified: false });
    await expect(phoneOtpService.start({ phone: nextPhone(), googleSub: 'google-sub-1', ip: null })).rejects.toThrow(/not on WhatsApp/);
  });

  it('an email code never counts for another sign-up', async () => {
    const phone = nextPhone();
    const other = await phoneOtpService.start({ phone, googleSub: 'email:someone-else@example.in', email: 'x@example.in', ip: null });
    const otherMail = mailCode();
    await age(phone);
    const mine = await phoneOtpService.start({ phone, googleSub: 'google-sub-1', email: 'me@example.in', ip: null });
    expect(other.challengeId).not.toBe(mine.challengeId);
    await expect(verify(mine.challengeId, otherMail)).rejects.toThrow(/Incorrect code/);
  });
});

describe('password reset by email (owner 2026-12-26)', () => {
  it('an account whose number was never proved gets the email code only, and it resets', async () => {
    const f = await seedFirm('Reset by email firm', 'Solo');
    const u = await seedUser(f.id);
    const r = await phoneOtpService.start({ phone: 'email:reset@example.in', userId: u.id, email: 'reset@example.in', whatsapp: false, ip: null });
    expect(otp.sent).toEqual([]);
    expect(r).toMatchObject({ whatsappSent: false, emailedTo: 'r****@example.in' });
    expect(otp.mail[0]!.body).toContain('reset your DifAi password');
    await expect(phoneOtpService.verifyReset({ challengeId: r.challengeId, code: mailCode() })).resolves.toBe(u.id);
  });
});

describe('demo booking codes (owner 2026-12-27)', () => {
  it('a demo code proves the number for booking; email code works too; never crosses with sign-up codes', async () => {
    const phone = nextPhone();
    const d = await phoneOtpService.start({ phone, demo: true, email: 'asha@example.in', ip: null });
    const waCode = lastCode();
    expect(otp.mail[otp.mail.length - 1]!.body).toContain('book your DifAi demo call');
    // A demo code is not a sign-up code.
    await expect(verify(d.challengeId, waCode)).rejects.toThrow();
    expect(await phoneOtpService.verifyDemo({ challengeId: d.challengeId, code: waCode })).toEqual({ phone, phoneVerified: true });
    await expect(phoneOtpService.verifyDemo({ challengeId: d.challengeId, code: waCode })).rejects.toThrow(/no longer valid/);

    await age(phone);
    const e = await phoneOtpService.start({ phone, demo: true, email: 'asha@example.in', ip: null });
    expect(await phoneOtpService.verifyDemo({ challengeId: e.challengeId, code: mailCode() })).toEqual({ phone, phoneVerified: false });

    await age(phone);
    const s = await signupCode(phone);
    await expect(phoneOtpService.verifyDemo({ challengeId: s.id, code: s.code })).rejects.toThrow();
  });
});
