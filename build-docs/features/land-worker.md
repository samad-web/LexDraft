# Feature: Land worker (browser out of the API)

Status: **built 2026-12-02 (branch feat/land-worker), not deployed.**

## Purpose
- Today Chromium runs inside the API process (`warmLandBrowser` at boot in `index.ts`, sessions in API memory). A hung or memory-heavy browser slows/kills the whole API, and every API deploy/restart loses open searches. Most "server down" reports trace here or to the government site; we can't tell which.

## Architecture
- New compose service `land-worker` (same repo, entry `apps/api/src/land-worker.ts`, Playwright + Noto Tamil and other Indic fonts). Internal only on `lexdraft-net`, no public port.
- API ↔ worker: internal HTTP, shared secret header (`LAND_WORKER_SECRET`, server env only). API keeps auth, firm checks, access gate, filing documents; worker only drives portals.
- Worker: one browser, one context per search, max N concurrent searches (start 4), idle search closed after 8 min (as today). Memory limit + `restart: unless-stopped` + healthcheck; browser relaunched if it crashes.
- Worker restart: the screen already revives a lost search (404 → new search + replays the picks, 7b6d736), so no `land_sessions` table was added (Ponytail: it exists). OTP/captcha already entered can't be replayed → asks again (existing behaviour).
- Built as: `services/land-worker-app.ts` (express app, allow-list of 11 service calls, secret check with timingSafeEqual on sha256), `services/land-worker-client.ts` (same functions, remote when `LAND_WORKER_URL` set, in-process otherwise), entry `src/land-worker.ts`. Same Docker image as the api (`image: lexdraft-api:latest`, command `node dist/land-worker.js`), 1.5 GB memory limit, no host port. Search cap `LAND_MAX_SESSIONS` (default 4) → 429 `LAND_BUSY`.
- Each call logs `fn, ms, outcome` (`ok | portal_down | portal_rejected | refused | worker_error`) + error code — never the arguments (names, survey numbers, phone numbers, OTPs).

## Data
- None (no migration).

## Deploy (owner go needed)
1. Server: add `LAND_WORKER_SECRET=<openssl rand -hex 32>` to /opt/lexdraft/apps/api/.env.docker (api and worker both read it).
2. `docker compose -f docker-compose.yml build api` (one image for both).
3. `docker compose -f docker-compose.yml up -d --no-deps land-worker`, check `docker exec lexdraft-land-worker-1 wget -qO- http://localhost:4100/health`.
4. api as usual (base + apiport file); it now calls http://land-worker:4100. Rollback: remove `LAND_WORKER_URL` from the api environment → in-process again.

## Impact map
- `services/tn-land-records.service.ts` → runs inside the worker (moved, logic unchanged in this feature).
- `routes/land-records.routes.ts` → calls a worker client instead of the service directly; error codes unchanged for the web.
- `index.ts` → no browser at API boot.
- `docker-compose.yml` (base; prod runs it): api gets `image:` name + `LAND_WORKER_URL`; new `land-worker` service. Dockerfile unchanged (image already has Chromium + Tamil font). Deploy steps above.
- `env.ts`: LAND_WORKER_URL / SECRET / PORT, LAND_MAX_SESSIONS.
- Web: unchanged — 503/429 messages show through the existing error line + "Start again"; revive on 404 unchanged.
- Risk: the TN flow tests (`e2e/land-records-flow.e2e.ts`) must pass through the worker unchanged.

## Edge cases
- Worker down → API answers 503 `land_worker_unavailable`, screen says "Land Records is restarting, try in a minute"; the rest of DifAi unaffected.
- Worker restarted mid-search → picks replayed; OTP step asks for a new OTP.
- Too many searches → 429 with "busy, try in a minute" (no queueing of OTP steps).
- Secret missing/wrong → worker refuses every call (fail closed).
- Two tabs, same user → one live search per advocate, the newer replaces the older (existing SUPERSEDED rule, unchanged).

## Acceptance criteria
1. A dead or hung worker gives Land Records a 503 within the timeout and nothing else in the API depends on it (separate process; test: dead port, hung server, missing secret).
2. Worker restart mid-search: district/taluk/village picks are restored without the advocate re-picking (existing screen revive on 404; the worker keeps 404 + codes unchanged).
3. An API deploy does not end an open land search.
4. Worker without the secret rejects calls (401).
5. Service answers and errors (status + code) are the same through the worker; TN fixture flow tests and land-access tests still pass.
6. Logs carry outcome + timing, no personal data.
