# Came from (sign-up source)

Owner 2026-12-16: "yes definetly" to recording where each sign-up came from, after seeing 16 firms on /admin/firms with no way to tell organic leads from others.

## What is recorded
On the first visit to any DifAi page (SEO pages and the app page), an inline script (`apps/web/seo/came-from.mjs`, added to SEO pages by `render.mjs` and to `index.html` by a Vite plugin) saves in the visitor's own browser (localStorage `difai-came-from`), once:
- `ref`: host name of the site that sent the visitor (no path, no query). DifAi's own hosts are ignored.
- `landing`: the first DifAi page (path only).
- `utm_source`, `utm_medium`, `utm_campaign`, `utm_term`, `utm_content` when the link carried them.
- `firstSeen`: time of that visit.

First visit wins: later visits never overwrite it. Nothing is sent anywhere until the person creates an account: the three sign-up calls (`useAuth.ts`) add `cameFrom` to the request.

## Server
- `cameFrom` is optional on `/auth/sign-up`, `/auth/google/sign-up`, `/auth/signup/email/complete`. `lib/came-from.ts` keeps only the fields above (host must be a bare host name, landing a path, utm text capped at 100); anything malformed is dropped and never refuses a sign-up. Other unknown keys are still refused (schemas stay strict).
- Stored in `users.came_from` (jsonb, migration 0131). Null for accounts made before this, invited members and co-counsel guests.

## Admin
/admin/users: a "Came from" column (Google search, Bing search, ChatGPT, WhatsApp, Facebook, LinkedIn, Play Store, "Campaign: source / medium", "Website: host", or "Direct (typed, bookmark or app link)"), and in the details panel and CSV: Came from, Sent by website, First page visited, Campaign tags, First visit. Labels: `apps/web/src/admin/came-from-label.ts`.

## Limits
- WhatsApp and many phone apps send no referrer, so those visits show as Direct unless the shared link carries utm tags (for links you share yourself, add e.g. `?utm_source=whatsapp&utm_campaign=<name>`).
- Browser-level: a visitor who first came on another device or cleared their browser shows the visit they made on the device they signed up from.
- The Android app is sign-in only, so app installs never create a record here (see Play Console for installs).

## Deploy order
API (with migration 0131) before web: the live API's strict schemas would refuse the new field.
