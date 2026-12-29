# Feature: Superadmin command center (Overview, Traffic & sources, Live users)

Status: **built 2026-12-29 (branch feat/admin-command-center), not deployed.** The visitor numbers come from `/admin/analytics/*` (admin-analytics.md, built on another branch). Until that is live, the pages show a friendly "tracking starts after the next update" note, and the Overview still shows sign-ups by where they came from (users.came_from).

## Purpose
The owner said the admin "is not worthy, not pointing features": no analytics, no view of where clients and leads come from (Google, Instagram / Facebook ads, WhatsApp, referrals, ChatGPT…), no live users, no filters or comparisons, not usable on a phone, and no easy way between the admin and the app. This makes `/admin` the one place to run DifAi from, with no need for GA4 or Clarity.

Production on 2026-12-29 shaped the order: 17 real sign-ups, 0 paid, all stopped at payment, none of the 16 sign-up leads ever contacted, and AI assistants convert about 19% of visitors against about 1% from Google. So the Overview leads with **the people to call**.

## Pages

### Overview (`/admin`)
One page, each answer its own titled row, with jump chips at the top:
1. **Live now**: signed-in users and website visitors in the last 5 minutes, who (name, firm, platform icon, page), link to Live users. Polls every 30 s, paused while the tab is hidden.
2. **Today's to-do**
   - Figures: *Signed up, not paid* (last 90 days), *Never contacted*, *Lead response time* (median hours from a lead coming in to the first call or message by a person; share within 24 h; how many are waiting).
   - **Signed up, not paid: call them**: name, email, phone, plan picked or "No plan picked", reached the payment page or not, days since sign-up, last contact; Call (tel:), WhatsApp (wa.me with a short opening line) and Lead / Firm buttons. Newest first, 25 shown.
   - Buckets with counts, top 3 items and deep links: payment problems, new leads not contacted in 24 h, follow-ups due (urgent when overdue), sales tasks due, demo calls today / this week, plans ending in 7 days, free accounts, WhatsApp messages without a Meta-approved template, new errors in 24 h. Buckets with something in them come first (Act now → Today → Worth a look); empty ones collapse into an "All clear" row.
3. **Where people come from** (filter bar applies here and to Users & activity): visitors, sign-ups, sign-up rate, leads, demos, paid, revenue with change vs the previous period; daily trend (one measure at a time); one-sentence channel insight (best sign-up rate with enough visitors, against Google search; tip when it is AI assistants); channels table (top 6, "Best sign-up rate" badge); **Meta ads** card (spend from the ₹/day typed in, visits and sign-ups from Meta ads, cost per sign-up and per visit); funnel (per channel when one is picked under "Came from").
4. **Leads by source and stage**: totals, open leads and their monthly value, won; bar lists by source and by stage; links to Leads and Pipeline.
5. **Money coming in**: MRR, ARR, paying firms, free accounts, new revenue in the period; plan table.
6. **Is DifAi being used**: active today / this week / this month (from analytics, else active accounts), firms, matters, website / Android / iPhone split, AI spend guard, AI use, drafting quality, sign-up funnel by week.
7. **Recent admin activity** + Land Records switch.

### Traffic & sources (`/admin/traffic`)
Summary KPIs + trend; channels (full: leads, demos, revenue) with insight and Meta ads card; sources and campaigns (utm source / medium / campaign); first page people saw; platform and device; funnel. CSV on every table (download on the web, share sheet in the apps). Filters stay at the top while scrolling on desktop.

### Live users (`/admin/live`)
Signed in now, website visitors, count per platform; table of people (name → Users search, firm, platform, page, last seen); pages open now; live visitors by channel. Refreshes every 15 s while visible.

## Filters
Dates (Today, Yesterday, Last 7 / 30 / 90 days, This month, Last month, Custom from/to, India dates, at most a year, never the future), "Compare with previous period" (same number of days just before; on by default), Came from (channel), Platform (Website / Android app / iPhone app), Device (Phone / Tablet / Computer). Kept in the URL (`?range=7d&compare=0&channel=whatsapp…`; defaults are not written), so a view can be shared and survives reload. Logic in `admin/analytics/filters.ts`.

Change is shown as an arrow, a sign and words (▲ 24%, screen readers hear "up 24% on the previous period, better"); better = ink pill, worse = outlined pill. **No colour**: the Chambers design system is strictly black and white (red only for mandatory issues), so the brief's "colour + text" became weight + outline + text.

## API (this branch)
`/admin/command-center`, superadmin only (mounted behind `requireAuth, requireSuperadmin`; the router checks `requireSuperadmin` again).
- `GET /` → `AdminCommandCenter` (`packages/types/src/admin-command.ts`): `buckets`, `unpaidSignups`, `responseTime`, `metaAds`, `leads` (by source, by stage in board order), `signupChannels` (last 30 days, first user of each firm, classified with `lib/traffic-channel.ts`).
- `GET /meta-ads`, `PUT /meta-ads` `{ dailyInr, startedOn, endedOn|null }` (zod strict; stored in `platform_settings['meta_ads_spend']`; audited as `platform.meta_ads.settings`).
- Read-only apart from the spend setting. Every part runs on its own: a missing table or failed query marks only that part `unavailable` / `null`.

Definitions:
- *Not contacted*: `crm_leads.stage = 'NEW'`, `last_contact_at is null`, created over 24 h ago.
- *Response time*: first `crm_activities` row of type CALL / MESSAGE with a `user_id` (a person; automated sends have none), leads of the last 90 days, disqualified left out.
- *Unpaid sign-up*: active firm, not free launch, `plan_status <> 'active'`, created in the last 90 days, no `subscription_active / renewed / plan_changed` billing event; superadmins and billing test emails left out. Checkout started = a `checkout_started` event.
- *Free account*: running plan, not free launch, `mrr_inr = 0` (complimentary and ₹0 custom plans), admin firms left out. Another branch adds proper complimentary tracking; this stays tolerant.
- *Template not approved*: active `crm_message_templates` row with no `wasi_template` (outside the 24-hour window WhatsApp needs a Meta-approved template).
- *Payment problems*: latest of payment_failed / on_hold / payment_mismatch per firm in 30 days with no successful payment since.

## Shell and the app
- Menu: **Insights** (Overview, Live users, Traffic & sources, AI usage) · **Leads & sales** (Leads, Pipeline, Tasks, WhatsApp flows, Message templates, Automations, Wireflow) · **Clients** (Firms, Users, Billing, Free accounts, Demo requests) · **Operations** · **Configuration**. "Leads" (`/admin/sales/leads`) and "Free accounts" (`/admin/complimentary`) are built on other branches (`ADMIN_PENDING_ROUTES` in nav.ts; remove them there once routed).
- Top bar: group + page title (no raw path), theme toggle, **Open DifAi app** (→ `/app/dashboard`). Sidebar: "Open DifAi app" and Sign out.
- In the app a superadmin sees **Admin console** at the top of the sidebar (the phone dock's More opens the same drawer, so it is there in the Android and iPhone apps too) and a link in the superadmin banner.

## Phones and the apps
360 px up: KPI tiles two across, tables become cards (`.tbl` + lib/chambers.ts), filter bar wraps two across, jump chips scroll sideways, buttons 44 px on touch, top bar sticky under the iPhone status bar (`html.ios-app`), Android back = browser back. Charts: SVG drawn by hand (no chart library in the app), 2px ink line, faint wash, hover / tap / arrow-key crosshair, "Show as table".

## Files
- api: `routes/admin-command.routes.ts`, `services/admin-command.service.ts`, `routes/__tests__/admin-command.test.ts`, mount in `routes/index.ts`.
- types: `packages/types/src/admin-command.ts`, `AuditAction` `platform.meta_ads.settings`.
- web: `admin/analytics/*` (filters, channels, format, csv, queries, FilterBar, parts, TrendChart, TrendCard, tables, Funnel, LiveStrip, NeedsAttention, CallList, MetaAdsCard, Insight, PlatformIcon), `admin/views/{AdminDashboardView,TrafficView,LiveView}.tsx`, `admin/{nav.ts,AdminShell.tsx,AdminSidebar.tsx}`, `styles/chambers/admin.css`, `components/shell/{Sidebar,SuperadminBanner}.tsx`, icons `phone monitor pulse trend external` in `packages/ui`.
- tests: `admin/__tests__/{nav,analytics-filters}.test.ts`, `admin/analytics/__tests__/command-center.test.tsx` (+ `fixtures.ts`, also used for screenshots).

## Open
- The funnel shows whatever steps `/admin/analytics/overview` sends; the analyst asked for visits → sign-up → plan picked → payment page → paid → first AI draft → active week 2 (the analytics branch owns the step list).
- Meta ad spend is one ₹/day with start / stop dates; a change of budget mid-campaign needs a history (not built).
- tel: / wa.me links in the Android and iPhone apps depend on the shell opening external links.
