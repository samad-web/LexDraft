import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { api } from '@/lib/api';
import { useConfirmOrNative } from '@/components/ConfirmDialog';

// Native app notifications (build-docs/features/android-push.md and
// mobile-push.md). Web push doesn't work inside the app's WebView, so the app
// registers its own push token after sign-in: Android gets a Firebase (FCM)
// token, the iPhone app the raw APNs device token, and the server sends each
// through its own service. Tapping a notification opens the page it is about.

/** App-relative path from a notification's url (/app/… or the sales dashboard /sales…), or null for anything else. */
export function appPathFromUrl(url: unknown): string | null {
  if (typeof url !== 'string' || url.includes('//')) return null;
  // /admin/sales: sales alerts for superadmins (sales-team alerts.ts).
  if (!url.startsWith('/app/') && url !== '/sales' && !url.startsWith('/sales/') && !url.startsWith('/sales?')
    && url !== '/admin/sales' && !url.startsWith('/admin/sales?') && !url.startsWith('/admin/sales/')) return null;
  return url;
}

/** iPhone builds before this one (v1.0 = build 3, live since 2026-12-29) have
 *  no push entitlement and no AppDelegate hook: asking there would show the
 *  system prompt for nothing. The installed app runs new web code from
 *  difai.in, so the check is on the native build number (CFBundleVersion). */
export const IOS_PUSH_MIN_BUILD = 4;

export function iosBuildHasPush(build: string | undefined): boolean {
  const n = Number.parseInt(build ?? '', 10);
  return Number.isFinite(n) && n >= IOS_PUSH_MIN_BUILD;
}

let available: Promise<boolean> | null = null;
/** Whether this app binary can receive push at all. */
export function nativePushAvailable(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return Promise.resolve(false);
  if (Capacitor.getPlatform() !== 'ios') return Promise.resolve(true);
  available ??= import('@capacitor/app')
    .then(({ App }) => App.getInfo())
    .then((info) => iosBuildHasPush(info.build))
    .catch(() => false);
  return available;
}

const nativePlatform = (): 'ios' | 'android' => (Capacitor.getPlatform() === 'ios' ? 'ios' : 'android');

export type NativePushState = 'checking' | 'unsupported' | 'update-app' | 'prompt' | 'granted' | 'denied';

type Receive = 'prompt' | 'prompt-with-rationale' | 'granted' | 'denied';
const stateOf = (receive: Receive): NativePushState =>
  receive === 'granted' ? 'granted' : receive === 'denied' ? 'denied' : 'prompt';

/** Ask for permission (the system prompt, shown once per install) and
 *  register; the token reaches the server through useNativePush's listener. */
export async function enableNativePush(): Promise<NativePushState> {
  const { PushNotifications } = await import('@capacitor/push-notifications');
  let perm = await PushNotifications.checkPermissions();
  if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') perm = await PushNotifications.requestPermissions();
  if (perm.receive === 'granted') await PushNotifications.register();
  return stateOf(perm.receive);
}

/** iPhone: the system prompt comes on the second app page the user opens
 *  after signing in, a moment after it shows - never on the sign-in, Terms or
 *  AI consent screens (those don't change the page address) and never on the
 *  first screen. Settings > Notifications can also ask, from a tap.
 *  A short in-app question says what the reminders are for first (Apple's
 *  advice); "Not now" leaves the system prompt unused for a later ask. */
export const IOS_ASK_DELAY_MS = 1_500;
export const PUSH_PRE_ASK = {
  title: 'Get hearing reminders?',
  message: 'DifAi can remind you about upcoming hearings and deadlines. You can change this any time in Settings.',
  confirmLabel: 'Continue',
  cancelLabel: 'Not now',
};
/** "Not now" is remembered per user on this phone, so the question doesn't
 *  come back on every launch; Settings can still turn reminders on. */
export const PRE_ASK_SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;
const snoozeKey = (userId: string) => `difai.pushPreAsk.snoozed.${userId}`;
export function preAskSnoozed(userId: string, now = Date.now()): boolean {
  try {
    const at = Number(localStorage.getItem(snoozeKey(userId)) ?? 0);
    return at > 0 && now - at < PRE_ASK_SNOOZE_MS;
  } catch { return false; }
}
function snoozePreAsk(userId: string): void {
  try { localStorage.setItem(snoozeKey(userId), String(Date.now())); } catch { /* private mode: ask again later */ }
}
/** Another dialog (a confirm, a sheet) is open: don't stack the question on it. */
const dialogOpen = () => typeof document !== 'undefined' && !!document.querySelector('[role="dialog"], [role="alertdialog"]');
export function shouldAskOnPage(firstAppPath: string | null, pathname: string): boolean {
  return firstAppPath !== null && pathname.startsWith('/app/') && pathname !== firstAppPath;
}

interface AskState { armed: boolean; asked: boolean; firstAppPath: string | null }

export function useNativePush(userId: string | undefined): void {
  // react-router's navigate() is a new function after every page change
  // (BrowserRouter): read it through a ref, so the set-up below runs once per
  // signed-in user and not again on each page (which re-registered the token
  // every time and reset the iPhone's "ask on the second page" timer).
  const navigate = useNavigate();
  const nav = useRef(navigate);
  nav.current = navigate;
  const { pathname } = useLocation();
  const path = useRef(pathname);
  path.current = pathname;
  const ask = useRef<AskState>({ armed: false, asked: false, firstAppPath: null });
  const [armed, setArmed] = useState(false);
  const confirm = useConfirmOrNative();
  const confirmRef = useRef(confirm);
  confirmRef.current = confirm;

  useEffect(() => {
    if (!userId || !Capacitor.isNativePlatform()) return;
    let cancelled = false;
    const cleanups: Array<() => void> = [];

    void (async () => {
      try {
        if (!(await nativePushAvailable()) || cancelled) return;
        const { PushNotifications } = await import('@capacitor/push-notifications');
        const platform = nativePlatform();
        const reg = await PushNotifications.addListener('registration', (t) => {
          rememberNativePushToken(t.value);
          void api.post('/notifications/push/native', { token: t.value, platform }).catch(() => undefined);
        });
        const tap = await PushNotifications.addListener('pushNotificationActionPerformed', (a) => {
          const p = appPathFromUrl(a.notification.data?.url);
          if (p) nav.current(p);
        });
        // Signed out (or another user) while the listeners were being added:
        // the cleanup below has already run, so remove them here.
        if (cancelled) { void reg.remove(); void tap.remove(); return; }
        cleanups.push(() => void reg.remove(), () => void tap.remove());
        const perm = await PushNotifications.checkPermissions();
        if (cancelled) return;
        if (perm.receive === 'granted') {
          // Every start: the token can change (restore, reinstall); the server upserts.
          await PushNotifications.register();
        } else if (perm.receive !== 'denied') {
          if (platform === 'ios') {
            if (preAskSnoozed(userId)) return;
            const here = path.current.startsWith('/app/') ? path.current : null;
            ask.current = { armed: true, asked: false, firstAppPath: here };
            setArmed(true);
          } else {
            await enableNativePush(); // Android 13+ asks; older versions are already allowed
          }
        }
      } catch {
        // No Firebase config in this build, or the plugin is missing: the bell still works.
      }
    })();

    return () => {
      cancelled = true;
      ask.current = { armed: false, asked: false, firstAppPath: null };
      setArmed(false);
      cleanups.forEach((c) => c());
    };
  }, [userId]);

  useEffect(() => {
    const a = ask.current;
    if (!armed || !a.armed || a.asked || !pathname.startsWith('/app/')) return;
    if (a.firstAppPath === null) { a.firstAppPath = pathname; return; }
    if (!shouldAskOnPage(a.firstAppPath, pathname)) return;
    a.asked = true;
    let fired = false;
    const t = setTimeout(() => {
      fired = true;
      if (ask.current !== a || !a.armed) return;
      if (dialogOpen()) { a.asked = false; return; } // busy: ask on a later page
      void (async () => {
        const yes = await confirmRef.current(PUSH_PRE_ASK);
        if (!yes) { if (userId) snoozePreAsk(userId); return; }
        if (ask.current === a && a.armed) await enableNativePush();
      })().catch(() => undefined);
    }, IOS_ASK_DELAY_MS);
    return () => {
      clearTimeout(t);
      if (!fired) a.asked = false; // left the page at once: ask on the next one
    };
  }, [armed, pathname, userId]);
}

export interface PushTestResult {
  sent: number;
  devices: { web: number; fcm: number; apns: number };
  channels: { web: boolean; fcm: boolean; apns: boolean };
}

/** What a test push means for the person holding this phone. */
export function testPushMessage(r: PushTestResult, platform: 'ios' | 'android'): { ok: boolean; text: string } {
  const kind = platform === 'ios' ? 'apns' : 'fcm';
  if (!r.channels[kind]) return { ok: false, text: 'Phone notifications aren’t switched on for DifAi yet. Please try again later.' };
  if (r.devices[kind] === 0) return { ok: false, text: 'This phone isn’t registered yet. Close DifAi, open it again, then try once more.' };
  if (r.sent > 0) return { ok: true, text: 'Test notification sent. It should arrive in a few seconds.' };
  return { ok: false, text: 'Couldn’t deliver the test notification. Please try again in a few minutes.' };
}

/** Settings row on the Android / iPhone app: permission state, turn on, test. */
export function useNativePushStatus() {
  const [state, setState] = useState<NativePushState>('checking');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    if (!Capacitor.isNativePlatform()) { setState('unsupported'); return; }
    if (!(await nativePushAvailable())) { setState(nativePlatform() === 'ios' ? 'update-app' : 'unsupported'); return; }
    try {
      const { PushNotifications } = await import('@capacitor/push-notifications');
      setState(stateOf((await PushNotifications.checkPermissions()).receive));
    } catch {
      setState('unsupported');
    }
  }, []);

  useEffect(() => {
    void refresh();
    // Coming back from the phone's Settings app may have changed the answer.
    if (!Capacitor.isNativePlatform()) return;
    let remove: (() => void) | undefined;
    let gone = false;
    void import('@capacitor/app')
      .then(({ App }) => App.addListener('appStateChange', (s) => { if (s.isActive) void refresh(); }))
      .then((h) => { if (gone) void h.remove(); else remove = () => void h.remove(); })
      .catch(() => undefined);
    return () => { gone = true; remove?.(); };
  }, [refresh]);

  /** From a tap: the system prompt, then register. */
  const enable = useCallback(async (): Promise<NativePushState> => {
    setBusy(true);
    try {
      const s = await enableNativePush().catch((): NativePushState => 'prompt');
      setState(s);
      return s;
    } finally {
      setBusy(false);
    }
  }, []);

  const sendTest = useCallback(async (): Promise<{ ok: boolean; text: string }> => {
    setBusy(true);
    try {
      const r = await api.post<PushTestResult>('/notifications/push/test');
      return testPushMessage(r, nativePlatform());
    } finally {
      setBusy(false);
    }
  }, []);

  return { state, busy, enable, sendTest, platform: nativePlatform() };
}


const TOKEN_KEY = 'difai-native-push-token';
/** The phone's push token, kept so sign-out can remove it from the server. */
export function rememberNativePushToken(token: string): void {
  try { localStorage.setItem(TOKEN_KEY, token); } catch { /* storage off: sign-out can't unregister */ }
}
/** How long sign-out waits for the server to drop the token. The request has
 *  no timeout of its own, so on a weak signal in court Sign Out would hang. */
export const FORGET_TOKEN_WAIT_MS = 3_000;

/** Sign-out (useSignOut): stop this phone getting the account's notices.
 *  Must run while the session is still valid (the request carries it even if
 *  it finishes after the wait). Never throws; waits at most FORGET_TOKEN_WAIT_MS. */
export async function forgetNativePushToken(): Promise<void> {
  let token: string | null = null;
  try { token = localStorage.getItem(TOKEN_KEY); localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
  if (!token) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    api.post('/notifications/push/native/remove', { token }).catch(() => undefined),
    new Promise<void>((resolve) => { timer = setTimeout(resolve, FORGET_TOKEN_WAIT_MS); }),
  ]);
  clearTimeout(timer);
}
