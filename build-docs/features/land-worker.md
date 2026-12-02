# Feature: Land worker (browser out of the API)

Status: **planned 2026-12-02, awaiting approval.**

## Purpose
- Today Chromium runs inside the API process (`warmLandBrowser` at boot in `index.ts`, sessions in API memory). A hung or memory-heavy browser slows/kills the whole API, and every API deploy/restart loses open searches. Most "server down" reports trace here or to the government site; we can't tell which.

## Architecture
- New compose service `land-worker` (same repo, entry `apps/api/src/land-worker.ts`, Playwright + Noto Tamil and other Indic fonts). Internal only on `lexdraft-net`, no public port.
- API ↔ worker: internal HTTP, shared secret header (`LAND_WORKER_SECRET`, server env only). API keeps auth, firm checks, access gate, filing documents; worker only drives portals.
- Worker: one browser, one context per search, max N concurrent searches (start 4), idle search closed after 8 min (as today). Memory limit + `restart: unless-stopped` + healthcheck; browser relaunched if it crashes.
- Search state (state, service, picks, step) written to `land_sessions` so a worker restart can replay the picks (the existing client "revive" logic moves server-side). OTP/captcha already entered can't be replayed → ask again.
- Each request logs `state, service, step, ms, outcome` (`ok | portal_down | portal_slow | portal_rejected | worker_error`) — no names, survey numbers or phone numbers in logs.

## Data (additive migration)
- `land_sessions(id uuid pk, user_id, firm_id, state_code, service_key, picks jsonb, step text, expires_at, created_at)`; rows deleted on end/expiry.

## Impact map
- `services/tn-land-records.service.ts` → runs inside the worker (moved, logic unchanged in this feature).
- `routes/land-records.routes.ts` → calls a worker client instead of the service directly; error codes unchanged for the web.
- `index.ts` → no browser at API boot.
- `docker-compose.prod.yml`, api Dockerfile (fonts/Playwright move to worker image) → deploy steps in vps-deploy change; owner go needed.
- `web/hooks/useLandRecords.ts` revive logic → simplified (server replays).
- Risk: the TN flow tests (`e2e/land-records-flow.e2e.ts`) must pass through the worker unchanged.

## Edge cases
- Worker down → API answers 503 `land_worker_unavailable`, screen says "Land Records is restarting, try in a minute"; the rest of DifAi unaffected.
- Worker restarted mid-search → picks replayed; OTP step asks for a new OTP.
- Too many searches → 429 with "busy, try in a minute" (no queueing of OTP steps).
- Secret missing/wrong → worker refuses every call (fail closed).
- Two tabs, same user → each its own search (existing SUPERSEDED rule kept per tab).

## Acceptance criteria
1. Killing Chromium/the worker leaves every non-land API route working (test hits /health + a drafting route).
2. Worker restart mid-search: district/taluk/village picks are restored without the advocate re-picking.
3. An API deploy does not end an open land search.
4. Worker without the secret rejects calls (401).
5. TN flow tests (8 checks) and land-access tests pass through the worker.
6. Logs carry outcome + timing, no personal data.
