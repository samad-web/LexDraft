import webpush from 'web-push';
import { db } from '../db/client';
import { env } from '../env';
import { BadRequestError } from '../lib/errors';
import { logger } from '../logger';
import { fcmEnabled, sendFcm } from '../lib/fcm';
import { apnsEnabled, isApnsDeviceToken, sendApns } from '../lib/apns';

// =============================================================================
// web-push (owner 2026-11-19, build-docs/features/web-push.md): every in-app
// notification is also shown in the phone/computer notification bar on the
// devices where the user turned it on. Needs VAPID keys in the server env;
// without them everything here is a quiet no-op.
// =============================================================================

export const pushEnabled = (): boolean => !!(env.VAPID_PUBLIC_KEY.trim() && env.VAPID_PRIVATE_KEY.trim());

let configured = false;
function configure(): boolean {
  if (!pushEnabled()) return false;
  if (!configured) {
    webpush.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY.trim(), env.VAPID_PRIVATE_KEY.trim());
    configured = true;
  }
  return true;
}

export interface PushSubscriptionInput { endpoint: string; keys: { p256dh: string; auth: string } }

/** Only real push services over https; never a plain-http or odd URL. */
function assertEndpoint(endpoint: string): void {
  let u: URL;
  try { u = new URL(endpoint); } catch { throw new BadRequestError('Invalid push subscription.'); }
  if (u.protocol !== 'https:') throw new BadRequestError('Invalid push subscription.');
}

/** Sales dashboard links (sales-team.md): /sales, /sales/..., and the owner's
 *  /admin/sales pipeline. Same-site paths only. */
const SALES_URL = /^(?!.*\.\.)\/(?:admin\/)?sales(?:[/?#][^\s]*)?$/;

/** Where a tap opens: an /app/<view> page, or an allowed sales link. */
export function pushUrl(msg: { view?: string; url?: string }): string {
  if (msg.url && SALES_URL.test(msg.url)) return msg.url;
  return `/app/${(msg.view ?? 'dashboard').replace(/^\/+/, '')}`;
}

export type NativePlatform = 'android' | 'ios';
export type PushChannel = 'web' | 'fcm' | 'apns';

/** push_subscriptions.kind for a native app's token. */
export const nativeKind = (platform: NativePlatform): PushChannel => (platform === 'ios' ? 'apns' : 'fcm');

/** Which sender a stored device goes through (unknown kinds: web push). */
export function channelFor(kind: string): PushChannel {
  return kind === 'fcm' || kind === 'apns' ? kind : 'web';
}

/** What a phone shows on its lock screen and banner: never case, party,
 *  client or person details, only the kind of update (owner decision
 *  2026-12-29: advocates' phones can be seen by others). The full text stays
 *  in the in-app notification list, which needs the app to be open. */
const GENERIC: Array<[RegExp, string, string]> = [
  [/^causelist/, 'Your cause list is ready', 'Open DifAi to see today\'s hearings.'],
  [/^(diary|calendar|hearings)/, 'Hearing reminder', 'Open DifAi to see the details.'],
  [/^limitation/, 'Deadline reminder', 'A deadline needs attention. Open DifAi to see it.'],
  [/^(tasks|review)/, 'Task update', 'A task needs your attention. Open DifAi to see it.'],
  [/^efiling/, 'eFiling update', 'Open DifAi to see the details.'],
  [/^co-counsel/, 'Co-counsel update', 'Open DifAi to see the details.'],
  [/^(team-chat|chat)/, 'New message', 'Open DifAi to read it.'],
  [/^(cases|ecourts|matters)/, 'Case update', 'A case has an update. Open DifAi to see it.'],
  [/^(admin\/)?sales/, 'Sales update', 'Open DifAi to see the details.'],
  [/^(billing|settings|admin)/, 'Account update', 'Open DifAi to see the details.'],
];
export function lockScreenText(view: string | undefined): { title: string; body: string } {
  const v = (view ?? '').replace(/^\/+/, '').replace(/^app\//, '');
  for (const [re, title, body] of GENERIC) if (re.test(v)) return { title, body };
  return { title: 'DifAi', body: 'You have a new notification. Open DifAi to see it.' };
}

export const pushService = {
  publicKey: (): string | null => (pushEnabled() ? env.VAPID_PUBLIC_KEY.trim() : null),

  async subscribe(userId: string, sub: PushSubscriptionInput, userAgent?: string): Promise<void> {
    assertEndpoint(sub.endpoint);
    const sql = db();
    if (!sql) return;
    // A device belongs to whoever subscribed last on it (shared browser, new sign-in).
    await sql`
      insert into push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
      values (${userId}::uuid, ${sub.endpoint}, ${sub.keys.p256dh}, ${sub.keys.auth}, ${(userAgent ?? '').slice(0, 300)})
      on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
        user_agent = excluded.user_agent, created_at = now()`;
  },

  /** A native app's push token: the Android app's FCM token (android-push.md)
   *  or the iPhone app's APNs device token (mobile-push.md). Stored even while
   *  the server key is missing, so devices work as soon as it is added. */
  async subscribeNative(userId: string, token: string, userAgent?: string, platform: NativePlatform = 'android'): Promise<void> {
    if (platform === 'ios' && !isApnsDeviceToken(token)) throw new BadRequestError('Invalid push token.');
    const sql = db();
    if (!sql) return;
    const kind = nativeKind(platform);
    await sql`
      insert into push_subscriptions (user_id, endpoint, p256dh, auth, user_agent, kind)
      values (${userId}::uuid, ${token}, '', '', ${(userAgent ?? '').slice(0, 300)}, ${kind})
      on conflict (endpoint) do update set user_id = excluded.user_id, user_agent = excluded.user_agent, kind = excluded.kind, created_at = now()`;
  },

  async unsubscribe(userId: string, endpoint: string): Promise<void> {
    const sql = db();
    if (!sql) return;
    await sql`delete from push_subscriptions where user_id = ${userId}::uuid and endpoint = ${endpoint}`;
  },

  /** Which senders the server has keys for (the test button explains a 0). */
  channels: (): Record<PushChannel, boolean> => ({ web: pushEnabled(), fcm: fcmEnabled(), apns: apnsEnabled() }),

  /** How many devices of each kind `userId` has registered. */
  async devices(userId: string): Promise<Record<PushChannel, number>> {
    const out: Record<PushChannel, number> = { web: 0, fcm: 0, apns: 0 };
    const sql = db();
    if (!sql) return out;
    const rows = await sql<Array<{ kind: string; n: number }>>`
      select kind, count(*)::int as n from push_subscriptions where user_id = ${userId}::uuid group by kind`;
    for (const r of rows) out[channelFor(r.kind)] += Number(r.n);
    return out;
  },

  /** Push one notification to every device of `userId`. Never throws; devices
   *  the push service reports gone (404/410) are removed. */
  async sendToUser(userId: string, msg: { title: string; body?: string; view?: string; url?: string; tag?: string; reveal?: boolean }): Promise<number> {
    const sql = db();
    if (!sql) return 0;
    const webOn = configure();
    let sent = 0;
    try {
      const subs = await sql<Array<{ id: string; endpoint: string; p256dh: string; auth: string; kind: string }>>`
        select id, endpoint, p256dh, auth, kind from push_subscriptions where user_id = ${userId}::uuid`;
      // Lock-screen safe text unless the message itself holds nothing private
      // (`reveal`: only the "test notification" button uses it).
      const shown = msg.reveal ? { title: msg.title, body: msg.body ?? '' } : lockScreenText(msg.view ?? msg.url);
      const note = {
        title: shown.title.slice(0, 120),
        body: shown.body.slice(0, 300),
        url: pushUrl(msg),
        tag: msg.tag,
      };
      const payload = JSON.stringify(note);
      for (const s of subs) {
        const channel = channelFor(s.kind);
        if (channel !== 'web') {
          const r = channel === 'apns' ? await sendApns(s.endpoint, note) : await sendFcm(s.endpoint, note);
          if (r === 'sent') { sent += 1; await sql`update push_subscriptions set last_ok_at = now() where id = ${s.id}::uuid`; }
          else if (r === 'gone') await sql`delete from push_subscriptions where id = ${s.id}::uuid`;
          continue;
        }
        if (!webOn) continue;
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 24 * 3600, urgency: 'high' });
          sent += 1;
          await sql`update push_subscriptions set last_ok_at = now() where id = ${s.id}::uuid`;
        } catch (err) {
          const code = (err as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) await sql`delete from push_subscriptions where id = ${s.id}::uuid`;
          else logger.warn({ err: (err as Error).message, code }, 'web push failed');
        }
      }
    } catch (err) {
      logger.warn({ err, userId }, 'web push lookup failed');
    }
    return sent;
  },
};
