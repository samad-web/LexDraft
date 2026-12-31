/**
 * DifAi Blogs against real Postgres, through the whole app
 * (build-docs/features/blog-manager.md): what readers send, what becomes
 * public, how a blog manager signs in, and what the numbers count.
 */
import { vi } from 'vitest';

const mail = vi.hoisted(() => ({ sent: [] as Array<{ to: string; subject: string; body: string }>, ok: true }));
vi.mock('../../services/email.service', () => ({ emailService: { send: async (m: { to: string; subject: string; body: string }) => { mail.sent.push(m); return mail.ok; } } }));
vi.mock('../../env', async (orig) => {
  const real = await orig<typeof import('../../env')>();
  return { ...real, env: { ...real.env, hasSmtp: true } };
});

import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { BlogGuideDetail, BlogInboxItem, BlogInboxPage, BlogOverview, GuideCommentsResponse } from '@lexdraft/types';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser } from '../../__tests__/integration-fixtures';
import { createApp } from '../../app';
import { addDays, istMidnight, istToday } from '../../lib/analytics-period';
import { authService } from '../../services/auth.service';
import { guideEngagement } from '../../services/blog/guide-engagement.service';
import { _setGuideSlugs } from '../../services/blog/guide-index';
import { blogStaff, signSession } from '../../services/blog/staff.service';

const sql = () => getIntegrationSql();
const PASSWORD = 'correct horse 42';
const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

let server: Server;
let base = '';
let ip = 0;
async function call<T = Record<string, unknown>>(method: string, path: string, body?: unknown, cookie?: string, headers: Record<string, string> = {}) {
  const r = await fetch(`${base}/api${path}`, {
    method,
    headers: { 'user-agent': CHROME, 'x-forwarded-for': `10.1.0.${ip}`, ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  return { status: r.status, body: (text ? JSON.parse(text) : null) as T, setCookie: r.headers.get('set-cookie') };
}
const bm = <T = Record<string, unknown>>(cookie: string | undefined, method: string, path: string, body?: unknown) => call<T>(method, `/blog-manager${path}`, body, cookie);

const lastCode = () => /is (\d{6})\./.exec(mail.sent.at(-1)!.body)![1]!;
async function newStaff(email: string, name = 'Meera Blog'): Promise<void> {
  const { token } = await blogStaff.invite(email, name);
  expect((await bm(undefined, 'POST', '/set-password', { token, password: PASSWORD })).status).toBe(200);
}
async function signIn(email: string): Promise<string> {
  const s = await bm<{ challengeId: string }>(undefined, 'POST', '/sign-in', { email, password: PASSWORD });
  expect(s.status).toBe(200);
  const v = await bm(undefined, 'POST', '/sign-in/verify', { challengeId: s.body.challengeId, code: lastCode() });
  expect(v.status).toBe(200);
  return v.setCookie!.split(';')[0]!;
}

beforeAll(async () => {
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));
beforeEach(() => { ip += 1; mail.sent.length = 0; mail.ok = true; });

describe('sign-in', () => {
  it('invite, password, code, session, sign-out', async () => {
    const { token } = await blogStaff.invite(' Meera@Blogs.test ', 'Meera');
    const [row] = await sql()<{ invite_token_hash: string }[]>`select invite_token_hash from blog_staff where email = 'meera@blogs.test'`;
    expect(row!.invite_token_hash).not.toContain(token);
    // Not set up yet: the same answer as an unknown address.
    expect((await bm(undefined, 'POST', '/sign-in', { email: 'meera@blogs.test', password: PASSWORD })).status).toBe(401);
    expect((await bm(undefined, 'POST', '/set-password', { token, password: 'short' })).body).toMatchObject({ code: 'VALIDATION_ERROR' });
    expect((await bm(undefined, 'POST', '/set-password', { token, password: PASSWORD })).body).toEqual({ ok: true });
    const again = await bm(undefined, 'POST', '/set-password', { token, password: PASSWORD });
    expect([again.status, again.body.code]).toEqual([400, 'invite_invalid']);

    const s = await bm<{ challengeId: string; emailHint: string }>(undefined, 'POST', '/sign-in', { email: 'MEERA@blogs.test', password: PASSWORD });
    expect([s.status, s.body.emailHint, s.setCookie]).toEqual([200, 'me***@blogs.test', null]);
    expect(mail.sent).toHaveLength(1);
    const code = lastCode();
    expect(mail.sent[0]!.subject).not.toContain(code);
    const [stored] = await sql()<{ code_hash: string }[]>`select code_hash from blog_sign_in_codes where id = ${s.body.challengeId}::uuid`;
    expect(stored!.code_hash).toMatch(/^[0-9a-f]{64}$/);
    const v = await bm(undefined, 'POST', '/sign-in/verify', { challengeId: s.body.challengeId, code });
    expect(v.body).toEqual({ id: expect.any(String), name: 'Meera', email: 'meera@blogs.test' });
    expect(v.setCookie).toMatch(/^difai_blog=[^;]+; Max-Age=43200; Path=\/api\/blog-manager; Expires=[^;]+; HttpOnly; SameSite=Strict$/);
    // Once only.
    expect((await bm(undefined, 'POST', '/sign-in/verify', { challengeId: s.body.challengeId, code })).body.code).toBe('code_expired');

    const cookie = v.setCookie!.split(';')[0]!;
    expect((await bm(cookie, 'GET', '/me')).body).toEqual(v.body);
    expect((await bm(cookie, 'POST', '/sign-out', {})).status).toBe(200);
    // The copied cookie is dead too.
    expect((await bm(cookie, 'GET', '/me')).status).toBe(401);
  });

  it('five wrong passwords lock for 15 minutes; every refusal looks the same', async () => {
    await newStaff('lock@blogs.test');
    const seen = new Set<string>();
    const times: number[] = [];
    const attempt = async (email: string, password: string) => {
      const t = Date.now();
      const r = await bm(undefined, 'POST', '/sign-in', { email, password });
      times.push(Date.now() - t);
      seen.add(`${r.status} ${JSON.stringify(r.body)}`);
      return r.status;
    };
    await attempt('nobody@blogs.test', PASSWORD);
    // At once: more guesses than allowed do not get through together.
    await Promise.all(Array.from({ length: 8 }, (_, i) => attempt('lock@blogs.test', `wrong password ${i}`)));
    expect(await attempt('lock@blogs.test', PASSWORD)).toBe(401);
    expect(seen.size).toBe(1);
    expect(Math.min(...times)).toBeGreaterThanOrEqual(390);
    const [row] = await sql()<{ mins: number }[]>`select (extract(epoch from locked_until - now()) / 60)::float as mins from blog_staff where email = 'lock@blogs.test'`;
    expect(row!.mins).toBeGreaterThan(14);
    expect(row!.mins).toBeLessThanOrEqual(15);
    await sql()`update blog_staff set locked_until = now() - interval '1 second' where email = 'lock@blogs.test'`;
    await signIn('lock@blogs.test');
  });

  it('a right password forgets the wrong ones before it', async () => {
    await newStaff('typo@blogs.test');
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < 4; i++) await bm(undefined, 'POST', '/sign-in', { email: 'typo@blogs.test', password: 'nope' });
      await signIn('typo@blogs.test');
    }
  });

  it('codes: 5 tries, 10 minutes, only the newest, at most 5 in 15 minutes', async () => {
    await newStaff('codes@blogs.test');
    const start = async () => (await bm<{ challengeId: string }>(undefined, 'POST', '/sign-in', { email: 'codes@blogs.test', password: PASSWORD })).body.challengeId;
    const verify = (challengeId: string, code: string) => bm(undefined, 'POST', '/sign-in/verify', { challengeId, code });
    const wrong = (code: string) => (code === '000000' ? '000001' : '000000');

    const a = await start(), codeA = lastCode();
    const tries = await Promise.all(Array.from({ length: 7 }, () => verify(a, wrong(codeA))));
    expect(tries.filter((r) => r.body.code === 'code_wrong')).toHaveLength(5);
    expect((await verify(a, codeA)).body.code).toBe('code_expired');

    const b = await start(), codeB = lastCode();
    const [life] = await sql()<{ mins: number }[]>`select (extract(epoch from expires_at - now()) / 60)::float as mins from blog_sign_in_codes where id = ${b}::uuid`;
    expect(life!.mins).toBeGreaterThan(9);
    expect(life!.mins).toBeLessThanOrEqual(10);
    await sql()`update blog_sign_in_codes set expires_at = now() - interval '1 second' where id = ${b}::uuid`;
    expect((await verify(b, codeB)).body.code).toBe('code_expired');

    const c = await start(), codeC = lastCode();
    const d = await start(), codeD = lastCode();
    expect((await verify(c, codeC)).body.code).toBe('code_expired');
    // Twice at the same moment: one session.
    expect((await Promise.all([verify(d, codeD), verify(d, codeD)])).map((r) => r.status).sort()).toEqual([200, 401]);
    ip += 100; // the failures above are close to the limit per address
    expect((await verify('11111111-2222-4333-8444-555555555555', '123456')).body.code).toBe('code_expired');

    await start();
    const sixth = await bm(undefined, 'POST', '/sign-in', { email: 'codes@blogs.test', password: PASSWORD });
    expect([sixth.status, sixth.body.code]).toEqual([429, 'too_many_codes']);
  });

  it('503 mail_failed when the code could not be sent, and that code is dead', async () => {
    await newStaff('mail@blogs.test');
    mail.ok = false;
    const r = await bm(undefined, 'POST', '/sign-in', { email: 'mail@blogs.test', password: PASSWORD });
    expect([r.status, r.body.code]).toEqual([503, 'mail_failed']);
    const [c] = await sql()<{ n: number }[]>`select count(*)::int as n from blog_sign_in_codes c join blog_staff s on s.id = c.staff_id where s.email = 'mail@blogs.test' and used_at is null`;
    expect(c!.n).toBe(0);
  });

  it('invites: the newest works, an old or late one does not; a new password and a removal end sessions', async () => {
    await newStaff('turn@blogs.test');
    const cookie = await signIn('turn@blogs.test');
    const one = await blogStaff.invite('turn@blogs.test', 'Turn');
    const two = await blogStaff.invite('turn@blogs.test', 'Turn');
    expect([one.isNew, two.isNew]).toEqual([false, false]);
    expect((await bm(undefined, 'POST', '/set-password', { token: one.token, password: PASSWORD })).body.code).toBe('invite_invalid');
    // A new link alone changes nothing for a working account.
    expect((await bm(cookie, 'GET', '/me')).status).toBe(200);
    expect((await bm(undefined, 'POST', '/set-password', { token: two.token, password: PASSWORD })).status).toBe(200);
    expect((await bm(cookie, 'GET', '/me')).status).toBe(401);

    const late = await blogStaff.invite('turn@blogs.test', 'Turn');
    expect(Math.round((late.expiresAt.getTime() - Date.now()) / 86_400_000)).toBe(7);
    await sql()`update blog_staff set invite_expires_at = now() - interval '1 second' where email = 'turn@blogs.test'`;
    expect((await bm(undefined, 'POST', '/set-password', { token: late.token, password: PASSWORD })).body.code).toBe('invite_invalid');

    const cookie2 = await signIn('turn@blogs.test');
    expect(await blogStaff.remove('turn@blogs.test')).toBe(true);
    expect(await blogStaff.remove('turn@blogs.test')).toBe(false);
    expect((await bm(cookie2, 'GET', '/me')).status).toBe(401);
    expect((await bm(undefined, 'POST', '/sign-in', { email: 'turn@blogs.test', password: PASSWORD })).status).toBe(401);
    // Invited again: the old password and the old sessions stay dead.
    await blogStaff.invite('turn@blogs.test', 'Turn');
    expect((await bm(undefined, 'POST', '/sign-in', { email: 'turn@blogs.test', password: PASSWORD })).status).toBe(401);
    expect((await bm(cookie2, 'GET', '/me')).status).toBe(401);
    expect((await blogStaff.list()).find((x) => x.email === 'turn@blogs.test')!.state).toBe('invited');
  });

  it('real DifAi accounts open nothing here, and a blog session opens nothing there', async () => {
    const f = await seedFirm('Reader Firm');
    const u = await seedUser(f.id, { isSuperadmin: true });
    const { token } = await authService.sessionFor(u.id);
    expect((await call('GET', '/me', undefined, undefined, { authorization: `Bearer ${token}` })).status).toBe(200); // it is a working token
    expect((await call('GET', '/blog-manager/me', undefined, undefined, { authorization: `Bearer ${token}` })).status).toBe(401);
    expect((await bm(`difai_blog=${token}`, 'GET', '/me')).status).toBe(401);
    // Even a token made with the right key needs a blog_staff row.
    expect((await bm(`difai_blog=${signSession(u.id, 1)}`, 'GET', '/me')).status).toBe(401);
    await newStaff('apart@blogs.test');
    const cookie = await signIn('apart@blogs.test');
    for (const p of ['/me', '/cases', '/admin/overview', '/sales/leads']) {
      expect((await call('GET', p, undefined, cookie, { authorization: `Bearer ${cookie.split('=')[1]}` })).status).toBe(401);
    }
  });
});

describe('comments, responses and the inbox', () => {
  let cookie = '';
  beforeAll(async () => { ip += 1; await newStaff('desk@blogs.test', 'Desk'); cookie = await signIn('desk@blogs.test'); });
  const shown = async (slug: string) => (await call<GuideCommentsResponse>('GET', `/guides/${slug}/comments`)).body.items;

  it('a comment is public only while approved, with replies', async () => {
    const send = (name: string, body: string) => call('POST', '/guides/moderated/comments', { name, body });
    expect(await send('Asha', '<script>alert(1)</script>\u0000 & more')).toMatchObject({ status: 201, body: { ok: true } });
    await send('Binu', 'Second comment');
    expect(await shown('moderated')).toEqual([]);
    const inbox = (await bm<BlogInboxPage>(cookie, 'GET', '/inbox?type=comment&slug=moderated&status=pending')).body;
    expect(inbox.next).toBeNull();
    expect(inbox.items.map((i) => [i.name, i.body, i.status, i.type, i.choice])).toEqual([
      ['Binu', 'Second comment', 'pending', 'comment', null], ['Asha', '<script>alert(1)</script>  & more', 'pending', 'comment', null]]);
    const [binu, asha] = inbox.items as [BlogInboxItem, BlogInboxItem];
    const ok = await bm<BlogInboxItem>(cookie, 'POST', `/comments/${asha.id}/decision`, { status: 'approved' });
    expect([ok.status, ok.body.status]).toEqual([200, 'approved']);
    await bm(cookie, 'POST', `/comments/${binu.id}/decision`, { status: 'rejected' });
    const rep = await bm<BlogInboxItem>(cookie, 'POST', `/comments/${asha.id}/reply`, { body: 'Thank you.' });
    expect([rep.status, rep.body.replies]).toEqual([201, [{ id: expect.any(String), body: 'Thank you.', at: expect.any(String), by: 'Desk' }]]);
    expect(await shown('moderated')).toEqual([{ id: asha.id, name: 'Asha', body: '<script>alert(1)</script>  & more', at: asha.at,
      replies: [{ id: rep.body.replies[0]!.id, body: 'Thank you.', at: rep.body.replies[0]!.at }] }]);
    await bm(cookie, 'POST', `/comments/${asha.id}/decision`, { status: 'pending' });
    expect(await shown('moderated')).toEqual([]);
  });

  it('a response is private and is marked done and undone', async () => {
    await call('POST', '/guides/moderated/responses', { body: 'Listing takes hours', choice: 'not_helpful' });
    const [r] = (await bm<BlogInboxPage>(cookie, 'GET', '/inbox?type=response&slug=moderated')).body.items;
    expect(r).toMatchObject({ type: 'response', name: null, body: 'Listing takes hours', choice: 'not_helpful', status: 'pending', replies: [] });
    expect((await bm<BlogInboxItem>(cookie, 'POST', `/responses/${r!.id}/done`, { done: true })).body.status).toBe('approved');
    expect((await bm<BlogInboxPage>(cookie, 'GET', '/inbox?type=response&slug=moderated&status=pending')).body.items).toEqual([]);
    expect((await bm<BlogInboxItem>(cookie, 'POST', `/responses/${r!.id}/done`, { done: false })).body.status).toBe('pending');
    expect(await shown('moderated')).toEqual([]);
  });

  it('comments, notes and single replies can be deleted for good', async () => {
    await call('POST', '/guides/moderated/comments', { name: 'Gone', body: 'Please remove me' });
    await call('POST', '/guides/moderated/responses', { body: 'Remove this too' });
    const items = (await bm<BlogInboxPage>(cookie, 'GET', '/inbox?slug=moderated&status=pending')).body.items;
    const c = items.find((i) => i.body === 'Please remove me')!, r = items.find((i) => i.body === 'Remove this too')!;
    const withReply = (await bm<BlogInboxItem>(cookie, 'POST', `/comments/${c.id}/reply`, { body: 'A mistke' })).body;
    const after = await bm<BlogInboxItem>(cookie, 'POST', `/replies/${withReply.replies[0]!.id}/delete`, {});
    expect([after.status, after.body.id, after.body.replies]).toEqual([200, c.id, []]);
    expect((await bm(cookie, 'POST', `/replies/${withReply.replies[0]!.id}/delete`, {})).status).toBe(404);
    for (const p of [`/comments/${c.id}/delete`, `/responses/${r.id}/delete`]) {
      expect((await bm(undefined, 'POST', p, {})).status).toBe(401);
      expect((await bm(cookie, 'POST', p, {})).body).toEqual({ ok: true });
      expect((await bm(cookie, 'POST', p, {})).status).toBe(404);
    }
    expect(await sql()`select 1 from guide_comments where id = ${c.id}::uuid union all select 1 from guide_responses where id = ${r.id}::uuid`).toHaveLength(0);
  });

  it('after 13 months: events, notes and comments off the site go; what shows on the site stays', async () => {
    await sql()`insert into guide_comments (slug, name, body, status, created_at) select 'aged', s, 'Old words', s, now() - interval '14 months' from unnest(array['pending', 'approved', 'rejected']) s`;
    await sql()`insert into guide_responses (slug, body, created_at) values ('aged', 'Old', now() - interval '14 months'), ('aged', 'Newer', now() - interval '12 months')`;
    await sql()`insert into guide_events (sid, vid, slug, kind, at) values ('s', 'v', 'aged', 'share', now() - interval '14 months'), ('s', 'v', 'aged', 'share', now() - interval '12 months')`;
    expect(await guideEngagement.purgeOld()).toBe(4);
    expect((await sql()`select status as v from guide_comments where slug = 'aged' union all select body from guide_responses where slug = 'aged'`).map((x) => x.v)).toEqual(['approved', 'Newer']);
  });

  it('only on a blog that exists', async () => {
    _setGuideSlugs(['real-guide']);
    expect((await call('POST', '/guides/no-such-guide/comments', { name: 'Asha', body: 'Hello there' })).status).toBe(404);
    expect((await call('POST', '/guides/no-such-guide/responses', { body: 'Hello there' })).status).toBe(404);
    expect((await call('POST', '/guides/real-guide/comments', { name: 'Asha', body: 'Hello there' })).status).toBe(201);
    _setGuideSlugs(null);
  });

  it('no column for the network address or browser, and the trap stores nothing', async () => {
    const cols = await sql()<{ c: string }[]>`select column_name as c from information_schema.columns
      where table_schema = current_schema() and table_name in ('guide_events', 'guide_comments', 'guide_responses')`;
    // A name never sits beside a visitor id.
    expect(await sql()`select 1 from information_schema.columns where table_schema = current_schema()
      and table_name in ('guide_comments', 'guide_responses') and column_name in ('vid', 'sid')`).toHaveLength(0);
    expect([...new Set(cols.map((x) => x.c))].sort()).toEqual(['at', 'body', 'choice', 'created_at', 'decided_at', 'decided_by', 'done_at', 'done_by',
      'id', 'kind', 'name', 'ok', 'q', 'sid', 'slug', 'status', 'vid']);
    expect((await call('POST', '/guides/trapped/comments', { name: 'Bot', body: 'Buy now please', website: 'x' })).status).toBe(201);
    expect(await sql()`select 1 from guide_comments where slug = 'trapped'`).toHaveLength(0);
  });

  it('pages of 50 with nothing skipped or repeated, even in the same instant', async () => {
    await sql()`insert into guide_comments (slug, name, body, created_at)
      select 'paged', 'P', 'Comment number ' || i, '2026-12-01T00:00:00Z'::timestamptz + (i / 40) * interval '1 microsecond' from generate_series(1, 120) i`;
    const seen: string[] = [];
    const sizes: number[] = [];
    let next: string | null = '';
    while (next !== null) {
      const p: BlogInboxPage = (await bm<BlogInboxPage>(cookie, 'GET', `/inbox?slug=paged&before=${encodeURIComponent(next)}`)).body;
      seen.push(...p.items.map((i) => i.id));
      sizes.push(p.items.length);
      next = p.next;
    }
    expect([sizes, new Set(seen).size]).toEqual([[50, 50, 20], 120]);
    // A plain time works too.
    expect((await bm<BlogInboxPage>(cookie, 'GET', '/inbox?slug=paged&before=2026-11-30T00:00:00.000Z')).body.items).toEqual([]);
  });

  it('404 for what is not there, 400 for what makes no sense', async () => {
    const id = '11111111-2222-4333-8444-555555555555';
    const st = async (m: string, p: string, b?: unknown) => (await bm(cookie, m, p, b)).status;
    expect(await st('POST', `/comments/${id}/decision`, { status: 'approved' })).toBe(404);
    expect(await st('POST', `/comments/${id}/reply`, { body: 'Hello' })).toBe(404);
    expect(await st('POST', `/responses/${id}/done`, { done: true })).toBe(404);
    expect(await st('POST', '/comments/1/decision', { status: 'approved' })).toBe(404);
    expect(await st('GET', '/nothing')).toBe(404);
    expect(await st('POST', `/comments/${id}/decision`, { status: 'live' })).toBe(400);
    expect(await st('GET', '/overview?days=8')).toBe(400);
    expect(await st('GET', '/inbox?type=users')).toBe(400);
    expect(await st('GET', '/inbox?before=now')).toBe(400);
  });
});

describe('the numbers', () => {
  let cookie = '';
  const today = istToday();
  /** Noon in India, `ago` days back (today: a second ago, so it is never in the future). */
  const at = (ago: number) => (ago === 0 ? new Date(Math.max(Date.now() - 1000, istMidnight(today).getTime())) : new Date(istMidnight(addDays(today, -ago)).getTime() + 12 * 3_600_000));
  const ev = (slug: string, vid: string, kind: string, ago: number, o: { q?: string; choice?: string; ok?: boolean } = {}) => sql()`
    insert into guide_events (sid, vid, slug, kind, q, choice, ok, at) values ('s', ${vid}, ${slug}, ${kind}, ${o.q ?? null}, ${o.choice ?? null}, ${o.ok ?? null}, ${at(ago)})`;
  const view = (path: string, vid: string, ago: number, user: string | null = null) => sql()`
    insert into web_events (sid, vid, user_id, type, path, at) values ('s', ${vid}, ${user}, 'page_view', ${path}, ${at(ago)})`;

  beforeAll(async () => {
    ip += 1;
    await newStaff('numbers@blogs.test');
    cookie = await signIn('numbers@blogs.test');
    await sql()`truncate guide_events, guide_comments, guide_responses cascade`;
    _setGuideSlugs(['bail', 'notice', 'quiet', 'mood', 'mood-two']);
    // This week: two readers of 'bail', one of them also reads 'notice'.
    await view('/bail', 'r1', 0); await view('/bail', 'r1', 1); await view('/bail', 'r2', 1); await view('/notice', 'r1', 2);
    // Not a guide, and not in the period.
    await view('/pricing', 'r3', 0); await view('/bail', 'r1', 9); await view('/bail', 'r1', 40);
    // DifAi's own people, signed in or in the same browser before that.
    const f = await seedFirm('DifAi'); const own = await seedUser(f.id, { isSuperadmin: true });
    await sql()`insert into web_sessions (sid, vid, user_id, channel, source, platform) values ('own', 'own1', ${own.id}::uuid, 'direct', '(direct)', 'web')`;
    await view('/bail', 'own1', 0, own.id); await view('/bail', 'own1', 1);
    await ev('bail', 'own1', 'check', 0, { q: 'q1', choice: 'a', ok: true });
    await ev('mood', 'own1', 'reaction', 0, { q: 'guide', choice: 'love' });
    // r2 answered q1 before this week, so the answer in it does not count. r1 answers q1 wrong, then right: the first counts.
    await ev('bail', 'r2', 'check', 9, { q: 'q1', choice: 'a', ok: true });
    await ev('bail', 'r2', 'check', 1, { q: 'q1', choice: 'b', ok: false });
    await ev('bail', 'r1', 'check', 1, { q: 'q1', choice: 'b', ok: false });
    await ev('bail', 'r1', 'check', 0, { q: 'q1', choice: 'a', ok: true });
    await ev('bail', 'r1', 'check', 0, { q: 'q2', choice: 'c', ok: true });
    await ev('bail', 'r1', 'check_done', 0, { choice: '1' }); await ev('bail', 'r1', 'check_done', 0, { choice: '3' });
    await ev('bail', 'r1', 'path', 0, { choice: 'late' }); await ev('bail', 'r2', 'path', 0, { choice: 'late' });
    await ev('bail', 'r2', 'need', 0, { choice: 'n1' }); await ev('bail', 'r2', 'need', 0, { choice: 'n2' });
    await ev('bail', 'r1', 'pdf', 0, { choice: 'guide' }); await ev('bail', 'r1', 'pdf', 0, { choice: 'guide' });
    await ev('notice', 'r1', 'share', 2);
    await ev('made-up-slug', 'r9', 'share', 0);
    await sql()`insert into guide_comments (slug, name, body, created_at) values ('notice', 'R4', 'Hello there', ${at(0)}), ('notice', 'No id', 'Hello again', ${at(0)})`;
    await sql()`insert into guide_responses (slug, body, created_at, done_at) values ('bail', 'I need this', ${at(0)}, null), ('bail', 'Old and done', ${at(9)}, now())`;
  });
  afterAll(() => { _setGuideSlugs(null); });

  it('overview: guides only, DifAi left out, first answers, the period before', async () => {
    const o = (await bm<BlogOverview>(cookie, 'GET', '/overview?days=7')).body;
    expect(o.totals).toEqual({ views: 4, visitors: 2, engaged: 2, answers: 2, checksFinished: 1, paths: 2, needs: 1, pdfs: 2, shares: 1, comments: 2, responses: 1, reactions: 0 });
    expect(o.previous).toEqual({ views: 1, visitors: 1, engaged: 1, answers: 1, checksFinished: 0, paths: 0, needs: 0, pdfs: 0, shares: 0, comments: 0, responses: 1, reactions: 0 });
    expect(o.guides).toEqual([
      { slug: 'bail', views: 3, visitors: 2, engaged: 2, answers: 2, checksFinished: 1, paths: 2, needs: 1, pdfs: 2, shares: 0, comments: 0, responses: 1, reactions: 0 },
      { slug: 'notice', views: 1, visitors: 1, engaged: 1, answers: 0, checksFinished: 0, paths: 0, needs: 0, pdfs: 0, shares: 1, comments: 2, responses: 0, reactions: 0 },
    ]);
    expect(o.byDay.map((d) => d.day)).toEqual([6, 5, 4, 3, 2, 1, 0].map((n) => addDays(today, -n)));
    expect(o.byDay.slice(4)).toEqual([
      { day: addDays(today, -2), views: 1, engaged: 1, answers: 0 },
      { day: addDays(today, -1), views: 2, engaged: 2, answers: 1 },
      { day: today, views: 1, engaged: 2, answers: 1 },
    ]);
    expect(o.waiting).toEqual({ comments: 2, responses: 1 });
    expect(o.reactions).toEqual([]);
    expect(o.byGuide).toEqual([{ slug: 'bail', needs: [{ choice: 'n1', readers: 1 }], reactions: [] }]);
    const month = (await bm<BlogOverview>(cookie, 'GET', '/overview')).body;
    expect([month.days, month.totals.answers, month.previous.views, month.byDay.length]).toEqual([30, 3, 1, 30]);
  });

  it('one guide: each reader once per question', async () => {
    const d = (await bm<BlogGuideDetail>(cookie, 'GET', '/guides/bail?days=7')).body;
    expect(d).toMatchObject({
      slug: 'bail', days: 7, totals: { views: 3, visitors: 2, engaged: 2, answers: 2 },
      score: [{ right: 1, readers: 1 }], pathEnds: [{ end: 'late', readers: 2 }], needs: [{ choice: 'n1', readers: 1 }], reactions: [],
    });
    expect(d.answers).toEqual([{ q: 'q1', choice: 'b', readers: 1, ok: false }, { q: 'q2', choice: 'c', readers: 1, ok: true }]);
    const none = (await bm<BlogGuideDetail>(cookie, 'GET', '/guides/never-read')).body;
    expect([none.days, none.totals.views, none.answers]).toEqual([30, 0, []]);
  });

  it('without the list of guides: those readers did something on', async () => {
    _setGuideSlugs(null);
    const o = (await bm<BlogOverview>(cookie, 'GET', '/overview?days=7')).body;
    expect(o.guides.map((g) => g.slug)).toEqual(['bail', 'notice', 'made-up-slug']);
    _setGuideSlugs(['bail', 'notice', 'quiet', 'mood', 'mood-two']);
  });

  it('a beacon ends up in the numbers', async () => {
    const send = (o: object) => fetch(`${base}/api/guides/events`, { method: 'POST', headers: { 'user-agent': CHROME, 'content-type': 'text/plain' },
      body: JSON.stringify({ vid: 'live-reader', sid: 's1', slug: 'quiet', ...o }) });
    expect((await send({ kind: 'reaction', q: 'guide', choice: 'angry' })).status).toBe(204);
    expect((await send({ kind: 'reaction', q: 'top', choice: 'love' })).status).toBe(204);
    expect((await send({ kind: 'check', q: 'q1', choice: 'a', ok: true })).status).toBe(204);
    await vi.waitFor(async () => {
      const d = (await bm<BlogGuideDetail>(cookie, 'GET', '/guides/quiet?days=7')).body;
      expect([d.answers, d.reactions]).toEqual([[{ q: 'q1', choice: 'a', readers: 1, ok: true }], []]);
    });
    expect(await sql()`select 1 from guide_events where slug = 'quiet' and kind = 'reaction'`).toHaveLength(0);
  });

  it('reactions: the last one counts, each place apart, each reader once', async () => {
    const react = (slug: string, vid: string, q: string, choice: string, ago = 0) => ev(slug, vid, 'reaction', ago, { q, choice });
    // Changes their mind under the test; the end of the blog is a separate vote.
    await react('mood', 'm1', 'check', 'confused', 1); await react('mood', 'm1', 'check', 'helpful'); await react('mood', 'm1', 'guide', 'not_helpful');
    await react('mood', 'm2', 'check', 'helpful'); await react('mood-two', 'm1', 'check', 'helpful');
    // Last week's vote was changed this week: it counts now, once.
    await react('mood', 'm3', 'guide', 'love', 9); await react('mood', 'm3', 'guide', 'confused');
    const d = (await bm<BlogGuideDetail>(cookie, 'GET', '/guides/mood?days=7')).body;
    expect(d.reactions).toEqual([
      { place: 'check', reaction: 'helpful', readers: 2 },
      { place: 'guide', reaction: 'confused', readers: 1 }, { place: 'guide', reaction: 'not_helpful', readers: 1 },
    ]);
    expect(d.totals).toMatchObject({ reactions: 3, engaged: 3, answers: 0 });
    const o = (await bm<BlogOverview>(cookie, 'GET', '/overview?days=7')).body;
    expect(o.reactions).toEqual(d.reactions); // m1 pressed "helpful" on two blogs: one reader
    expect([o.totals.reactions, o.previous.reactions]).toEqual([3, 0]);
    expect(o.guides.filter((g) => g.reactions).map((g) => [g.slug, g.reactions])).toEqual([['mood', 3], ['mood-two', 1]]);
    expect(o.byGuide.filter((g) => g.slug.startsWith('mood'))).toEqual([
      { slug: 'mood', needs: [], reactions: d.reactions },
      { slug: 'mood-two', needs: [], reactions: [{ place: 'check', reaction: 'helpful', readers: 1 }] },
    ]);
  });
});
