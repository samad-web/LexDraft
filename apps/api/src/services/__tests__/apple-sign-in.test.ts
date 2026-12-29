// Sign in with Apple account matching (authService.appleSignIn / connectApple).
// The DB is a tiny in-memory users table behind a mocked tagged-template sql;
// the Apple token verifier is mocked (its own checks: apple-id-token.test.ts).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppleIdentity } from '../../lib/apple-id-token';

interface Row { id: string; email: string; apple_sub: string | null; google_sub: string | null }
let users: Row[] = [];
let identity: AppleIdentity;

const SELECT_MARK = '__USER_SELECT__';
function sqlMock(strings: TemplateStringsArray, ...values: unknown[]) {
  const text = strings.join('?').replace(/\s+/g, ' ').trim();
  const isUserSelect = values[0] === SELECT_MARK;
  if (isUserSelect && text.includes('u.apple_sub =')) {
    return Promise.resolve(users.filter((u) => u.apple_sub === values[1]).map(toUserRow));
  }
  if (isUserSelect && text.includes('u.id =')) {
    return Promise.resolve(users.filter((u) => u.id === values[1]).map(toUserRow));
  }
  if (text.startsWith('select id, apple_sub, google_sub from users where lower(email)')) {
    return Promise.resolve(users.filter((u) => u.email.toLowerCase() === values[0]));
  }
  if (text.startsWith('select apple_sub from users where id')) {
    return Promise.resolve(users.filter((u) => u.id === values[0]));
  }
  if (text.startsWith('select id from users where apple_sub')) {
    return Promise.resolve(users.filter((u) => u.apple_sub === values[0] && u.id !== values[1]));
  }
  if (text.startsWith('update users set apple_sub')) {
    const u = users.find((x) => x.id === values[1] && x.apple_sub === null);
    if (u) u.apple_sub = values[0] as string;
    return Promise.resolve([]);
  }
  throw new Error(`unexpected query: ${text}`);
}
const toUserRow = (u: Row) => ({
  id: u.id, name: 'Asha Rao', email: u.email, role: 'Solo Advocate', is_superadmin: false, password_hash: 'x',
  google_sub: u.google_sub, firm_id: 'f1', enrolment: null, primary_court: null, practice_areas: null,
  default_language_code: null, onboarded_at: new Date(), firm_name: 'Rao', plan_tier: 'solo', plan_status: 'active',
  trial_ends_at: null, is_demo: false, coming_soon: false, terms_granted: true,
});

vi.mock('../../db/client', () => ({
  db: () => Object.assign(sqlMock, { unsafe: () => SELECT_MARK }),
}));
vi.mock('../../lib/apple-id-token', async (orig) => ({
  ...(await orig<typeof import('../../lib/apple-id-token')>()),
  verifyAppleIdToken: vi.fn(async () => identity),
}));
vi.mock('../plan-status.service', () => ({
  getPlanState: vi.fn(async () => ({ onboarded: true })),
  evaluatePlanState: vi.fn(() => ({ ok: true })),
}));
vi.mock('../mfa.service', () => ({
  mfaService: { signInGate: vi.fn(async () => ({ enrolled: false, required: false })) },
}));
vi.mock('../live-user.service', () => ({ accountIsOff: vi.fn(async () => false) }));
// Apple refresh token kept for revocation on account deletion (own tests:
// apple-tokens.test.ts); here only who it is kept for.
const remember = vi.fn(async (_u: string, _c: string | null | undefined, _s: string) => true);
vi.mock('../apple-tokens.service', () => ({
  appleTokens: { remember: (u: string, c: string | null | undefined, s: string) => remember(u, c, s) },
}));

import { authService } from '../auth.service';

const U1 = '11111111-1111-1111-1111-111111111111';
const U2 = '22222222-2222-2222-2222-222222222222';
const apple = (o: Partial<AppleIdentity> = {}): AppleIdentity => ({
  sub: 'apple-sub-1', email: 'asha@example.com', emailVerified: true, isPrivateEmail: false, ...o,
});
const code = async (p: Promise<unknown>) => {
  try { await p; return "ok"; } catch (e) { const x = e as { status?: number; code?: string; message?: string }; return x.status ? `${x.status}:${x.code}` : `ERR ${x.message}`; }
};

describe('appleSignIn', () => {
  beforeEach(() => {
    users = [
      { id: U1, email: 'Asha@Example.com', apple_sub: null, google_sub: 'g-1' },
      { id: U2, email: 'pw@example.com', apple_sub: null, google_sub: null },
    ];
    identity = apple();
  });

  it('signs in by a linked Apple sub (any email, even a relay)', async () => {
    users[1]!.apple_sub = 'apple-sub-9';
    identity = apple({ sub: 'apple-sub-9', email: 'zz@privaterelay.appleid.com', isPrivateEmail: true });
    const r = await authService.appleSignIn('tok', 'nonce') as { user: { id: string }; token: string };
    expect(r.user.id).toBe(U2);
    expect(r.token).toBeTruthy();
  });

  it('matches a Google-proved account by verified email, links the sub, signs in', async () => {
    const r = await authService.appleSignIn('tok', 'nonce') as { user: { id: string } };
    expect(r.user.id).toBe(U1);
    expect(users[0]!.apple_sub).toBe('apple-sub-1');
  });

  it('password-only account with the same email: 409 apple_link_required, nothing linked', async () => {
    identity = apple({ email: 'pw@example.com' });
    expect(await code(authService.appleSignIn('tok', 'nonce'))).toBe('409:apple_link_required');
    expect(users[1]!.apple_sub).toBeNull();
  });

  it('email linked to a different Apple ID: 409', async () => {
    users[0]!.apple_sub = 'apple-sub-OTHER';
    expect(await code(authService.appleSignIn('tok', 'nonce'))).toBe('409:apple_linked_elsewhere');
  });

  it('relay email, unverified email or no email never match by email: 404, no sign-up', async () => {
    users[0]!.email = 'zz@privaterelay.appleid.com';
    identity = apple({ email: 'zz@privaterelay.appleid.com', isPrivateEmail: true });
    expect(await code(authService.appleSignIn('tok', 'n'))).toBe('404:apple_account_not_found');
    users[0]!.email = 'asha@example.com';
    identity = apple({ emailVerified: false });
    expect(await code(authService.appleSignIn('tok', 'n'))).toBe('404:apple_account_not_found');
    identity = apple({ email: null, emailVerified: false });
    expect(await code(authService.appleSignIn('tok', 'n'))).toBe('404:apple_account_not_found');
    expect(users.every((u) => u.apple_sub === null)).toBe(true);
  });

  it('unknown Apple ID: 404 apple_account_not_found (never creates an account)', async () => {
    identity = apple({ email: 'new@example.com' });
    expect(await code(authService.appleSignIn('tok', 'n'))).toBe('404:apple_account_not_found');
    expect(users).toHaveLength(2);
  });
});

describe('connectApple (signed in)', () => {
  beforeEach(() => {
    users = [
      { id: U1, email: 'asha@example.com', apple_sub: null, google_sub: null },
      { id: U2, email: 'b@example.com', apple_sub: 'apple-sub-2', google_sub: null },
    ];
    identity = apple({ email: 'zz@privaterelay.appleid.com', isPrivateEmail: true });
  });

  it('links any Apple ID (relay emails too) to the signed-in account', async () => {
    expect(await authService.connectApple(U1, 'tok', 'n')).toEqual({ connected: true });
    expect(users[0]!.apple_sub).toBe('apple-sub-1');
    // idempotent
    expect(await authService.connectApple(U1, 'tok', 'n')).toEqual({ connected: true });
  });

  it('Apple ID already on another account: 409, never 401', async () => {
    identity = apple({ sub: 'apple-sub-2' });
    expect(await code(authService.connectApple(U1, 'tok', 'n'))).toBe('409:apple_linked_elsewhere');
  });

  it('account already linked to another Apple ID: 409', async () => {
    users[0]!.apple_sub = 'apple-sub-X';
    expect(await code(authService.connectApple(U1, 'tok', 'n'))).toBe('409:apple_linked_elsewhere');
  });
});

describe('authorization code -> Apple refresh token (revoked on account deletion)', () => {
  beforeEach(() => {
    users = [
      { id: U1, email: 'asha@example.com', apple_sub: null, google_sub: 'g-1' },
      { id: U2, email: 'pw@example.com', apple_sub: 'apple-sub-2', google_sub: null },
    ];
    remember.mockClear();
  });

  it('is kept for the account signed in to (by sub, or by Google-proved email)', async () => {
    identity = apple({ sub: 'apple-sub-2', email: null, emailVerified: false });
    await authService.appleSignIn('tok', 'n', 'code-A');
    expect(remember).toHaveBeenLastCalledWith(U2, 'code-A', 'apple-sub-2');
    identity = apple();
    await authService.appleSignIn('tok', 'n', 'code-B');
    expect(remember).toHaveBeenLastCalledWith(U1, 'code-B', 'apple-sub-1');
  });

  it('is never kept when the sign-in is refused', async () => {
    identity = apple({ sub: 'apple-sub-new', email: 'new@example.com' });
    expect(await code(authService.appleSignIn('tok', 'n', 'code-C'))).toBe('404:apple_account_not_found');
    expect(remember).not.toHaveBeenCalled();
  });

  it('connectApple keeps it for the signed-in account after linking (and when already linked)', async () => {
    identity = apple();
    expect(await authService.connectApple(U1, 'tok', 'n', 'code-D')).toEqual({ connected: true });
    expect(remember).toHaveBeenLastCalledWith(U1, 'code-D', 'apple-sub-1');
    expect(await authService.connectApple(U1, 'tok', 'n', 'code-E')).toEqual({ connected: true });
    expect(remember).toHaveBeenLastCalledWith(U1, 'code-E', 'apple-sub-1');
    identity = apple({ sub: 'apple-sub-2' });
    expect(await code(authService.connectApple(U1, 'tok', 'n', 'code-F'))).toBe('409:apple_linked_elsewhere');
    expect(remember).toHaveBeenCalledTimes(2);
  });
});
