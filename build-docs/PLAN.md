# PLAN — SEO/AEO Phase 3: get DifAi known and quoted outside our own site (APPROVED 2026-12-07: owner "ok proceed" = recommended D1/D3/D4/D5/D6; D2 waits for an advocate's name) → features/seo-aeo.md#phase-3

# PLAN — Admin v3: superadmin console rebuilt from the owner's build spec (APPROVED 2026-12-04: owner "yes proceed" = all recommendations, D9 = retention period set by the owner in Platform config, months + days) → features/admin-v3-*.md

## Goal and scope
- Owner (2026-12-04): rebuild /admin following the owner's file `NUSI Super Admin - build spec.md` (surveyed from Sirah's NUSI product), **in DifAi's colours**.
- For: DifAi's own team (superadmins) running sales, onboarding, billing, comms and operations from one console.
- In: every spec screen that maps to DifAi (table below), the spec's Part 6 fixes, and gaps found in DifAi's own code during the survey.
- Out: NUSI-only items (nutrition data, meal slots, trials, setup fees, practice WhatsApp numbers via Evolution, demo-account switch, webinars), Razorpay refunds from the console (D7), public demo booking with slots/Meet (D5, later), firm data deletion job (retention is read-only first).

## Spec → DifAi map
| Spec screen | DifAi today | This plan |
|---|---|---|
| Shell, nav, AdminHeader, audit | 9-item flat menu, PageHeader, audit_log (not append-only) | A1 shell: 6 groups, Chambers colours, append-only audit, admin alerts |
| Sirah team | none (SQL only) | B1 team + **fix: /admin trusts the JWT claim; revoke doesn't bite until token expiry** |
| Platform config, Privacy policy | platform_settings, FreePlanView, TERMS_VERSION in code | B2 config (code catalogue, switches) + read-only policy/acceptance view |
| Practice onboarding | none (wizard planned: admin-onboard-client.md) | C1 setup link → same create path as the wizard |
| Workspaces, detail, Users | FirmsView, FirmDetailView + Firm 360, UsersView | C2 filters, CSV, health, plan stage from access rules, internal flag, counts-only privacy |
| Subscriptions, Billing, Reminders | BillingView, plan_renewal_reminders job | C3 subscriptions, ending-soon, reminder board with manual send |
| Leads, Call script | demo_requests + firm_enquiries + survey_responses with **no admin screen** | D1 sales board + call script |
| Webinar leads | — | skipped (D6) |
| Announcements | — | E1 with edit, server-side dismissals, optional push |
| Content calendar, Video scripts | files in sales/ and films/ | E2 optional (D6) |
| Platform health, Integrations | `/health` only, Error log | F1 real checks: engine, land-worker, eCourts sync, payments, Wasi, jobs |
| Compliance, Retention | DPDP self-serve deletion + purge job, no console | F2 queue, hold, export; retention read-only |
| Verifications | Bar Council auto-check, ID document route | F3 manual review queue |
| Overview, AI usage | AdminDashboardView, BusinessOverview, funnel, AI usage + spend guard | G1 rebuilt overview, AI spikes/by feature |

## DifAi colours (owner: "follow the colour of DifAi")
- Strictly black and white (Chambers, tokens.css): ink sidebar, white cards on the grey canvas, Source Serif titles, Inter text, light + dark.
- Spec's teal/amber/rose/sky/violet → neutral outline pills with words; "warning" = bold text; charts in ink/grey.
- **Red only as a button that names a mandatory issue** ("Approve 3 clients", "2 erasure requests overdue", "eCourts sync failed").

## Project memory that applies
- Paid-only sign-up, no trials (2026-11-16) → spec trial flows become plan-renewal flows; approval picks a plan.
- Custom plans paid/free, any size (2026-12-03, admin-onboard-client.md awaiting approval) → C1 reuses its create transaction; approve both together.
- No client data in admin views/checks; advocate–client confidentiality → counts only, never client/matter names (D2).
- Prod has no SMTP → no email anywhere here; bell + web push for us, wa.me / Wasi for clients.
- Claude only; Wasi templates for automated WhatsApp; wa.me for hand-sent messages.
- Admin login (username + password) stays; don't change its password.
- Live DB: additive migrations only, owner approves each before prod; numbers at build time (0128 password reset, 0129 onboard client).
- Build in a worktree from origin/main, never the OneDrive folder.

## Features (build order; one doc each)
1. **A1** admin-v3-shell.md — menu groups, colours, shared states, append-only audit, admin alerts.
2. **B1** admin-v3-team.md — superadmin DB re-check (security), Team page.
3. **B2** admin-v3-config-policies.md — config + policies (read-only legal).
4. **C0** admin-onboard-client.md (existing plan) — wizard + create transaction.
5. **C1** admin-v3-onboarding-link.md — self-fill setup link.
6. **C2** admin-v3-firms-users.md — directory, detail, users, internal flag.
7. **C3** admin-v3-subscriptions-reminders.md — subscriptions, billing filters, reminder board, one MRR.
8. **D1** admin-v3-sales-leads.md — sales board + call script.
9. **E1** admin-v3-announcements.md.
10. **F1** admin-v3-health-integrations.md.
11. **F2** admin-v3-compliance-retention.md.
12. **F3** admin-v3-verifications.md.
13. **G1** admin-v3-overview.md — last; aggregates everything.
14. **E2** admin-v3-marketing.md — only if D6 says yes.
- Per feature: migration (local DB) → API + tests → page → screenshot check 360–1920 light/dark → regression of its impact map → commit → push. Prod migration only with owner OK; deploy on owner's "deploy".

## Decisions needed from the owner (recommendation first)
- **D1** Setup link and the console wizard share one create path; approval picks Paid custom / Free custom / Self-serve. Approve admin-onboard-client.md with this plan. *Recommended.*
- **D2** Admin screens show counts only, never a firm's client names, matters or documents (the spec lists each practice's clients). *Recommended.*
- **D3** Legal text stays in code; Policies page is read-only (version + who agreed). Not browser-editable policy text. *Recommended.*
- **D4** Lead stage messages open our WhatsApp (wa.me) instead of Wasi templates (each template needs Meta approval). *Recommended.*
- **D5** Public demo booking with slots + OTP + Meet: later, not in this plan. *Recommended.*
- **D6** Skip webinar leads; content calendar/video scripts only if you want them (they already live in files). *Recommended: skip both.*
- **D7** No refunds from the console; use the Razorpay dashboard. *Recommended.*
- **D8** Add an "Internal" flag for our own/demo firms, excluded from revenue, renewals and retention. *Recommended.*
- **D9** DECIDED 2026-12-04: the owner sets the retention period (months + days) in Platform config; no fixed default in code beyond a first value of 6 months.

# PLAN — Court Mode: DifAi works offline in court (APPROVED 2026-12-02) → features/court-mode-*.md

## Goal and scope
- Advocates normally have internet; inside court the signal is gone or lags. The app must then switch by itself to what is saved on the phone, and send what they write once the signal returns. Everything except AI works offline.
- Approval report (owner-facing): https://claude.ai/artifact/TkaNitzw4TmiZ3ySeFAHK7. Final plan approved in chat 2026-12-02 ("yes proceed").
- Owner: launch ALL features together (one web deploy + one Play release at the end); per-feature commits as usual.
- Out of scope: AI offline (Claude-only rule), judgment search, live eCourts, eFiling, Land Records, payments, sign-in, sharing.

## Project memory that applies
- Documents are encrypted at rest on the server → copies on the phone are encrypted too, automatically (no PIN, owner).
- Reverses 2026-11-04 "Android app loads the live site": the APK carries its files + self-updates (owner 2026-12-02).
- Reverses 2026-11-16 "Android parked" for this release; Play production needs the owner's OK.
- No live DB change without approval → outbox idempotency migration asked before it runs.
- Black & white UI; red only for a mandatory issue.

## Facts from the code that shape the design
- Auth = JWT (7 d) in localStorage `lexdraft-auth`; 401/402 clear the store outside useSignOut → wipe hooks the auth store, not the sign-out hook.
- No per-case ACL: everything is firm-scoped; `mine` exists only on `/dashboard/today` (today..+7).
- Orders are not stored in DifAi: list from the eCourts snapshot, PDFs via one-shot `POST /ecourts/orders/pdf`.
- Documents link to cases by title text (CaseDocumentsPanel), drafts by `matter` title.
- Signed download URLs expire in 15 min → store bytes, never URLs.
- Calculators are server-side pure functions (limitation 10 KB rules, fees 78 KB tables).
- Bare-act text already in repo JSON (apps/web/seo/statutes, ~1.4 MB).

## Features (build order) — one doc each
1. court-mode-app-install — APK carries the app + self-update; service worker for website/iPhone.
2. court-mode-connectivity — automatic switch (no answer / lag 5 s = offline), steady-signal hysteresis, offline popup + bar.
3. court-mode-store — SQLite (Android app, SQLCipher, auto key) / IndexedDB (web, auto key); nightly cleanup; sign-out wipe.
4. court-mode-prepare — what is saved and when, priorities and limits.
5. court-mode-reader — Court Mode screens + the shared viewer reading saved bytes.
6. court-mode-reference — bare acts, old→new map, formats offline.
7. court-mode-calculators — all four calculators in the browser (shared package).
8. court-mode-outbox — offline writes, sync, idempotency, clash handling.
9. court-mode-draft-edit — small draft edits offline.
10. court-mode-ai-queue — AI requests sent later; opt-in morning pre-drafting.
- Order: 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9 → 10.

## Decisions (owner, 2026-12-02)
- No PIN; automatic encryption. SQLite in the Android app; browser database on web/iPhone.
- APK carries the app files (works offline from install) + self-updates from the server; offline popup with "Open settings".
- Orders: latest order PDF auto-saved; full order list always; older orders on "Save this too".
- Whose hearings: mine + unassigned. Limitation deadlines within 7 days auto-saved. Pre-drafting yes (opt-in, credits shown). All plans. Privacy line approved.
- Nightly cleanup of cases no longer needed (not a full wipe, which would delete tomorrow's evening-saved cases); everything deleted on sign-out.
- 8 AM reminder replaced by a line in the 7 AM brief (server can't know what each phone holds).

---
# PLAN — Tamil Nadu Land Records, complete (DRAFT 2026-12-02, awaiting owner approval)

## Goal and scope
- Everything an advocate needs on TN land, in one place, like Landeed's TN range but filed into the case / title report: Patta/Chitta, A-Register, FMB, TSLR, Poramboke, EC, guideline value, SRO jurisdiction, Patta transfer history, application status.
- Works when a government site is down (saved copies, status, notify, upload).
- Out of scope: automating the OTP (company phones), bulk copying / name search, field services (physical survey, offline Patta applications, old survey records from taluk archives), paying for certified copies on the advocate's behalf, commercial data providers (owner).

## Sources (all official TN government sites)
| Source | Gives | Gate |
|---|---|---|
| eservices.tn.gov.in | Patta/Chitta, A-Register, FMB, TSLR, Poramboke, application status, Verify Patta | OTP to advocate's mobile / captcha — **live in DifAi** |
| tnreginet.gov.in | EC, guideline value, SRO jurisdiction | to confirm in one read-only probe (login? captcha?) |
| tamilnilam.tn.gov.in | Patta transfer history (2016+) | to confirm in probe |
| lgdirectory.gov.in | district / taluk / village codes (no records) | manual download by owner |

## Project memory that applies
- All-India plan above stays; TN goes first (owner 2026-12-02). Advocate types every OTP/captcha. Government's own document is the result. Monochrome UI. Claude only. Additive migrations, owner approves live ones.
- 2026-12-02: eservices.tn.gov.in not answering from this PC (21 s timeouts) while tnreginet/LGD answer; server check pending.

## Where this plan pushes back
- Landeed's "all data" = state websites + years of stored copies + staff. We match the first two; staff services stay out.
- Shared saved copies across firms (Landeed-style "instant") need a lawyer's written opinion first (owner names = personal data; DPDP s.3(c)(ii) may exclude records the law requires to be public — arguable).

## Phases and features (one doc each)
### TN-1 Reliability — "server down" fix (≈2 weeks)
1. `features/land-worker.md` — ✅ built b1fdc11; deploy needs LAND_WORKER_SECRET on the server.
2. Server reachability check of eservices / tnreginet (one curl from the VPS) → if our server is blocked, ask TN NIC to allow its address.
3. `features/land-saved-copies.md` — ✅ built 2026-12-02 (not deployed; needs 0126 on prod).
4. `features/land-portal-status.md` — status banner, "notify me when back", portal-change alert.
5. `features/land-upload.md` — upload a Patta/FMB/EC got elsewhere (client, e-Sevai, taluk office) → filed + read like a fetched one.

### TN-2 Coverage (≈2–3 weeks)
6. `features/tn-reginet.md` — EC, guideline value, SRO jurisdiction from tnreginet (one adapter).
7. `features/tn-tamilnilam.md` — Patta transfer history.
8. `features/lgd-locations.md` (TN only) — LGD TN villages + mapping to eservices/tnreginet codes; picker works when sites are down.

### TN-3 Value (≈2 weeks)
9. `features/land-english-summary.md` — English reading of Tamil Patta / EC.
10. `features/land-title-pack.md` — one request: Patta + FMB + EC + guideline value → indexed bundle in the title report.
11. `features/land-shared-copies.md` — DifAi-wide store of fetched government documents; **only after the legal opinion**.

### Parallel (owner / company)
- `features/land-official-access.md` — TNeGA letter (official access), API Setu registration.
- Lawyer's opinion on shared copies (item 11).

## Build order
1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9 → 10 → 11. Each: tests mapped to its acceptance criteria, TN flow regression, own commit + push, deploy only on command. Other states start after TN-3.

## Needs from you
1. Approve this plan.
2. "deploy" for item 1 (I add the secret on the server) and allow the read-only server check (item 2).
3. LGD Tamil Nadu files (district, sub-district, village) from lgdirectory.gov.in.
4. English summary price (suggest ½ credit). Title pack price (suggest sum of parts).
5. Lawyer for the shared-copies opinion; company documents for TNeGA / API Setu.

# PLAN — Land Records for every state in India (APPROVED 2026-12-02: Tamil Nadu first, other states only after TN is done)

## Goal and scope
- Advocates fetch the official land record for land in **any state/UT**: Record of Rights (Patta, 7/12, RTC, Pahani, Khatauni, Jamabandi, Khatian…), the map (FMB / village map / sketch) where the state publishes one, later Encumbrance Certificates.
- The state of the **land** decides the website, not the advocate's own state (a Chennai advocate may need Karnataka land).
- Fixes the original complaint first: TN Land Records "keeps going down".
- Out of scope: name search across a state (needs bulk copying of records); automatic captcha solving; IP rotation or token replay; commercial data aggregators (owner, 2026-11-30); native in-app browser (Android parked).

## Project memory that applies
- Owner: no aggregators; LGD codes as the location base; all states (2026-11-29 → 12-02).
- TN today: server-side Playwright, advocate types OTP/captcha (tn-land-records memory). Its lessons (one-time `rno` tokens, throttling on quick repeats, searches lost on deploy) shape the design.
- `features/land-records-tn-gate.md` (LIVE 7c889c2): platform switch + firm override stay; the "TN advocates only" rule is replaced.
- Government's own document is the result; parsed tables are only a fallback (310462c). Monochrome UI. Claude only (claude-sonnet-5-5). Additive migrations only, owner approves live ones.

## Where this plan pushes back
- "All states" ≠ one release. ~32 states/UTs publish records online, each a separate website that changes on its own. Plan covers all of them, built in waves of ~1 state/week after the base. Realistic: base ≈ 3 weeks, all states ≈ 8–9 months at one state a week (faster if two run in parallel).
- Without aggregators, a state shows "coming soon" until its connection is built.
- Gemini's in-app WebView + autofill cannot work on the web (browsers block reading/filling another site). Web = our server worker; WebView only if the Android app returns.
- 4 states have no online RoR per DoLR (Arunachal, Meghalaya, Mizoram, Nagaland) — the screen says so and explains the offline route.
- API Setu/DigiLocker: apply, but DigiLocker returns the owner's own documents with the owner's consent; it can't serve third-party title searches. Bonus route, not the base.
- Upkeep is the real cost: a daily gentle check per state warns us when a portal changes.

## Features (prioritised; one doc each)
1. `features/land-worker.md` — browser work moves out of the API into its own container; searches survive API deploys. **Fixes "server down".**
2. `features/land-saved-copies.md` — every fetched record saved on the case with its date; shown when a portal is down.
3. `features/land-portal-status.md` — per-state up/slow/down check, banner, queue + notify for non-OTP services.
4. `features/lgd-locations.md` — LGD state→district→sub-district→village table + per-state portal code mapping.
5. `features/land-state-adapters.md` — one contract for every state; forms from settings; TN ported first; access by state of the land; state waves.
6. `features/land-english-summary.md` — on request, Claude reads the regional-language record → English summary card; original untouched.
7. `features/land-ec.md` — Encumbrance Certificates (registration portals), after RoR waves 1–2.
8. `features/land-official-access.md` — non-code: API Setu / DigiLocker / LGD access applications by Sirah Digital.

## Build order
- **Owner 2026-12-02: Tamil Nadu first.** Phase TN = land-worker → saved copies → portal status + queue → TN onto the adapter contract → English summary, all for TN only. LGD import, the access-rule change and states waves start only after Phase TN is live and stable.
1. land-worker (TN on it) → 2. saved copies → 3. portal status + queue → 4. LGD + adapter contract, TN ported, access rule → 5. English summary → 6. State waves 1–4 (one commit + deploy per state) → 7. EC.
- 8 runs in parallel from day 1 (owner/company paperwork).
- Each feature: tests mapped to its acceptance criteria, regression of TN flow tests + land-access tests, own commit, deploy only on command.

## Needs from you
1. Approve this plan (or change wave order).
2. VPS memory for the worker: run `free -h` on the server and paste it (worker ≈ 1–1.5 GB).
3. LGD files: download the all-India village/sub-district files from lgdirectory.gov.in (site asks a captcha; we don't script it) — or wait for item 8.
4. English summary price in credits (suggest ½ credit, like regional translation).
5. Go for the new migrations on prod when each feature is ready.

# PLAN — SEO/AEO Phase 2: get named for "all-in-one" queries (APPROVED 2026-11-30) → features/seo-aeo.md#phase-2

# PLAN — Open and edit your own document (APPROVED 2026-11-23; LIVE e22a280)

## Goal and scope
- Advocates open a Word/PDF file drafted outside DifAi, edit it in the Draft editor for a client case, several cases (separate copies, owner chose Option A), or no case, and download it with their own layout.
- Out of scope (v1): "Save as case notes" (owner to clarify), editing headers/footers/footnotes/text boxes, tracked changes, .odt/.rtf.

## Project memory that applies
- No live DB change without the owner's go: migration 0122 adds two nullable columns to drafts (additive).
- Documents stay encrypted (document-encryption). No AI used for open/edit/save/download, so no credits. AI tools keep today's prices (credits-not-pages).
- Black & white UI; red only for a mandatory issue.

## Feature
- `import-edit-document` (features/import-edit-document.md).

## Build order
1. Engine: `/v1/read-docx` + apply-edits alignment for inserted/deleted paragraphs (+ tests).
2. API: migration 0122, `/drafting/document/open`, edited file re-filed into Documents on save (one row, firm-visible), source docx on reopen, copy / add to case (+ tests).
3. Web: Open a document (Draft page), Edit in DifAi (Case → Documents), Copy to another case / Add to a case.
4. Regression: engine pytest, api + web vitest, E2E draft flow. One commit `feat(import-edit-document)`, push. Deploy only on command.

# PLAN — Competitive improvement in stages (APPROVED 2026-11-20; PAUSED by owner after Day 1 — waiting on team decision about High Court scope)

## Goal and scope
- Close the gap with research tools (Supreme Today AI: ~1 crore judgments, citator, ₹11k–33k/yr) without becoming a library. Keep DifAi's edge: drafting + eCourts + diary + team + billing in one app at ~₹699/mo.
- Order: fix what's half-shipped and start measuring → case law inside drafts → conversion → daily habit → expand.
- Out of scope: matching their library size, foreign judgments, writing legal news, statute commentary (licensing), Android until Stage 4.

## Project memory that applies
- Claude-only AI (Sonnet 5.5); credits not pages; paid-only sign-up (2026-11-16) — Stage 2 asks the owner to revisit, does not change it silently.
- Judgments corpus code exists (0098/0099, dbc14d2; ingest/embed scripts; draft-guards checks cited judgments). Never on prod. It throttled Supabase on 2026-11-03 → corpus must NOT live on Supabase.
- No live DB change without owner's go; additive only; no test data on prod.
- UI black & white; red only for a mandatory issue (an unverified citation qualifies).

## Stages (each ends with a gate; next stage starts only when the gate passes)

### Stage 0 — Stabilise and measure (≈1 week)
1. `live-state-audit` — one list of every built-but-not-live item (judgments, Bar Council at sign-up, 5 "Soon" features, E2E suite, OneDrive's 33 held-back files); owner marks ship / cut / park for each.
2. `activation-funnel` — admin tile: signed up → paid → first draft → active week 2 → renewed.
3. Process: releases only from main (difai-wt-local); E2E suite run before every deploy.
- **Gate:** every audit item has a decision; funnel shows real numbers.

### Stage 1 — Case law inside drafts (≈3–4 weeks) — the main gap
1. `judgments-live` — corpus on the VPS Postgres: SC (1950→) + Madras HC first, then HCs our users practise in; nightly incremental ingest.
2. `judgment-research` — Research tab searches judgments: court, year, judge, Act/section, party, case no.; paragraph hits with para no. + source PDF.
3. `verified-citations` — every judgment in a draft must be one we hold; unverified ones flagged red with "replace / remove".
4. `citator-v1` — "Cited by" + "possible negative treatment" warning on any judgment (flagged as a check, never as a ruling).
5. `case-binder` — chosen judgments → one indexed PDF.
- **Gate:** 95% of judgments cited in 50 test drafts are verified in the corpus; search p95 < 2 s on prod; no DB slowdown.

### Stage 2 — Conversion (≈1–2 weeks)
1. Trial decision (owner): A) one free draft, B) 7 days + small credit cap, C) stay paid-only + 7-day refund. Google sign-in stays the abuse guard.
2. First draft in under 5 minutes: guided first draft from a sample matter.
3. Pricing page: "DifAi vs a research subscription" table (generic, no competitor names).
- **Gate:** sign-up → first-draft rate measured and improved vs Stage 0 baseline.

### Stage 3 — Daily habit (≈2–3 weeks)
1. Voice dictation in Draft box + case notes (Indian languages).
2. Daily WhatsApp digest: new SC/HC judgments matching the advocate's case types (from our own ingest, not news).
3. Scans/photos with OCR into matters (verify what exists first).
- **Gate:** week-2 active rate up vs Stage 2.

### Stage 4 — Expand (driven by funnel data)
- More HCs; re-enable "Soon" features one at a time (eFiling first); revisit Android/iOS.

## Fast-track schedule (owner asked 2026-11-20: shortest time) — ≈12 working days
Speed comes from: reusing the 2026-11-03 corpus code, running slow external waits in parallel from Day 1, one prod deploy per stage (still one commit + tests per feature), and moving low-value items out.

| Day | Build (me) | Running in parallel |
|---|---|---|
| 1 | live-state list ready for owner; activation-funnel tile | Owner: all decisions in one sitting. Submit Wasi template for the judgment digest (approval takes days). Add VPS disk if needed. |
| 2 | judgments-live: migrations 0098/0099 on VPS Postgres (owner's go); SC ingest starts FTS-only | SC ingest + embeddings run in background for days; Madras HC queued after |
| 3–4 | judgment-research (Research "Judgments" mode) | ingest continues |
| 5 | verified-citations (red marker, export warning) — parser already in draft-guards | |
| 6–7 | citator-v1 (cited-by + negative-treatment warning) | |
| 7 | **Deploy Stage 0+1** after E2E suite + gate check | |
| 8 | Trial/first-draft flow (option chosen on Day 1); pricing comparison table | |
| 9 | Voice dictation (browser speech API first; no new service) | |
| 10 | WhatsApp judgment digest (template approved by now) | |
| 11 | case-binder (as a Brief Packs option) | |
| 12 | **Deploy Stage 2+3**; regression run; docs | |

- Moved out of the fast track: OCR of scans (check what exists first), more HCs (nightly ingest adds them later, no code), Stage 4.
- Not cut for speed: tests per feature, regression runs, owner's go on prod migrations, no test data on prod.
- Risks to the dates: embedding the SC corpus on VPS CPU may take days (search works FTS-only meanwhile); Wasi template rejection delays the digest only; owner decisions not made on Day 1 shift everything.

## Feature docs
- Stage 0–1 docs written now (`features/<name>.md`). Stage 2–4 docs are written and approved at the start of each stage, after checking the code then.

## Needs from you (all on Day 1 for the fast track)
1. Approve the stages, order and fast-track schedule.
2. Corpus on the VPS Postgres (SC ≈ a few GB with embeddings; each large HC more) — OK to add disk? Run `df -h /` on the server and paste it.
3. Go for migrations 0098/0099 on the VPS DB on Day 2.
4. First HCs after Madras: which courts?
5. Trial option A / B / C (needed by Day 8).
6. Ship / cut / park for each live-state item.

---

# PLAN — Superadmin console v2 (approved 2026-11-17, built on feat/admin-console-v2)

## Goal and scope
- The DifAi owner runs the business from `/admin`: current v5 plans, revenue, per-firm support, AI spend control, per-user AI caps, custom (Enterprise) plans with manual payment + GST invoice.
- Out of scope: customer Autopay (owner decision 2026-11-14 stands); topping up Anthropic credit by API (not possible: Admin API has no billing/auto-reload; stays in Anthropic Console); firm-owner-set user caps; feature switches and health/jobs pages (not picked).

## Project memory that applies
- Pricing v5 is live in code (0113); no Autopay; paid-only sign-up; manual renewal with 7-day reminder.
- GST invoices from SIRAH DIGITAL GSTIN; exact 18% check kept.
- Black & white Chambers UI; no live DB change without approval; no test accounts; keys only in /etc/lexdraft/secrets.env.
- Sonnet 5.5 for drafting; Contract Review on OpenAI → spend guard covers both providers.

## Where this plan pushes back
- "API auto pay" can't be controlled by API; we control spend instead (budget, alerts, pause). Owner chose this 2026-11-17.
- Prod overview shows 0 AI tokens in 30 days: numbers can't be trusted until recording is fixed → it is step 0.

## Features (prioritised; one doc each)
1. `features/admin-ai-spend-guard.md` — step 0 usage-recording fix, provider spend, budget alerts, platform/firm AI pause.
2. `features/admin-custom-plan.md` — custom plan form (price, credits, seats, period) + manual payment + GST invoice; bigger credit grants with optional payment.
3. `features/admin-per-user-usage.md` — per-user usage report + monthly credit cap.
4. `features/admin-firm-360.md` — v5 plan mix/MRR on Overview, firms list, Firm 360 tabs.
5. `features/land-records-tn-gate.md` — (owner, added 2026-11-17) Land Records for Tamil Nadu advocates only, superadmin switch + per-firm override, "coming soon" for other states.

## Build order
- One additive migration 0114 (platform_settings, firms.ai_paused, firms.custom_plan_name, users.credit_cap_month).
- 1 → 2 → 3 → 4 (4 hosts the UI of 2 and 3 on Firm 360; built last as the shell around them). One commit per feature, tests per acceptance criteria.

## Needs from you
- An Anthropic Admin API key (`sk-ant-admin…`, Console → Settings → Admin keys) and, optionally, an OpenAI admin key — I put them in the server secrets file only.
- A go for migration 0114 on prod + Supabase when deploying.
- Read-only SQL on prod for step 0 (counts only).

# PLAN — Open drafting: any legal document (approved 2026-11-08)

## Goal and scope
- Goal: an advocate can ask for any Indian legal document and get a complete, carefully checked draft, whether or not DifAi has a format for it. Match or beat a general AI and DraftBotPro.
- For: practising advocates, Tamil Nadu first, all-India law where it applies.
- Output must read and look as a practising advocate drafts it: same structure, phrasing and Word layout as our built-in formats and the firm's own formats, with no AI style.
- Out of scope now: drafting in Tamil or other languages; new built-in formats (demand log decides later); live database changes; deployment.

## Project memory that applies
- 84 built-in formats stay as the first choice when they truly match: they have engine rules and tests. Nothing waits on them.
- Sonnet 5.5 only. Testing through the Agent SDK, never the API. Never invent facts. Black and white UI. No live DB changes; this plan needs no migration.
- Deploy only on command. Live server needs a funded AI key; the current Anthropic key has no credit.

## Where this plan pushes back
- "Correct like ChatGPT" is too low a bar and not a guarantee. General AIs cite wrong sections and invent cases. This plan adds a blueprint, a review pass and code checks, and marks what could not be verified. An advocate must still check every draft.
- Beating DraftBotPro can only be claimed after scoring its real drafts.

## Features (detail: `features/open-drafting.md`)
1. F1 Router that can say "not on the list": no more wrong-format substitution.
2. F2 Open drafting flow: blueprint, draft, review, repair.
3. F3 Law and citation safety.
4. F4 Word layout per kind of document.
5. F5 Composer: honest label, points to confirm, citations to verify.
6. F6 Proof: 30 out-of-list briefs, blind scoring against a plain AI.

## Build order
F1 → F2 → F3 → F4 → F5 → F6. F3 needs F2's draft; F5 needs F2 and F3's notes; F6 scores the whole flow. Each feature is tested and committed on its own.

## Needs from you
- Approval of this plan.
- Optional, for F6: DraftBotPro drafts of 5 to 10 of the test briefs from its free plan.

---

# PLAN — Mobile app upgrade (approved 2026-11-03)

## Goal and scope
- Make the existing Capacitor Android app (Play 2.0.2, `in.sirahdigital.difai`) feel native and safe for client data: lock, push, offline reads, and three phone-first interactions.
- Same web bundle, same API. Capacitor plugins only where the WebView can't do the job.
- Out of scope: Flutter/RN rewrite (rejected 2026-11-03), iOS build, OneSignal, offline *editing*, case tags (no tag model exists), Play Billing (separate track), deploy.

## Project memory that applies
- Strictly black and white; red only as a button naming a mandatory issue → Limitation Ring is ink; red button only when ≤7 days.
- No live DB changes without approval → migration 0100 (device tokens) is additive and needs a yes before it runs on Supabase/prod.
- Play: 2.0.2 production is in review. Release decision (c): build now; ship APK 2.1 only after 2.0.2 is approved, so the review isn't reset. Nothing here touches payments, so it doesn't wait for Play Billing.
- Android WebView: no Web Speech, no inline PDF; OneDrive locks android/app/build (Gradle output already moved).

## Architecture (how it fits)
- Web: `apps/web/src/lib/native.ts` stays the single native entry; new `lib/app-lock.ts` and `lib/push.ts` loaded only when `Capacitor.isNativePlatform()`.
- Server: push rides the existing in-app feed. `notificationsStore.create()` (notifications.service.ts) → after insert, enqueue `push.send` (pg-boss) → FCM HTTP v1 to that user's device tokens. Every existing notification (eCourts sync summaries, co-counsel, eFiling) gets push for free.
- Limitation alerts: new daily pg-boss cron (09:00 Asia/Kolkata) creates notifications at 90/30/7/1 days, `dedupe_key = limitation:<id>:<n>`.
- Offline: TanStack Query cache persisted for an allow-list of read queries; cleared on sign-out.

## Feature list (prioritised) — one doc each in `features/`
1. **mobile-biometric-lock** — fingerprint/face/PIN gate on launch and resume.
2. **mobile-push** — FCM device registration + server send; tap opens the right screen.
3. **limitation-alerts** — 90/30/7/1-day notifications (needs 2 for the phone buzz).
4. **mobile-offline-cache** — diary, case timelines, recent drafts readable offline.
5. **limitation-ring** — dashboard ring widget.
6. **case-swipe-actions** — swipe a case card to archive / add hearing.
7. **draft-citation-sheet** — tap a citation in a draft → bottom sheet with the section text.
8. **launch-splash** — DifAi + Powered by Sirah Digital over an ink courtroom (user request 2026-11-03). Built.

## Build order
1 → 2 → 3 → 4 → 5 → 6 → 7. 1 and 4 together protect cached data (no offline cache without the lock). Each: implement, tests, run, regressions, docs, commit `feat(<name>): …`, APK smoke test on a device.

## Needs from you
- Firebase: add Android app `in.sirahdigital.difai` to Cloud project difai-513007, download `google-services.json`, and create a service-account key for FCM send (stored as a server secret, never committed).
- Approval for migration 0100 (`push_devices` table).
- Git: there is still no repo here, so the per-feature commits can't happen until one exists.

---

# PLAN — eFiling redesign in DifAi's design (approved 2026-11-03)

## Goal and scope
- Redesign the whole logged-in and logged-out eFiling experience (`/app/efiling`) in DifAi's Chambers design (`apps/web/src/styles/CHAMBERS.md`), organised the way an advocate works, not the way the portal's menus are laid out.
- Same data and behaviour: every screen still reads the advocate's live filing.ecourts.gov.in account; every portal action keeps its confirmation; captcha/OTP typed by the advocate; the portal → DifAi sync stays.
- Out of scope: API/service changes (only if a screen needs data it doesn't get today), new portal actions, the marketing site, the rest of DifAi, deploy.

## Project memory that applies
- Strictly black and white; red only as a button naming a mandatory issue (e.g. "Cure 1 objection"). Light + dark.
- 2026-11-03: eFiling fully in DifAi design; replaces the 2026-11-02 portal-copy layout (portal chrome clones go).
- No live DB changes; no test accounts; deploy only on "deploy".

## Feature list (prioritised) — detail in `features/efiling-redesign.md`
1. **Shell + navigation + Sign In** — PageHeader "eFiling" with a connection chip; `PillNav` sections; Sign In as a centred DifAi card.
2. **Overview** — stat cards (serif figures), "Needs attention" (objections as red named buttons), hearings calendar + today's listings, sync status.
3. **Filings** — one table of every filing (portal drafts, eFiled, completed pleadings, prepared in DifAi) with status chips, search and filters; a filing opens a side panel with Documents / Status / Court fee / Oath / History and the PDFs.
4. **Cases** — My Cases (group by district/date; pending/disposed), case detail, Search Cases, Planner, Import/Export.
5. **Forms** — New filing (stepper), Pleadings, Payments, Applications, Vakalat & Partners in one form system (sections, 2-column fields, one primary action).
6. **Cleanup** — remove PortalChrome, efiling-portal.css and portal-copy styling; shared pieces reduced to Chambers primitives.

## Build order
1 → 2 → 3 → 4 → 5 → 6. Each step: implement, update tests (UI selectors), run all eFiling suites, screenshot light/dark/phone, commit `feat(efiling-redesign): …`.

## Open question for approval
- Section names/grouping in feature doc §Navigation — confirm or adjust before step 1.

# Questions in the Draft box (approved 2026-11-10)
- **Goal:** a legal question typed in the Draft box gets a short answer, not an intake for a wrong format or a paid open draft. Test 2026-11-10: 0/12 questions answered (8 wrong intakes, 4 full open drafts).
- **Scope:** Draft box (DraftBotModal → start-auto) only. Out: a chat assistant, follow-up Q&A threads, answers inside an existing conversation.
- **Build:** one feature, `features/draft-box-questions.md`. Question-shaped text skips the keyword shortcut; the classifier flags a question; one answer call grounded on our law sources; UI shows the answer with an offer to draft.

# Check what's missing in the Draft box (approved 2026-11-10)
- User asked for a prompt enhancer; chose "show what's missing" over an AI rewrite (a rewrite can change facts). Button always available with text. Detail: `features/brief-check.md`.
# PLAN — SEO, AEO and click-through rate (approved 2026-11-13)

## Goal and scope
- Rank for what Indian advocates search, get DifAi quoted by AI answer engines, and earn the click when we appear.
- Out of scope: paid ads, a blog CMS, bulk AI-written articles, fake ratings, any API/DB change.

## Project memory that applies
- Domain is difai.sirahdigital.in only; GSC + Bing already verified; `#seo-static` live on `/`.
- Black and white UI; landing design untouched. Android app must not show marketing pages.
- Pricing v2 is pushed but not deployed, so the pricing page waits for it.

## Where this plan pushes back
- AI crawlers don't run JS: today they see one short block on `/` and nothing else. Prerendered pages come first.
- CTR is engineered and measured, not promised; it depends on rank first.
- Several landing claims may be untrue (200+ templates, direct e-filing, Hindi, 2026 language roadmap, Indian servers). AI engines repeat them. Confirm before we scale.

## Features (detail: `features/seo-aeo.md`)
1. F1 Prerendered public pages from one content file.
2. F2 Technical fixes: real 404s, robots for AI bots, llms.txt, per-page canonical/OG/breadcrumbs, generated sitemap.
3. F3 Content: 6 feature pages, pricing/faq/about, 5 advocate-reviewed answer guides.
4. F4 CTR: title/description rules enforced by tests, GSC baseline and 4/8-week rewrites.
5. F5 Off-site: profiles + mentions (you), copy drafted by me.

## Build order
F2 → F1 → F4 rules → F3 (feature pages first, guides after your review) → F5. Each tested and committed on its own.

## Needs from you
- Approval; answers to the claim check; training-bot choice; who reviews the legal guides.

---

# PLAN — Document protection beyond the server (approved 2026-11-14)

## Goal and scope
- Goal: documents stay protected after they leave DifAi (download, WhatsApp) and the server key is harder to steal.
- For: advocates sharing drafts and case documents with clients.
- Out of scope: encrypting typed case facts/notes in the database (option 2, user deferred); DRM (stopping a client who has the password from screenshotting or forwarding it).

## Project memory
- Builds on document encryption at rest (8e1a152, same FIELD_ENCRYPTION_KEY), WhatsApp share (372a7c2, f62cc44), signed storage links.
- No live DB changes without approval: feature 2 needs migration 0111 (additive, new table only).
- UI strictly black & white; red only for a mandatory issue.

## Features, prioritised
1. `features/key-lockdown.md`: key out of the app folder into a root-only secrets file; one offline backup held by the owner. Server only, no app change.
2. `features/protected-pdf.md`: "Lock with password" on Share/Download. AES-256 password PDF (qpdf) + "Confidential – for <client> – <date>" watermark.
3. `features/secure-share-link.md`: send a DifAi link instead of the file. Expires (default 7 days), can be revoked, optional password, view count.

## Build order
1 → 2 → 3. Each: tests, commit, push, deploy (2 and 3 rebuild api + web; 3 also needs 0111 approved).

## Needs from you
- Approve this plan.
- Feature 1: you store the key backup (password manager); I won't print it in chat.
- Feature 3: approve migration 0111 on prod when we get there.

# PLAN — Statute section pages at scale (PROPOSED 2026-12-01, awaiting owner approval)

## Goal and scope
- Owner asked for 6,000 blogs (2026-12-01). Pushed back: hand-written guides at that scale = Google "scaled content abuse" risk (site-wide demotion, YMYL legal), and there aren't 6,000 distinct questions. Agreed route: data-driven pages built from official text, verified by machine, released in stages.
- Target ~1,200 pages: BNS sections (~358), BNSS sections (~531), BSA sections (~170), Limitation Act articles (~137). District-court pages (~3,000) only later, if section pages index well.
- Out of scope: rewritten/spun guides, any page without official-text backing, case-law summaries, State-specific variants.

## Project memory that applies
- SEO plan rules (approved 2026-11-13): own wording, title ≤ 60 + DifAi, description 120-155, India Code sources, "Last checked", no business profiles.
- Accuracy rule: every legal fact checked against the Act; unsettled points hedged, no case names.
- Owner skims before publish ("publish all"); web deploy needs an explicit owner command.

## Features (detail: `features/statute-section-pages.md`)
1. **S1 BNS section pages** (~358): section text, old IPC section, and for offences the First Schedule columns (punishment, cognizable, bailable, triable by), links to bail/compounding guides.
2. **S2 BNSS section pages** (~531): text + old CrPC section.
3. **S3 BSA section pages** (~170): text + old Evidence Act section.
4. **S4 Limitation Act article pages** (~137): description, period, time from.
5. **S5 District-court case-status pages**: only if S1-S4 index well; separate approval.

## Build order
S1 (pilot) → watch Search Console 2-3 weeks → S2 → S3 → S4 → decide S5. Release in batches of ~50/week, IndexNow each time.

## Needs from you
- Approve this plan (or change scope/pace).
- Skim the first 20 BNS pages before the first batch goes live.
