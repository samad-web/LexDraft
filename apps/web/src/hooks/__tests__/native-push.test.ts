import { describe, expect, it } from 'vitest';
import { IOS_PUSH_MIN_BUILD, iosBuildHasPush, shouldAskOnPage, testPushMessage, type PushTestResult } from '../useNativePush';

// iPhone app push (build-docs/features/mobile-push.md).

describe('iPhone push: only app builds that can receive it', () => {
  it('build 3 (v1.0 on the App Store, no push entitlement) never asks; 4 and later do', () => {
    expect(IOS_PUSH_MIN_BUILD).toBe(4);
    expect(iosBuildHasPush('3')).toBe(false);
    expect(iosBuildHasPush('4')).toBe(true);
    expect(iosBuildHasPush('27')).toBe(true);
    expect(iosBuildHasPush('')).toBe(false);
    expect(iosBuildHasPush(undefined)).toBe(false);
    expect(iosBuildHasPush('abc')).toBe(false);
  });
});

describe('iPhone push: when the permission question comes', () => {
  it('not on the first app page, nor outside the app; on the next app page', () => {
    expect(shouldAskOnPage(null, '/app/dashboard')).toBe(false);
    expect(shouldAskOnPage('/app/dashboard', '/app/dashboard')).toBe(false);
    expect(shouldAskOnPage('/app/dashboard', '/login')).toBe(false);
    expect(shouldAskOnPage('/app/dashboard', '/app/cases')).toBe(true);
  });
});

describe('test notification: what the phone shows', () => {
  const r = (p: Partial<PushTestResult>): PushTestResult => ({
    sent: 0, devices: { web: 0, fcm: 0, apns: 0 }, channels: { web: true, fcm: true, apns: true }, ...p,
  });

  it('sent: on its way', () => {
    expect(testPushMessage(r({ sent: 1, devices: { web: 0, fcm: 0, apns: 1 } }), 'ios').ok).toBe(true);
  });

  it('no Apple key on the server: says notifications are not switched on yet', () => {
    const m = testPushMessage(r({ channels: { web: true, fcm: true, apns: false }, devices: { web: 0, fcm: 0, apns: 1 } }), 'ios');
    expect(m.ok).toBe(false);
    expect(m.text).toMatch(/switched on/);
  });

  it('this phone has no token on the server: asks to reopen the app', () => {
    expect(testPushMessage(r({ sent: 1, devices: { web: 1, fcm: 0, apns: 0 } }), 'ios').text).toMatch(/isn’t registered/);
  });

  it('Android goes by its FCM key and token', () => {
    expect(testPushMessage(r({ channels: { web: true, fcm: false, apns: true }, devices: { web: 0, fcm: 1, apns: 0 } }), 'android').text).toMatch(/switched on/);
  });
});
