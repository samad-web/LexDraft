# Feature: Admin v3 — Platform health + Integrations (F1)

Status: **PLAN — awaiting owner approval (2026-12-04).** Spec "Platform health" + "Integrations", mapped to DifAi's real moving parts.

## Purpose
- One screen that answers "is DifAi working right now?" for the parts advocates notice: database, AI, eCourts sync, land-worker, drafting engine, payments, WhatsApp, push.
- One screen that shows which outside services are configured (names only, never values).

## Architecture
### `/admin/health` (refresh 30 s)
- Top line: "All systems working" or "Degraded: <part>" (any red-level check, not only the DB — fixes the spec).
- Cards: Database (latency, pool in use, statement_timeout hits) · API process (uptime, memory, version/commit) · Drafting engine (live ping, latency) · Land-worker (live ping, sessions in use/max) · eCourts sync (last 9 AM / 7 PM run, ok/failed counts, retries) · Error log 24 h (count, unresolved; link to Error log) · AI calls 24 h (errors, spend vs guard) · Payments webhooks 24 h (received, failed, last) · WhatsApp (Wasi) last send ok/failed · Background jobs (pg-boss queue depth, failed).
- A check that errors shows "Couldn't check", never "healthy" (fixes spec: swallowed errors read as healthy).
- Red button only for a mandatory issue: "eCourts evening sync failed — rerun" (links to existing rerun if any) or "Engine not answering".

### `/admin/integrations`
- Groups: AI (Anthropic main key, admin key for real spend), Payments (Razorpay key id/secret/webhook secret), WhatsApp (Wasi + templates), Email (SMTP — shows "Not configured" on prod today), Push (VAPID, FCM), Sign-in (Google client id), Storage + encryption (key present), Search (IndexNow).
- Status per group: Connected / Partial / Not configured (ink outline pills), env key **names** with set/not set; never values.
- Not exposed to firms (spec exposed env names to practice owners — don't).

### API (superadmin, read-only)
- `GET /admin/health`, `GET /admin/integrations`. Pings have 2 s timeouts and run in parallel; one slow check can't hold the page (fixes spec's no-timeout).

## Impact map
- env.ts (names list), db pool, engine client, land-worker client (secret header), ecourts_sync_runs, error_log, ai usage tables + spend guard, billing_events, Wasi client, jobs.service (pg-boss). Read-only.

## Edge cases and failure modes
- Engine container down → card says so within 2 s; page still loads.
- Secrets live in `/etc/lexdraft/secrets.env` on prod → presence check reads the process env (what the app actually sees).
- DB down → page shows the API's own error card (no raw Postgres message beyond superadmins).

## Acceptance criteria
- Stopping the engine locally turns its card to "Not answering" and the top line to Degraded.
- Integrations response contains no secret values (test scans for known values).
- Page loads in < 3 s with every check timing out.
