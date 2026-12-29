/**
 * Records visits and signed-in activity (build-docs/features/admin-analytics.md).
 *
 *   beacon()     public POST /api/t: the first event of a session creates the
 *                web_sessions row with its channel; page views add a web_events row.
 *                A signed-in client's beacon (Bearer header, checked by the route)
 *                links the session, and the visitor's earlier visits, to the user.
 *   heartbeat()  signed-in POST /api/t/active: users.last_seen_at,
 *                user_activity_days, links the session (and the visitor's
 *                earlier visits) to the user. Database writes are throttled.
 *   liveNow()    the in-memory "who is here in the last 5 minutes" map, plus
 *                the database for anonymous visitors.
 *
 * Never throws to the caller: a failed analytics write is logged and dropped.
 */
import type { AdminLiveNow, TrafficChannel, TrafficPlatform } from '@lexdraft/types';
import { db } from '../db/client';
import { internalUser } from '../lib/internal-accounts';
import { logger } from '../logger';
import { cleanPath, deviceClass, sessionStartOf, type BeaconSchema, type Heartbeat } from '../lib/track-beacon';
import type { z } from 'zod';

export const LIVE_WINDOW_MS = 5 * 60_000;
/** A signed-in user's database row is written at most this often (plus on a new session / new day). */
export const HEARTBEAT_WRITE_EVERY_MS = 4 * 60_000;
const LIVE_MAX = 20_000;

interface LiveVisitor { path: string | null; at: number; userId: string | null; channel: TrafficChannel | null }
interface LiveUser { platform: TrafficPlatform; path: string | null; at: number; vid: string }

/** vid -> last seen (anonymous and signed in). */
const visitors = new Map<string, LiveVisitor>();
/** userId -> last heartbeat. */
const users = new Map<string, LiveUser>();
/** userId -> last database write (throttle). */
const lastWrite = new Map<string, { at: number; sid: string; day: string; platform: TrafficPlatform }>();

function prune(now: number): void {
  if (visitors.size < LIVE_MAX && users.size < LIVE_MAX && lastWrite.size < LIVE_MAX) return;
  for (const [k, v] of visitors) if (now - v.at > LIVE_WINDOW_MS) visitors.delete(k);
  for (const [k, v] of users) if (now - v.at > LIVE_WINDOW_MS) users.delete(k);
  for (const [k, v] of lastWrite) if (now - v.at > HEARTBEAT_WRITE_EVERY_MS * 4) lastWrite.delete(k);
}

/** Asia/Kolkata calendar day of `ms`. */
export const istDay = (ms: number): string => new Date(ms + 330 * 60_000).toISOString().slice(0, 10);

/** Whether this heartbeat should reach the database (pure, for tests). */
export function shouldWrite(prev: { at: number; sid: string; day: string; platform: TrafficPlatform } | undefined,
  now: number, sid: string, platform: TrafficPlatform): boolean {
  if (!prev) return true;
  return prev.sid !== sid || prev.platform !== platform || prev.day !== istDay(now) || now - prev.at >= HEARTBEAT_WRITE_EVERY_MS;
}

type Beacon = z.infer<typeof BeaconSchema>;

export const webAnalytics = {
  /**
   * `userId`: the signed-in customer who sent it (the route read their Bearer
   * header; null for anonymous visitors). The session gets that user if it has
   * none yet (never replaced), and when it is the session's first event the
   * visitor's earlier anonymous visits become theirs too, the same linking the
   * heartbeat does. The native apps need this: their page views reach the
   * server even when a heartbeat does not.
   */
  async beacon(b: Beacon, ua: string | undefined, userId: string | null = null): Promise<void> {
    const now = Date.now();
    const path = cleanPath(b.path);
    // Admin pages are never tracked; a beacon from one is dropped whole.
    if (path === null && b.type !== 'heartbeat') return;
    const start = sessionStartOf(b, ua);
    const prev = visitors.get(b.vid);
    visitors.set(b.vid, { path: path ?? prev?.path ?? null, at: now, userId: userId ?? prev?.userId ?? null, channel: prev?.channel ?? start.channel });
    prune(now);
    const sql = db();
    if (!sql) return;
    const pv = b.type === 'page_view' ? 1 : 0;
    try {
      // First event of a session creates it; later ones only move it along.
      // A sid sent with someone else's vid does nothing.
      const rows = await sql<{ channel: TrafficChannel; user_id: string | null; created: boolean }[]>`
        insert into web_sessions (sid, vid, user_id, channel, source, medium, campaign, term, content, ref_host, ref_code,
                                  landing_path, platform, device, page_views)
        values (${b.sid}, ${b.vid}, ${userId}::uuid, ${start.channel}, ${start.source}, ${start.medium}, ${start.campaign}, ${start.term},
                ${start.content}, ${start.refHost}, ${start.refCode}, ${start.landingPath}, ${start.platform}, ${start.device}, ${pv})
        on conflict (sid) do update set last_at = now(), page_views = web_sessions.page_views + excluded.page_views,
          user_id = coalesce(web_sessions.user_id, excluded.user_id)
          where web_sessions.vid = excluded.vid
        returning channel, user_id, (xmax = 0) as created`;
      const s = rows[0];
      if (!s) return;
      const live = visitors.get(b.vid);
      if (live) live.channel = s.channel;
      if (userId && s.user_id === userId && s.created) {
        // A new signed-in session: this browser's / app's earlier anonymous visits are this user's.
        await sql`update web_sessions set user_id = ${userId}::uuid where vid = ${b.vid} and user_id is null`;
        await sql`update web_events set user_id = ${userId}::uuid where vid = ${b.vid} and user_id is null
                  and at > now() - interval '90 days'`;
      }
      if (b.type !== 'heartbeat') {
        await sql`insert into web_events (sid, vid, user_id, type, path)
                  values (${b.sid}, ${b.vid}, ${s.user_id}, ${b.type}, ${path})`;
      }
    } catch (err) {
      logger.warn({ err }, 'analytics beacon not saved');
    }
  },

  /** Signed-in activity. The caller has already left out superadmins and act-as sessions. */
  async heartbeat(userId: string, h: Heartbeat, ua: string | undefined): Promise<void> {
    const now = Date.now();
    const path = cleanPath(h.path);
    users.set(userId, { platform: h.platform, path, at: now, vid: h.vid });
    const prevVisitor = visitors.get(h.vid);
    visitors.set(h.vid, { path: path ?? prevVisitor?.path ?? null, at: now, userId, channel: prevVisitor?.channel ?? null });
    prune(now);
    const prev = lastWrite.get(userId);
    if (!shouldWrite(prev, now, h.sid, h.platform)) return;
    lastWrite.set(userId, { at: now, sid: h.sid, day: istDay(now), platform: h.platform });
    const sql = db();
    if (!sql) return;
    const newSession = !prev || prev.sid !== h.sid;
    const appChannel: TrafficChannel = h.platform === 'web' ? 'direct' : 'app';
    const source = h.platform === 'web' ? '(direct)' : `(${h.platform} app)`;
    const device = deviceClass(h.w, ua, h.platform);
    try {
      await sql.begin(async (tx) => {
        await tx`update users set last_seen_at = now() where id = ${userId}::uuid`;
        await tx`
          insert into user_activity_days (user_id, day, platform)
          values (${userId}::uuid, (now() at time zone 'Asia/Kolkata')::date, ${h.platform})
          on conflict (user_id, day, platform) do update set last_at = now()`;
        // The session exists already when a page-view beacon got through; if
        // not (blocked), the heartbeat starts it with the app / direct channel.
        await tx`
          insert into web_sessions (sid, vid, user_id, channel, source, landing_path, platform, device)
          values (${h.sid}, ${h.vid}, ${userId}::uuid, ${appChannel}, ${source}, ${path}, ${h.platform}, ${device})
          on conflict (sid) do update set last_at = now(), user_id = coalesce(web_sessions.user_id, excluded.user_id)
            where web_sessions.vid = excluded.vid`;
        if (newSession) {
          // Earlier anonymous visits from this browser / app become this user's.
          await tx`update web_sessions set user_id = ${userId}::uuid where vid = ${h.vid} and user_id is null`;
          await tx`update web_events set user_id = ${userId}::uuid where vid = ${h.vid} and user_id is null
                   and at > now() - interval '90 days'`;
        }
      });
    } catch (err) {
      lastWrite.delete(userId);
      logger.warn({ err }, 'analytics heartbeat not saved');
    }
  },

  async liveNow(): Promise<AdminLiveNow> {
    const now = Date.now();
    const cutoff = now - LIVE_WINDOW_MS;
    const liveUsers = [...users].filter(([, u]) => u.at >= cutoff);
    const userVids = new Set(liveUsers.map(([, u]) => u.vid));
    const liveVisitors = [...visitors].filter(([vid, v]) => v.at >= cutoff && !v.userId && !userVids.has(vid));

    const pageCount = new Map<string, number>();
    for (const [, u] of liveUsers) if (u.path) pageCount.set(u.path, (pageCount.get(u.path) ?? 0) + 1);
    for (const [, v] of liveVisitors) if (v.path) pageCount.set(v.path, (pageCount.get(v.path) ?? 0) + 1);

    const sql = db();
    let people = new Map<string, { name: string; email: string; firm_name: string | null; internal: boolean }>();
    let dbVisitors: number | null = null;
    let channels: { channel: TrafficChannel; count: number }[] = [];
    if (sql) {
      try {
        const ids = liveUsers.map(([id]) => id);
        const [rows, anon, ch] = await Promise.all([
          ids.length ? sql<{ id: string; name: string; email: string; firm_name: string | null; internal: boolean }[]>`
            select u.id, u.name, u.email, f.name as firm_name, ${internalUser(sql, 'u')} as internal
            from users u left join firms f on f.id = u.firm_id where u.id = any(${ids}::uuid[])` : Promise.resolve([]),
          sql<{ n: number }[]>`
            select count(distinct vid)::int as n from web_sessions
            where last_at > now() - interval '5 minutes' and user_id is null`,
          sql<{ channel: TrafficChannel; n: number }[]>`
            select s.channel, count(distinct s.vid)::int as n from web_sessions s
            left join users u on u.id = s.user_id
            where s.last_at > now() - interval '5 minutes' and (u.id is null or not ${internalUser(sql, 'u')})
            group by s.channel order by n desc`,
        ]);
        people = new Map(rows.map((r) => [r.id, r]));
        dbVisitors = anon[0]?.n ?? 0;
        channels = ch.map((r) => ({ channel: r.channel, count: r.n }));
      } catch (err) {
        logger.warn({ err }, 'analytics live: database not reachable, memory only');
      }
    }
    if (!channels.length) {
      const c = new Map<TrafficChannel, number>();
      for (const [, v] of liveVisitors) if (v.channel) c.set(v.channel, (c.get(v.channel) ?? 0) + 1);
      channels = [...c].map(([channel, count]) => ({ channel, count })).sort((a, b) => b.count - a.count);
    }
    const list = liveUsers
      .filter(([id]) => !people.get(id)?.internal)
      .sort((a, b) => b[1].at - a[1].at)
      .map(([id, u]) => ({
        userId: id,
        name: people.get(id)?.name ?? '',
        email: people.get(id)?.email ?? '',
        firmName: people.get(id)?.firm_name ?? null,
        platform: u.platform,
        path: u.path,
        lastSeenAt: new Date(u.at).toISOString(),
      }));
    return {
      at: new Date(now).toISOString(),
      usersOnline: list.length,
      // The database also sees visitors from before a restart; memory alone after one.
      visitorsOnline: Math.max(dbVisitors ?? 0, liveVisitors.length),
      users: list,
      pages: [...pageCount].map(([path, count]) => ({ path, count })).sort((a, b) => b.count - a.count).slice(0, 20),
      channels,
    };
  },

  /** Tests only. */
  _reset(): void { visitors.clear(); users.clear(); lastWrite.clear(); },
};
