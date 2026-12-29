import { afterEach, describe, expect, it, vi } from 'vitest';

// Push fan-out (build-docs/features/mobile-push.md): every device of a user
// gets the notice through its own sender - browsers via web push, the Android
// app via FCM, the iPhone app via APNs. Fake DB; senders stubbed.

const h = vi.hoisted(() => ({
  subs: [] as Array<{ id: string; endpoint: string; p256dh: string; auth: string; kind: string }>,
  calls: [] as Array<{ text: string; values: unknown[] }>,
  web: [] as string[],
  fcm: [] as string[],
  apns: [] as Array<{ token: string; msg: unknown }>,
  apnsResult: 'sent' as 'sent' | 'gone' | 'failed' | 'off',
}));

vi.mock('../../db/client', () => ({
  db: () => (strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.join('?');
    h.calls.push({ text, values });
    return Promise.resolve(/select id, endpoint/.test(text) ? h.subs : []);
  },
}));
vi.mock('web-push', () => ({
  default: { setVapidDetails: () => undefined, sendNotification: async (s: { endpoint: string }) => { h.web.push(s.endpoint); } },
}));
vi.mock('../../lib/fcm', () => ({
  fcmEnabled: () => false,
  sendFcm: async (token: string) => { h.fcm.push(token); return 'sent'; },
}));
vi.mock('../../lib/apns', () => ({
  apnsEnabled: () => true,
  isApnsDeviceToken: (t: string) => /^[0-9a-fA-F]{64,200}$/.test(t),
  sendApns: async (token: string, msg: unknown) => { h.apns.push({ token, msg }); return h.apnsResult; },
}));

import { env } from '../../env';
import { channelFor, nativeKind, pushService } from '../push.service';

const USER = '5b2f8d1c-0000-4000-8000-000000000001';
const IOS_TOKEN = 'ab'.repeat(32);

afterEach(() => {
  h.subs = []; h.calls.length = 0; h.web.length = 0; h.fcm.length = 0; h.apns.length = 0; h.apnsResult = 'sent';
});

describe('push routing by platform', () => {
  it('iOS tokens are stored as apns, Android (and no platform) as fcm', async () => {
    expect(nativeKind('ios')).toBe('apns');
    expect(nativeKind('android')).toBe('fcm');
    await pushService.subscribeNative(USER, IOS_TOKEN, 'DifAi iPhone', 'ios');
    await pushService.subscribeNative(USER, 'fcm:APA91b-token-value-1234567890');
    expect(h.calls.map((c) => c.values[3])).toEqual(['apns', 'fcm']);
  });

  it('an iOS token that is not hex is refused', async () => {
    await expect(pushService.subscribeNative(USER, 'fcm:APA91b-token-value-1234567890', '', 'ios')).rejects.toMatchObject({ status: 400 });
  });

  it('each stored kind goes to its own sender', () => {
    expect(channelFor('web')).toBe('web');
    expect(channelFor('fcm')).toBe('fcm');
    expect(channelFor('apns')).toBe('apns');
    expect(channelFor('something-else')).toBe('web');
  });

  it('one notice fans out to web + FCM + APNs with the same (lock-screen safe) title, body and page', async () => {
    Object.assign(env, { VAPID_PUBLIC_KEY: 'BPub-test-key', VAPID_PRIVATE_KEY: 'priv-test-key' });
    h.subs = [
      { id: '1', endpoint: 'https://push.example/web-1', p256dh: 'k', auth: 'a', kind: 'web' },
      { id: '2', endpoint: 'fcm-token-1', p256dh: '', auth: '', kind: 'fcm' },
      { id: '3', endpoint: IOS_TOKEN, p256dh: '', auth: '', kind: 'apns' },
    ];
    const sent = await pushService.sendToUser(USER, { title: 'Case ready: ABC v. XYZ', body: 'Client ABC, Court 4', view: 'cases/123', tag: 't1' });
    expect(sent).toBe(3);
    expect(h.web).toEqual(['https://push.example/web-1']);
    expect(h.fcm).toEqual(['fcm-token-1']);
    expect(h.apns).toEqual([{ token: IOS_TOKEN, msg: { title: 'Case update', body: 'A case has an update. Open DifAi to see it.', url: '/app/cases/123', tag: 't1' } }]);
  });

  it('no party, client or case text ever reaches a phone screen (owner decision 2026-12-29)', async () => {
    h.subs = [{ id: '3', endpoint: IOS_TOKEN, p256dh: '', auth: '', kind: 'apns' }];
    const views = ['cases/9', 'ecourts?cnr=TNCH010012342025', 'causelist', 'diary', 'limitation', 'tasks', 'review', 'efiling', 'co-counsel', 'billing', 'settings', 'admin', undefined, 'something-new'];
    for (const view of views) {
      await pushService.sendToUser(USER, { title: 'Bail hearing: ABC v. XYZ', body: 'Client Mr. ABC, FIR 12/2025', view });
    }
    expect(h.apns).toHaveLength(views.length);
    for (const { msg } of h.apns as Array<{ msg: { title: string; body: string } }>) {
      expect(`${msg.title} ${msg.body}`).not.toMatch(/ABC|XYZ|Bail|FIR|Client Mr/);
      expect(msg.body).toMatch(/Open DifAi/);
    }
  });

  it('only the test notification (reveal) shows its own text', async () => {
    h.subs = [{ id: '3', endpoint: IOS_TOKEN, p256dh: '', auth: '', kind: 'apns' }];
    await pushService.sendToUser(USER, { title: 'DifAi test notification', body: 'Notifications are working on this device.', view: 'settings', reveal: true });
    expect(h.apns).toEqual([{ token: IOS_TOKEN, msg: expect.objectContaining({ title: 'DifAi test notification', body: 'Notifications are working on this device.' }) }]);
  });

  it('an iPhone Apple reports gone is deleted; a failure keeps it', async () => {
    h.subs = [{ id: '9', endpoint: IOS_TOKEN, p256dh: '', auth: '', kind: 'apns' }];
    h.apnsResult = 'gone';
    expect(await pushService.sendToUser(USER, { title: 'x' })).toBe(0);
    expect(h.calls.some((c) => /delete from push_subscriptions/.test(c.text) && c.values.includes('9'))).toBe(true);
    h.calls.length = 0;
    h.apnsResult = 'failed';
    expect(await pushService.sendToUser(USER, { title: 'x' })).toBe(0);
    expect(h.calls.some((c) => /delete from/.test(c.text))).toBe(false);
  });
});
