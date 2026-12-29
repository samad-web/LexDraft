import { beforeEach, describe, expect, it, vi } from 'vitest';

// build-docs/features/admin-analytics.md: the first event of a session creates
// the session row with its classified channel; heartbeats are throttled.

const q = vi.hoisted(() => ({ calls: [] as { text: string; values: unknown[] }[], rows: [] as unknown[] }));
vi.mock('../../db/client', () => {
  const sql = (strings: TemplateStringsArray, ...values: unknown[]) => {
    q.calls.push({ text: strings.join('$'), values });
    return Promise.resolve(q.rows);
  };
  (sql as unknown as { begin: unknown }).begin = async (fn: (tx: typeof sql) => Promise<unknown>) => fn(sql);
  return { db: () => sql };
});

import { HEARTBEAT_WRITE_EVERY_MS, istDay, shouldWrite, webAnalytics } from '../web-analytics.service';
import { parseBeacon } from '../../lib/track-beacon';

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const beacon = (extra: Record<string, unknown> = {}) =>
  parseBeacon({ vid: 'v_abcdefgh1234', sid: 's_abcdefgh5678', type: 'page_view', path: '/pricing', platform: 'web', w: 1440, ...extra })!;

beforeEach(() => { q.calls.length = 0; q.rows = [{ channel: 'paid_social', user_id: null }]; webAnalytics._reset(); });

describe('webAnalytics.beacon', () => {
  it('creates the session with the classified channel, then logs the page view', async () => {
    await webAnalytics.beacon(beacon({ utm_source: 'instagram', utm_medium: 'paid', utm_campaign: 'dec', fbclid: true }), CHROME);
    expect(q.calls).toHaveLength(2);
    const [insert, event] = q.calls;
    expect(insert!.text).toContain('insert into web_sessions');
    expect(insert!.text).toContain('on conflict (sid)');
    expect(insert!.values.slice(0, 8)).toEqual(['s_abcdefgh5678', 'v_abcdefgh1234', null, 'paid_social', 'instagram', 'paid', 'dec', null]);
    expect(insert!.values).toContain('/pricing');
    expect(insert!.values).toContain('desktop');
    expect(insert!.values).not.toContain(CHROME);
    expect(event!.text).toContain('insert into web_events');
    expect(event!.values).toEqual(['s_abcdefgh5678', 'v_abcdefgh1234', null, 'page_view', '/pricing']);
  });

  it('anonymous: the session keeps any user it has and links nothing else', async () => {
    await webAnalytics.beacon(beacon(), CHROME);
    expect(q.calls[0]!.text).toContain('user_id = coalesce(web_sessions.user_id, excluded.user_id)');
    expect(q.calls.map((c) => c.text).join('\n')).not.toContain('update web_sessions set user_id');
  });

  it('signed in (app or web): a new session is the user\'s, with the visitor\'s earlier anonymous visits', async () => {
    const uid = '33333333-3333-4333-8333-333333333333';
    q.rows = [{ channel: 'app', user_id: uid, created: true }];
    await webAnalytics.beacon(beacon({ platform: 'ios' }), CHROME, uid);
    const [insert, linkS, linkE, event] = q.calls;
    expect(insert!.values[2]).toBe(uid);
    expect(linkS!.text).toContain('update web_sessions set user_id');
    expect(linkS!.values).toEqual([uid, 'v_abcdefgh1234']);
    expect(linkE!.text).toContain('update web_events set user_id');
    expect(event!.values).toEqual(['s_abcdefgh5678', 'v_abcdefgh1234', uid, 'page_view', '/pricing']);
  });

  it('signed in, session already known: no re-linking', async () => {
    const uid = '33333333-3333-4333-8333-333333333333';
    q.rows = [{ channel: 'app', user_id: uid, created: false }];
    await webAnalytics.beacon(beacon(), CHROME, uid);
    expect(q.calls).toHaveLength(2);
  });

  it('a heartbeat beacon moves the session along without an event row', async () => {
    await webAnalytics.beacon(beacon({ type: 'heartbeat' }), CHROME);
    expect(q.calls).toHaveLength(1);
  });

  it('admin pages are never recorded', async () => {
    await webAnalytics.beacon(beacon({ path: '/admin/analytics' }), CHROME);
    expect(q.calls).toHaveLength(0);
  });

  it('a sid sent with another vid (no row back) logs nothing', async () => {
    q.rows = [];
    await webAnalytics.beacon(beacon(), CHROME);
    expect(q.calls).toHaveLength(1);
  });
});

describe('webAnalytics.heartbeat', () => {
  const hb = { vid: 'v_abcdefgh1234', sid: 's_abcdefgh5678', path: '/app/cases/5d4bef59-1234-4abc-8def-0123456789ab', platform: 'android' as const };

  it('first heartbeat: last_seen_at, activity day, session upsert and links earlier visits', async () => {
    await webAnalytics.heartbeat('11111111-1111-4111-8111-111111111111', hb, CHROME);
    const text = q.calls.map((c) => c.text).join('\n');
    expect(text).toContain('update users set last_seen_at');
    expect(text).toContain('insert into user_activity_days');
    expect(text).toContain('insert into web_sessions');
    expect(text).toContain('update web_sessions set user_id');
    const live = await webAnalytics.liveNow();
    expect(live.usersOnline).toBe(1);
    expect(live.users[0]).toMatchObject({ platform: 'android', path: '/app/cases/:id' });
  });

  it('is throttled: the next heartbeat in the same session writes nothing', async () => {
    await webAnalytics.heartbeat('22222222-2222-4222-8222-222222222222', hb, CHROME);
    const n = q.calls.length;
    await webAnalytics.heartbeat('22222222-2222-4222-8222-222222222222', hb, CHROME);
    expect(q.calls.length).toBe(n);
  });

  it('shouldWrite: new session, new platform, new IST day or 4 minutes later', () => {
    const now = Date.parse('2026-12-29T10:00:00Z');
    const prev = { at: now - 60_000, sid: 's1', day: istDay(now), platform: 'web' as const };
    expect(shouldWrite(undefined, now, 's1', 'web')).toBe(true);
    expect(shouldWrite(prev, now, 's1', 'web')).toBe(false);
    expect(shouldWrite(prev, now, 's2', 'web')).toBe(true);
    expect(shouldWrite(prev, now, 's1', 'ios')).toBe(true);
    expect(shouldWrite({ ...prev, day: '2026-12-28' }, now, 's1', 'web')).toBe(true);
    expect(shouldWrite({ ...prev, at: now - HEARTBEAT_WRITE_EVERY_MS }, now, 's1', 'web')).toBe(true);
  });
});
