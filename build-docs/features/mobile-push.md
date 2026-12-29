# mobile-push

## Purpose
Hearing changes, reminders and deadlines reach the advocate in the phone's
notification bar when the Android or iPhone app is closed. Every in-app
notice (the bell) is also pushed; there is no separate push list.

## Architecture (as built; updated 2026-12-29 for the iPhone app)
- **One table:** `push_subscriptions` (0119), one row per device, `endpoint`
  unique. `kind` (0120, widened by 0151): `web` = browser web push
  ([web-push.md](web-push.md)), `fcm` = Android app's Firebase token
  ([android-push.md](android-push.md)), `apns` = iPhone app's APNs device
  token (hex). A token re-registered by another account moves to that account.
- **Register:** `POST /api/notifications/push/native {token, platform}`,
  `platform` = `android` (default; older Android apps send none) or `ios`
  (token must be hex). Sent by `hooks/useNativePush.ts` after sign-in, on every
  app start once permission is granted (tokens can change).
- **Send:** `notificationsStore.create()` → `pushService.sendToUser()` (fire
  and forget) → per device by kind: web-push, `lib/fcm.ts` (FCM HTTP v1), or
  `lib/apns.ts` (APNs). Same title, body and `url` (`/app/<view>`) on all three.
  A device the service reports dead is deleted (FCM: 404/UNREGISTERED/invalid
  token; APNs: 410, 400 BadDeviceToken / DeviceTokenNotForTopic; web: 404/410).
- **APNs sender** (`lib/apns.ts`, no new dependency): node `http2` to
  `api.push.apple.com` (or `api.sandbox.push.apple.com` with
  `APNS_ENV=sandbox`), one connection kept open and reopened after GOAWAY or
  an error. Token auth: ES256 JWT `{alg, kid: APNS_KEY_ID}` / `{iss:
  APNS_TEAM_ID, iat}` signed with the .p8 key (`crypto.sign`, `dsaEncoding:
  'ieee-p1363'`), reused 50 min (Apple: not older than 60, not refreshed more
  often than every 20). Headers: `apns-topic` = bundle id, `apns-push-type:
  alert`, `apns-priority: 10`, `apns-expiration` = now + 24 h,
  `apns-collapse-id` = the notice's dedupe key (a repeat replaces the earlier
  one). Payload `{aps: {alert: {title, body}, sound: 'default'}, url}`; no badge.
- **Test:** `POST /api/notifications/push/test` (signed-in user, own devices,
  5 per 15 min) pushes "DifAi test notification" and answers `{sent, devices:
  {web, fcm, apns}, channels: {web, fcm, apns}}`. The apps' Settings >
  Phone notifications row has "Send test notification".
- **App (iPhone):** only builds with CFBundleVersion >= 4 (`IOS_PUSH_MIN_BUILD`;
  v1.0 build 3 has no push entitlement but runs new web code). Permission is
  asked on the second app page opened after sign-in (never on sign-in, Terms
  or AI consent), or from the Settings row's "Turn on notifications".
  `AppDelegate.swift` forwards the token to the plugin; `App.entitlements`
  has `aps-environment = production`. While the app is open a push still
  shows as a banner (`capacitor.config.ts` `PushNotifications.presentationOptions`).
  Tap → `appPathFromUrl(data.url)` → router. No UIBackgroundModes (plain
  alert pushes don't need one).
- **App (Android):** asks right after sign-in (Android 13+), FCM token.

## Config (server env, all optional; blank = that sender is a quiet no-op)
| Env | What |
|---|---|
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | browser web push |
| `FCM_SERVICE_ACCOUNT` | base64 of the Firebase service-account JSON. **Not set in production as of 2026-12-29, so Android app push sends nothing.** |
| `APNS_KEY_ID` | Key ID of the APNs Auth Key (developer.apple.com > Keys) |
| `APNS_KEY_P8` | base64 of `AuthKey_<KEYID>.p8` (secret, /etc/lexdraft/secrets.env); PEM text also accepted |
| `APNS_TEAM_ID` | default `K9NZMR7664` |
| `APNS_BUNDLE_ID` | default `in.sirahdigital.difai` |
| `APNS_ENV` | `production` (default; TestFlight and App Store builds) or `sandbox` (run from Xcode) |

## What sends a push (every `notificationsStore.create`)
Hearing reminder the day before (case sync); diary reminders; the user's own
reminders; morning / evening cause-list brief (if on); eCourts case updates,
sync summary, case linked / CNR not found / case ready; eFiling registered,
needs choice, objection raised / cleared, tracking summary; limitation
expiring and task due / overdue (deadline alerts); task assigned / made lead
on a case (team work); team chat direct messages and @mentions; co-counsel
access removed; AI credits low / over; plan payment received / plan status;
AI budget alerts (admins). Review assigned / decided / comment are email only.

## Edge cases
- Permission denied → nothing sent; the bell still works; Settings says how
  to turn it on in the phone's Settings app.
- iPhone build 3 → no prompt; Settings says "Update DifAi from the App Store".
- Token from an Xcode (sandbox) build sent to production → BadDeviceToken →
  deleted; it registers again on the next start.
- No key on the server → tokens are still stored; sends start when the key is added.
- Sign-out does not remove the device's token yet: the phone keeps getting the
  last account's notices until another account signs in on it (open item).

## Acceptance criteria
- Signed-in device (Android with FCM key, iPhone build 4+ with APNs key)
  receives a push within a minute of a notice; tap opens its page.
- "Send test notification" arrives on the phone, or explains why not.
- A dead token is removed after the first failed send.
- No key on the server → no errors.
- Tokens are never returned by any API or logged.
