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
