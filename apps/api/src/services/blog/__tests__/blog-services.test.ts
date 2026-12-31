import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { env } from '../../../env';
import { authService } from '../../auth.service';
import { parseBefore } from '../inbox.service';
import { spanOf } from '../numbers.service';
import { NewPassword, codeHash, emailHint, readSession, signSession } from '../staff.service';

// build-docs/features/blog-manager.md: sign-in rules that need no database.

const ID = '11111111-2222-4333-8444-555555555555';

describe('blog session token', () => {
  it('reads its own token', () => { expect(readSession(signSession(ID, 3))).toEqual({ id: ID, version: 3 }); });
  it('refuses every other token', () => {
    const claims = { sub: ID, sv: 3 };
    for (const t of [undefined, '', 'x', `${signSession(ID, 3)}x`,
      jwt.sign(claims, env.JWT_SECRET, { audience: 'difai-blog-manager' }), // the key of DifAi accounts
      jwt.sign(claims, '', { algorithm: 'none', audience: 'difai-blog-manager' })]) expect(readSession(t)).toBeNull();
  });
  it('does not open DifAi: authService refuses it', () => { expect(() => authService.verify(signSession(ID, 1))).toThrow(); });
  it('runs out after 12 hours', () => {
    const c = jwt.decode(signSession(ID, 1)) as jwt.JwtPayload;
    expect(c.exp! - c.iat!).toBe(12 * 3600);
  });
});

describe('sign-in helpers', () => {
  it('a code hash belongs to one challenge', () => {
    expect(codeHash('a', '123456')).toBe(codeHash('a', '123456'));
    expect(codeHash('a', '123456')).not.toBe(codeHash('b', '123456'));
  });
  it('hints at the address without giving it away', () => {
    expect(emailHint('someone@example.test')).toBe('so***@example.test');
    expect(emailHint('abc@example.test')).toBe('a***@example.test');
  });
  it('asks for 12 characters that bcrypt can hold', () => {
    expect(NewPassword.safeParse('long enough 1').success).toBe(true);
    for (const p of ['elevenchars', 'aaaaaaaaaaaaaaa', 'abcde'.repeat(15), 'நீதிமன்றம்'.repeat(3)]) expect(NewPassword.safeParse(p).success).toBe(false);
  });
});

describe('periods and pages', () => {
  it('7 India days ending today, and the 7 before', () => {
    const s = spanOf(7, '2027-01-03');
    expect(s.dates).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
    expect(s.start.toISOString()).toBe('2026-12-20T18:30:00.000Z');
    expect(s.cur.toISOString()).toBe('2026-12-27T18:30:00.000Z');
    expect(s.end.toISOString()).toBe('2027-01-03T18:30:00.000Z');
  });
  it('reads a time or a page mark', () => {
    expect(parseBefore('2026-12-31T10:00:00.000Z')).toEqual({ at: '2026-12-31T10:00:00.000Z', id: null });
    expect(parseBefore(`2026-12-31T10:00:00.123456Z~${ID}`)).toEqual({ at: '2026-12-31T10:00:00.123456Z', id: ID });
    for (const v of ['yesterday', '2026-12-31', '2026-13-45T10:00:00Z', '2026-02-31T10:00:00Z', '2026-12-31T10:00:00Z~1; drop']) expect(parseBefore(v)).toBeNull();
  });
});
