// Apple refresh token kept per user and revoked on account deletion
// (apple-tokens.service.ts; App Store 5.1.1(v)). Tiny in-memory users table
// behind a mocked tagged-template sql; Apple's endpoints are mocked.
import { beforeEach, describe, expect, it, vi } from 'vitest';

interface Row { id: string; apple_sub: string | null; apple_refresh_token: string | null }
let users: Row[] = [];
let enabled = true;
let failSql = false;

function sqlMock(strings: TemplateStringsArray, ...values: unknown[]) {
  if (failSql) return Promise.reject(new Error('column "apple_refresh_token" does not exist'));
  const text = strings.join('?').replace(/\s+/g, ' ').trim();
  if (text.startsWith('update users set apple_refresh_token = ? where id = ?::uuid and apple_sub = ?')) {
    const u = users.find((x) => x.id === values[1] && x.apple_sub === values[2]);
    if (u) u.apple_refresh_token = values[0] as string;
    return Promise.resolve([]);
  }
  if (text.startsWith('select apple_refresh_token from users where id')) {
    return Promise.resolve(users.filter((u) => u.id === values[0]).map((u) => ({ apple_refresh_token: u.apple_refresh_token })));
  }
  if (text.startsWith('update users set apple_refresh_token = null where id')) {
    const u = users.find((x) => x.id === values[0]);
    if (u) u.apple_refresh_token = null;
    return Promise.resolve([]);
  }
  throw new Error(`unexpected query: ${text}`);
}

vi.mock('../../db/client', () => ({ db: () => sqlMock }));
const exchange = vi.fn(async (_code: string, _sub: string): Promise<string | null> => 'refresh-1');
const revoke = vi.fn(async (_t: string): Promise<string> => 'revoked');
vi.mock('../../lib/apple-siwa', () => ({
  siwaEnabled: () => enabled,
  exchangeAppleCode: (c: string, s: string) => exchange(c, s),
  revokeAppleToken: (t: string) => revoke(t),
}));

import { appleTokens } from '../apple-tokens.service';
import { decryptField } from '../../lib/field-crypto';

const U1 = '11111111-1111-1111-1111-111111111111';

beforeEach(() => {
  users = [{ id: U1, apple_sub: 'apple-sub-1', apple_refresh_token: null }];
  enabled = true;
  failSql = false;
  exchange.mockClear();
  revoke.mockClear();
  revoke.mockImplementation(async () => 'revoked');
});

describe('remember (at Apple sign-in / link)', () => {
  it('swaps the code and keeps the refresh token on the account with that Apple sub', async () => {
    expect(await appleTokens.remember(U1, 'code-1', 'apple-sub-1')).toBe(true);
    expect(exchange).toHaveBeenCalledWith('code-1', 'apple-sub-1');
    expect(decryptField(users[0]!.apple_refresh_token)).toBe('refresh-1');
  });

  it('no code, no key, or a refused exchange: nothing stored, Apple not called needlessly', async () => {
    expect(await appleTokens.remember(U1, undefined, 'apple-sub-1')).toBe(false);
    expect(await appleTokens.remember(U1, '', 'apple-sub-1')).toBe(false);
    enabled = false;
    expect(await appleTokens.remember(U1, 'code', 'apple-sub-1')).toBe(false);
    expect(exchange).not.toHaveBeenCalled();
    enabled = true;
    exchange.mockResolvedValueOnce(null);
    expect(await appleTokens.remember(U1, 'code', 'apple-sub-1')).toBe(false);
    expect(users[0]!.apple_refresh_token).toBeNull();
  });

  it('never throws, even before the migration has run', async () => {
    failSql = true;
    expect(await appleTokens.remember(U1, 'code', 'apple-sub-1')).toBe(false);
  });
});

describe('revokeForUser (account deletion)', () => {
  it('revokes the kept token at Apple and forgets it', async () => {
    await appleTokens.remember(U1, 'code-1', 'apple-sub-1');
    expect(await appleTokens.revokeForUser(U1)).toBe('revoked');
    expect(revoke).toHaveBeenCalledWith('refresh-1');
    expect(users[0]!.apple_refresh_token).toBeNull();
  });

  it('a token Apple already treats as dead is forgotten too', async () => {
    users[0]!.apple_refresh_token = 'plain-legacy';
    revoke.mockResolvedValueOnce('already_invalid');
    expect(await appleTokens.revokeForUser(U1)).toBe('already_invalid');
    expect(revoke).toHaveBeenCalledWith('plain-legacy');
    expect(users[0]!.apple_refresh_token).toBeNull();
  });

  it('a failed call keeps the token for the purge job to retry', async () => {
    users[0]!.apple_refresh_token = 'tok';
    revoke.mockResolvedValueOnce('failed');
    expect(await appleTokens.revokeForUser(U1)).toBe('failed');
    expect(users[0]!.apple_refresh_token).toBe('tok');
  });

  it('no kept token (never used Apple, or no key): nothing to do', async () => {
    expect(await appleTokens.revokeForUser(U1)).toBe('none');
    expect(revoke).not.toHaveBeenCalled();
  });

  it('never throws (deletion must still go ahead)', async () => {
    failSql = true;
    expect(await appleTokens.revokeForUser(U1)).toBe('failed');
  });
});
