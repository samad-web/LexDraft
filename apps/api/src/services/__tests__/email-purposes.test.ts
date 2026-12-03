/**
 * EMAIL_PURPOSES allow-list (forgot-password-email.md, AC4): with SMTP set,
 * only listed purposes are really sent; the rest stay log-only, and a reset
 * email's body (secret link) is never logged.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ sendMail: vi.fn(async () => ({})), info: vi.fn() }));
vi.mock('nodemailer', () => ({ default: { createTransport: () => ({ sendMail: h.sendMail }) } }));
vi.mock('../../logger', () => ({ logger: { info: h.info, warn: vi.fn(), error: vi.fn() } }));
vi.mock('../../env', () => ({
  env: {
    hasSmtp: true, SMTP_HOST: 'smtp.gmail.com', SMTP_PORT: 465, smtpSecure: true,
    SMTP_USER: 'sender@example.com', SMTP_PASSWORD: 'x', EMAIL_FROM: 'DifAi <sender@example.com>',
    emailPurposes: new Set(['password_reset']),
  },
}));

import { emailService } from '../email.service';

beforeEach(() => { h.sendMail.mockClear(); h.info.mockClear(); });

describe('email purposes allow-list', () => {
  it('AC4: password_reset is sent through SMTP', async () => {
    expect(await emailService.send({ to: 'a@example.com', subject: 's', body: 'link', purpose: 'password_reset' })).toBe(true);
    expect(h.sendMail).toHaveBeenCalledTimes(1);
  });

  it('AC4: dormant emails (no purpose, or an unlisted one) are NOT sent, only logged', async () => {
    expect(await emailService.send({ to: 'a@example.com', subject: 'Hearing tomorrow', body: 'reminder' })).toBe(false);
    expect(await emailService.send({ to: 'a@example.com', subject: 'Invite', body: 'join', purpose: 'invitation' })).toBe(false);
    expect(h.sendMail).not.toHaveBeenCalled();
    expect(h.info).toHaveBeenCalledWith(expect.objectContaining({ purpose: 'general', bodyPreview: 'reminder' }), expect.stringMatching(/EMAIL_PURPOSES/));
  });

  it('security: a reset email that is only logged never logs its body', async () => {
    vi.resetModules();
    vi.doMock('../../env', () => ({ env: { hasSmtp: false, emailPurposes: new Set(['password_reset']) } }));
    const { emailService: noSmtp } = await import('../email.service');
    await noSmtp.send({ to: 'a@example.com', subject: 's', body: 'https://x/auth/reset?token=SECRET', purpose: 'password_reset' });
    expect(JSON.stringify(h.info.mock.calls)).not.toContain('SECRET');
  });
});
