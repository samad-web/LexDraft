// admin-v3-shell.md AC: audit payloads contain no password / OTP / PAN / token values.
import { describe, expect, it } from 'vitest';
import { redactSecrets } from '../audit.service';

describe('admin-v3 A1: redactSecrets', () => {
  it('hides secrets at any depth, in request and response bodies', () => {
    const out = redactSecrets({
      request: { email: 'a@b.test', password: 'Secret@123', tempPassword: 'X', otp_code: '123456', pan: 'ABCDE1234F' },
      response: { user: { id: 'u1', temporaryPassword: 'Y' }, accessToken: 'jwt', items: [{ apiKey: 'k', name: 'n' }] },
    }) as Record<string, Record<string, unknown>>;
    expect(out.request).toEqual({
      email: 'a@b.test', password: '[redacted]', tempPassword: '[redacted]', otp_code: '[redacted]', pan: '[redacted]',
    });
    expect(out.response).toEqual({
      user: { id: 'u1', temporaryPassword: '[redacted]' }, accessToken: '[redacted]', items: [{ apiKey: '[redacted]', name: 'n' }],
    });
  });

  it('keeps look-alike keys and non-string values (counts, flags)', () => {
    const input = { tokens: 1200, totalTokens: 5, footprint: 'x', company: 'Sirah', passwordSet: true, mustChangePassword: false, panel: 'p' };
    expect(redactSecrets(input)).toEqual(input);
  });

  it('leaves null, empty strings, dates and primitives alone', () => {
    const d = new Date('2026-12-04T00:00:00Z');
    expect(redactSecrets(null)).toBeNull();
    expect(redactSecrets('password')).toBe('password');
    expect(redactSecrets({ password: '', at: d })).toEqual({ password: '', at: d });
  });
});
