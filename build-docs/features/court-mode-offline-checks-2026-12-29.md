# Court Mode offline: local test and fixes (2026-12-29)

**Status:** BUILT 2026-12-29 on feat/court-offline-notes-20261229 (not deployed). Asked by the owner before onboarding Ganesh Advocate (Udumalpet) on 2026-12-30: "offline mode is my main requirement … if I forgot to log in, how will it work".

## Answer for the owner
- Sign-in always needs internet (the server checks the password). After one sign-in on a device, DifAi stays signed in; offline nothing checks the session, so Court Mode opens without signal.
- Cases save by themselves whenever DifAi is open with signal (at most every 2 h): today's and tomorrow's hearings, limitation ≤ 7 days, kept cases. The advocate only has to open DifAi once with signal the evening before or that morning.
- iPad: use Safari → Add to Home Screen (a plain Safari site can lose saved data after 7 days without a visit). The iPhone app is iPhone-only (TARGETED_DEVICE_FAMILY = 1).

## Local test (built app in Chromium at iPad size, live-like static server + stand-in API; script in the session scratchpad, not committed)
| Step | Result |
|---|---|
| Signed in, opened with internet | Pass: "Ready for court · 1 case"; service worker saved 222 files |
| Network cut (phone still says online), reopen | Pass: opens from the saved copy, offline bar + popup |
| Which screen | Weak → fixed: opened an empty Dashboard; now switches to Court Mode by itself |
| Board, case page, saved note offline | Pass |
| Note written offline | Pass: "1 change waiting to send" |
| Signal back | Pass: note sent by itself (~20 s, two steady health checks) |
| Session expired while offline, signal back | **Fail → fixed:** signed out and deleted everything, the unsent court note included |
| Never signed in, offline | Expected: nothing to open |

Test notes: vite preview sends `Vary: Origin`, which stops the service worker's saved files matching (live nginx sends only `Vary: Accept-Encoding`, fine). Playwright request routing bypasses the service worker, so the stand-in API lives in the static server.

## Fixes
1. **session-renew** — `POST /api/session/renew` (routes/session.routes.ts, own file; requireAuth) returns a fresh 7-day token with the same claims (live role, mfaVerifiedAt kept; impersonation tokens refused). Web lib/session-renew.ts renews when the token is over 12 h old: 8 s after start, on return to the app, when the signal comes back, hourly. Before: a fixed 7 days from sign-in, so even daily users were signed out weekly. Still signed out after 7 days without opening DifAi online.
2. **Unsent work survives a session that ran out** — reverses part of court-mode-store (2026-12-02: "401/402 session clear → everything deleted, unsent outbox included"). Now a 401 or lapsed plan (`clear('expired')`) keeps outbox items, AI requests, their photos and settings (encrypted as before) and removes saved cases and files; the same person signing in again sends them; another person signing in still starts empty (ensureOwner). Manual sign-out (with its warning) and "account turned off by the firm" still delete everything. A 401 on an outbox item keeps it waiting instead of "failed". **Owner to confirm.**
3. **OfflineGate** — opened on /app or /app/dashboard and found offline within 15 s → Court Mode (the Dashboard has nothing typed to lose).

## Tests
API session-renew (3). Web: session-renew (3), court-store keepOnlyUnsent + 401 wiring (2 new, 1 renamed), court-outbox 401 stays waiting (1).

## Round 2 (owner 2026-12-29: "offline → Court Mode by itself; no sign-in again in court; add every offline feature"; then "validate with multiple agents and fix")
1. **Court Mode by itself** (components/OfflineGate.tsx `AutoCourtSwitch`): the moment the signal goes, or the server says the sign-in ran out, DifAi moves to Court Mode from any page that needs the server, with a toast saying why. Never from a page with work in progress (typing, drawing on a canvas, dictation, a dropped/picked file, an open dialog); there the "You're offline" popup offers Court Mode. Signal steady again → "Back to <page>"; a page chosen that way is not switched away from again for 5 min (weak signal flips). Replaces the 15 s opening rule.
2. **A sign-in that ran out never signs the advocate out** (store/auth.ts `signInAgain`, lib/api.ts): only a 401 with `code: 'session_expired'` (requireAuth's missing/invalid/expired token) counts; other 401s (wrong MFA code, share password) are left to the caller; late answers sent with an older token are ignored. User, saved cases and outbox stay; a bar says "Your sign-in ran out. Court Mode and saved cases still work. N changes will send after you sign in." with Sign in again (online only). Server pages say "Sign in again to open this page"; formats and the limitation calculator read the phone's copy (`savedOnly()`); saving runs, sending and renewal pause until the next sign-in, which sends what waited. Superadmin, impersonation, onboarding and terms screens still sign out as before. `account_inactive` still deletes everything.
3. **Sign-in page with no signal** (SignInAgainBanner.tsx `OfflineSignInNote`, sw.js now also serves /auth from the saved copy): checks the signal on open; offline, the form is replaced by "You're offline": signed in before → "You don't need to sign in to use Court Mode" + Open Court Mode; never signed in → "Signing in needs internet the first time on this device".
4. Court Mode shortcuts add Formats; the offline popup lists everything that works offline.

### Review by 3 agents (sign-in/security, navigation, handwriting) — fixed
- Renewal capped at 30 days from the sign-in (`authTime` claim carried through renewals; 403 `renew_limit`, then the token runs out within 7 days); /session/renew re-checks the account and answers 503, never a token, when the database can't.
- Outbox items carry `ownerId`; flush stops if the signed-in person or token changes and never sends another person's item.
- Outbox order kept for writes in the same millisecond (`nextCreatedAt`; was a flaky test and a real ordering bug).
- Multi-tab: other tabs pick up sign-in/out (storage event → rehydrate); no-op writes removed.
- iPhone AI-consent check no longer blocks Court Mode offline or with an expired sign-in.
- Escape closes only the top dialog (components/Modal.tsx stack).
- Handwriting: one pointer per stroke (palm/second finger ignored; Pencil replaces a palm line), photo picker keeps the 6-page cap, pages exported one at a time, per-image limit on the base64 size (3.6 MB file) and all pages under the 16 MB request, all-or-nothing picture save, .jpg names for photos, resize redraws the current page, prompt never allows a guessed name/date/amount/number even as [unclear: …], blank pages not charged, a11y labels.

### Browser test round 2 (scratchpad switch.mjs + offline.mjs): all pass
Signal drops on Cases → Court Mode + toast → back online → "Back to Cases" works; typing on a page → stays, popup offers Court Mode; sign-in ran out → Court Mode, bar, saved case, "Sign in again to open this page", note waits ("1 change will send after you sign in"), offline reopen → Court Mode with no sign-in, /auth offline → "You don't need to sign in", sign in again → note reaches the server, bar gone; never signed in + offline /auth → "Signing in needs internet the first time". Original flow (offline note, handwritten page offline → filed later, read online → case note, renewal) still passes.

### Second review round (2 agents: one checked every fix above, one fresh review) — fixed
- Pen pad sized only after a page switch (the dialog renders its content late): the first page was 300×150 and writing exported stretched. The canvas is now tracked as state; browser test checks the first page is A4-shaped (730×949).
- A stray tap beside the pad, Escape or Cancel now asks before discarding written pages.
- Online users are not moved by a blip: before switching, DifAi checks the network is really gone (any server answer, even a deploy's error page, means it isn't; then only the popup shows).
- Dictation anywhere (useDictation, useSpeechToText) counts as work in progress (lib/work-guard.ts).
- Outbox: the person is checked before every request inside one item (photo upload steps); old items without an owner go only to the phone's owner; a renewed token for the same person doesn't stop sending.
- iPhone AI-consent check never blocks or swaps Court Mode offline or once opened.
- One bar offline (the offline bar also says the sign-in ran out).
- Read my writing disabled while the sign-in has run out.
- After 7 days with a sign-in that ran out, saved cases are removed (unsent work kept).
- Superadmin sessions are not renewed.
Not changed (owner decisions): sign-out does not revoke a token on the server and a password change doesn't end other sessions (needs a token-version column, i.e. a migration); "Sign in again" lands on the dashboard (AuthView is the iOS session's file).

