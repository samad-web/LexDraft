// session-renew: when the app swaps its token for a fresh one.
import { describe, expect, it, vi } from 'vitest';

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false, isPluginAvailable: () => false } }));
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });

import { issuedAt, renewDue, RENEW_AFTER_MS } from '../session-renew';

const tok = (payload: object) => `h.${btoa(JSON.stringify(payload)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')}.s`;

describe('session-renew', () => {
  const now = Date.parse('2026-12-29T10:00:00Z');
  it('reads iat from the token', () => {
    expect(issuedAt(tok({ iat: 1767000000 }))).toBe(1767000000);
    expect(issuedAt('not-a-token')).toBeNull();
  });
  it('renews a token older than 12 hours, not a fresh one', () => {
    expect(renewDue(tok({ iat: (now - RENEW_AFTER_MS - 1000) / 1000 }), now)).toBe(true);
    expect(renewDue(tok({ iat: (now - 60_000) / 1000 }), now)).toBe(false);
  });
  it('renews when the age cannot be read', () => {
    expect(renewDue('garbage', now)).toBe(true);
  });
});
