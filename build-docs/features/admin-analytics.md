# Admin analytics (first-party traffic and activity)

Owner 2026-12-29: every "where did users come from / who is active now" answer should be in our own super-admin dashboard, with no need to open GA4 or Microsoft Clarity.

Contract: `packages/types/src/admin-analytics.ts`. One channel classifier for everything: `apps/api/src/lib/traffic-channel.ts` (analytics sessions, sign-ups' `came_from`, lead flows).

## What is recorded

| What | Where | When |
|---|---|---|
| Visit (session) | `web_sessions` | first event of a session: channel, utm source / medium / campaign / term / content, referrer **host**, `?ref=` code, landing page, platform (web / android / ios), device class (mobile / tablet / desktop), page-view count, last activity |
| Page view, `signup_started`, `demo_opened` | `web_events` | each one (path only) |
| Signed-in activity | `user_activity_days` (user, IST day, platform, first / last time), `users.last_seen_at` | heartbeat every 60 s while the app is in view; database written at most every 4 min per user (and at once on a new session, platform or day) |
| Sign-up source | `users.came_from` (+ `vid`, `fbclid` / `gclid` as true, `refCode`) | sign-up (features/came-from.md) |
| Demo booker source | `demo_requests.came_from` | demo booking |

- **Visitor id** (`vid`): random, in the browser's / app's own `localStorage` (`difai-vid`). **Session id** (`sid`): `sessionStorage` `difai-sid`, a new one after 30 minutes idle. Neither is linked to a person until that person signs in (heartbeat) or signs up (`came_from.vid`).
- **Channel** is decided once per session (utm tags beat click ids beat the referrer): organic search, Google ads, Meta ads, unpaid social, WhatsApp, email, AI assistants, referrals, direct, app. `utm_source=meta` (our Meta ad links, usually no `utm_medium`) counts as Meta ads.
- Senders: the React app (`apps/web/src/lib/track.ts`, one hook in `App.tsx`) and the static SEO pages (`apps/web/seo/track.mjs`, inline, `sendBeacon`, non-blocking). Both use the same keys, so a visit that moves from a guide page into the app stays one session.

## What is not recorded

- **No IP address, no user agent** in any analytics table. The user agent is read only to drop bots and to guess a device class when the screen width is missing. (The web server's request log is separate; the new server's Caddy keeps no access log.)
- Click-id **values** (fbclid / gclid) are never sent: only "it was there".
- Query strings and hashes are dropped; ids and secret tokens in paths become `:id` / `:token` (share, sign, invite, invoice links).
- **Never tracked:** `/admin` pages; superadmins (and the browser they signed in on: `localStorage difai-track-off`); act-as (impersonation) sessions; browsers with Global Privacy Control or Do Not Track (client sends nothing, server drops `Sec-GPC: 1` / `DNT: 1`); bots, link previews, uptime checks and scripts.
- No cookies, no third parties.

## Endpoints

- `POST /api/t` (public): one beacon (`TrackBeacon`), JSON or `text/plain` (sendBeacon). Strict schema, 4 KB cap, always **204** straight away (junk, bots, rate limit and failed writes included). Own limiter: 600 per 5 min per IP, silent. Mounted in `app.ts` **before** the JSON parser and the `/api` IP / write limiters, so page views never use up an office's shared budget. Same-origin on difai.in; the native apps post from `https://localhost` / `capacitor://localhost` to `https://difai.in` as a simple `text/plain` request (no preflight).
- `POST /api/t/active` (signed in): heartbeat `{ vid, sid, path, platform, w }`. 204; superadmins and act-as are ignored. Plain `fetch` in the client, so a failed heartbeat never shows the network notice or signs anyone out.
- `GET /api/admin/analytics/overview?from&to&compare&channel&platform&device` (superadmin) → `AdminAnalyticsOverview`. IST days, both inclusive; default the last 30 days compared with the 30 before; at most 400 days.
- `GET /api/admin/analytics/live` (superadmin) → `AdminLiveNow` (last 5 minutes).

## How the overview counts

- **Visitors / sessions / page views / channels / sources / landing pages**: prospect visits only. A visit from a browser or app already linked to an account made before that visit is that user's activity (DAU / WAU / MAU), not a visitor; visits linked to superadmins or test-email firms are left out.
- **Sign-ups**: first user of each new firm (`users.created_at`), left out the way the activation funnel does: superadmins, firms with a superadmin or a `BILLING_TEST_EMAILS` member, free-launch firms, demo firms. Channel from `came_from` (works for sign-ups made before tracking began); the linked visit (`came_from.vid`) adds device / platform and decides the channel when `came_from` has nothing else.
- **Leads**: `crm_leads.created_at`; channel from the linked user's or demo booking's `came_from`, else the lead's own source (WhatsApp, referral).
- **Demos**: `demo_requests.submitted_at` (test emails left out).
- **Paid / revenue**: the first successful plan payment per firm (`billing_events` subscription_active / renewed / plan_changed, simulated test payments left out); revenue is the GST invoice's taxable value, or the amount / 1.18 when there is no invoice. "New revenue", not all renewals.
- **First AI draft** (funnel): the sign-up's firm has an `ai_token_usage` row with feature `drafting` (the `drafts` table is empty in production).
- **DAU / WAU / MAU**: distinct users in `user_activity_days` on the last day / 7 / 30 days ending `to` (the platform filter applies; channel and device filters do not).
- **Unattributed**: sign-ups / leads / demos / payments with no known source are in the KPIs and in `unattributed`, not in any channel row.
- `previous` is null when compare = none, and for visit numbers when tracking began after the comparison period.

## Limits

- **History before tracking is lost.** There are no server access logs on the new server and docker logs are wiped on each deploy, so this beacon is the only visit history; `trackingSince` says when it began. Sign-ups still have `came_from`.
- WhatsApp and many phone apps send **no referrer**: those visits show as Direct unless the link carries `utm_source=whatsapp` (our nurture / follow-up message links must have it, e.g. `?utm_source=whatsapp&utm_campaign=<flow>`). Instagram / Facebook in-app browsers often send only `l.instagram.com` / `lm.facebook.com`: unpaid social unless the ad link carries utm tags.
- Device-local: clearing the browser or switching devices makes a new visitor.
- Live users are kept in memory (one API process); after a restart the list refills within a minute. Anonymous visitors online come from the database.
- Beacons can be blocked by ad blockers; numbers are a floor, not exact.

## Retention

13 months. No job yet; to trim by hand:

```sql
delete from web_events   where at         < now() - interval '13 months';
delete from web_sessions where started_at < now() - interval '13 months';
```

## Deploy order

API with migration **0142** first (tables, `demo_requests.came_from`, and the repair of `users.came_from` rows that were stored as JSON strings), then the web build. The live API's strict schemas would refuse `cameFrom` on the demo booking, and the web would beacon to a missing endpoint (harmless: 404s are not shown to anyone).

## Privacy text

Privacy text updated 2026-12-29 with the owner's OK (no version bump, so nobody is asked to agree again): the Privacy Policy data table has an "App and website usage (DifAi's own records)" row, the DPDP notice says DifAi keeps its own usage records, and the sub-processor paragraph says they stay on DifAi's servers. Still to do by hand: the App Store privacy label and the Play Data safety form should list "App activity / Product interaction (analytics, not used for tracking)".
