# Changelog
- DEPLOYED 2026-12-19 06:56 UTC web only (owner "yes deploy it"): deploy/clarity-20261219 b4758e0 = live deploy/nurture-gate-20261217 97c222f (bf3a18a + line-ending/docs commits) + Microsoft Clarity. Rollback: `ssh difai-vps rollback prev-20261219-065547`. A first try at 06:46 was cut off when Claude Code shut down: it saved prev-20261219-064632 and switched the checkout but never built, so the old web kept serving; rerun 06:55 completed. Verified live: difai.in page carries the Clarity tag zvdncmx1o3 (www.clarity.ms/tag/zvdncmx1o3 200); /, /pricing, /auth, /admin, /api/health, /sw.js 200; app-version.json built 06:56:52, version hash unchanged (only index.html changed). IndexNow not run (no page content changed).
- feat(web): Microsoft Clarity analytics (owner 2026-12-19 "going to add microsoft clarity"). Snippet in apps/web/index.html head, project zvdncmx1o3, loads only when the hostname is difai.in / www.difai.in: not in the Android app (served from localhost, also after self-update) and not in local dev. Masking mode Strict set by the owner in the Clarity dashboard (all text masked in recordings). Live site sends no Content-Security-Policy, so nothing to allow. Privacy policy should name Clarity (owner to decide).
- DEPLOYED 2026-12-17 09:38 UTC api + 09:41 UTC web: deploy/nurture-gate-20261217 bf3a18a = live deploy/guides-1217-20261217 6766ea8 (difai.in only + web first-load perf + 35 guides) + the nurture owner gate. API via `ssh difai-vps deploy-api` (no migration), backup /var/backups/lexdraft/pre-api-20261217-093618.dump, API rollback `ssh difai-vps rollback-api prev-20261217-093618`; web rollback `ssh difai-vps rollback prev-20261217-093905`. Mistake before it: at 09:28/09:30 UTC the gate was first deployed from the older deploy/whatsapp-nurture-20261216 (3cc9cbc), which did not have the later difai.in-only, perf and guides deploys, so for about 6 minutes the web lost the 35 guides and the perf build and the API lost the difai.in defaults (env.ts VAPID_SUBJECT etc.). Web restored by `rollback prev-20261217-093043` at about 09:34, then both apps redeployed from the combined branch. Lesson: base every deploy branch on the branch `ssh difai-vps status` shows as live. Verified live: /, /admin, /auth, /privacy, a 2026-12-17 guide 200; /api/health ok; sitemap 1,268 URLs; gzip served; POST /api/admin/nurture/test 401 without login; NurtureView has "Not live for clients yet", "Approve for clients", "Test on your own number", "Test via Wasi". The nurture job now does nothing until the owner tests and approves. Tests on the combined branch: api tsc clean, 1,395 unit pass (share-links needs .env, as before), nurture.integration 17/17 (one run had 1 failure in the STOP/restart test, then 4 clean runs; same PGlite connection mix-up seen before), web 83 files 18,506 pass.
- feat(admin): WhatsApp nurture owner gate (owner 2026-12-17 "After the test message gone run and after my approval, we can go to the clients"). Nothing reaches a client until the owner sends a test to their own number and switches on Settings -> "Approved for clients" (only possible after a test). Before that the nurture.run job does nothing, and Start / Start again / Open WhatsApp / Send via Wasi for a lead return 409. Messages tab: "Test on your own number" (number kept in nurture settings, not in code) with Send test (wa.me, sample name "Test") and Test via Wasi (real template) on each message; POST /admin/nurture/test; audit nurture.test / nurture.approve. Banner on the page shows the two steps. No migration. After this deploys the live job stops enrolling until approval (it had enrolled and sent nothing so far). See features/whatsapp-nurture.md#owner-gate.
- DEPLOYED 2026-12-17 web only (owner "As you are senior advocate do it" + "publish what passes"): deploy/guides-1217-20261217 7d79f12 = live ea74262 (perf deploy) + the 35 guides written today, all published. Final review per guide: every review note settled from official sources opened today (sci.gov.in, India Code, Indian Kanoon, egazette, SLSA Gazette scan); later Supreme Court rulings added where they change the advice (e.g. Muskan Enterprises 2024: s.148 deposit never below 20%; Western Coal Fields 2025: gratuity forfeiture needs no conviction; MITC Rolling Mills 2025 on s.13(1A) CCA; Shanti Devi 2025 void deed / Art. 65; 9 Sep 2026 curative dismissal keeping V.P. Shantha; Mahendra Singh / Kader Khan split on s.335 BNSS shown as open). 35 APPROVE, 0 HOLD; leftover notes are optional follow-ups only. No advocate name or "Reviewed by" on any page. Rollback: `ssh difai-vps rollback prev-20261217-091736`. Verified live: all 35 pages 200 on difai.in with own canonical, no noindex, in the sitemap (1268 URLs, was 1233), linked from /legal-guides and index.html; old host 301s to difai.in; all 121 source/judgment links 200. IndexNow 1268 URLs -> 200. Tests: web 18504/18504.
- DEPLOYED 2026-12-17 web only (owner "yes do it"): deploy/perf-first-load-20261217 b5482e3 = 082f23c (docs on top of live 7ce5589) + b2fd17d (first-load perf) + changelog. Rollback: `ssh difai-vps rollback prev-20261217-084542`. Verified live: /, /pricing, /auth, /admin, /app/dashboard, /api/health, /sw.js, /app-version.json 200; entry JS index-Ol_w0FXv.js served precompressed (Content-Length 135029, gzip, immutable) in ~0.65 s at ~210 KB/s (was 7-15 s at 10-20 KB/s this morning); sw.js has PRECACHE_PARALLEL = 4; Google client id in the bundle; fonts from the HTML head. IndexNow 1233 URLs -> 200.
- perf(web): faster loads on the slow VPS (owner 2026-12-17: app "loading for so long" since 12-16; difai.in measured at 10-20 KB/s while other sites give ~1 MB/s). Service worker downloaded all ~190 app files (2.25 MB gzip) at once on every visit and after every deploy, competing with the page; now at most 4 at a time and registered 5 s after load. Google Fonts from the HTML head with preconnect (was a CSS @import). Ctrl+K palette, notifications panel, admin shell/login, terms screen and Court Mode prepare load lazily (main JS 139.4 -> 128.3 KB gzip). Build writes level-9 .gz files (scripts/precompress.mjs) and nginx sends them (gzip_static on); woff/woff2 no longer gzipped. Web tests 17908/17908, tsc clean.
- DONE 2026-12-16 16:20 UTC (owner, Google Search Console, steps from Claude): difai.in added as a Domain property, verified by DNS TXT google-site-verification=XCiSFZ... (Hostinger account that holds difai.in; keep the record). Change of address difai.sirahdigital.in -> difai.in confirmed (homepage 301 + verification passed; sample pages only "recommended": the old host still serves files with a dot for the app). https://difai.in/sitemap.xml submitted (first status "Couldn't fetch", the file is fine: 200 text/xml, 1233 URLs). Next: Bing import + Site Move; Android 2.6 with difai.in built in before the old host can stop serving the app.
- DEPLOYED 2026-12-16 15:55 UTC api (owner pasted the settings change as root at 15:52): server apps/api/.env.docker now WEB_PUBLIC_BASE_URL=https://difai.in, CORS_ORIGINS=https://difai.in,https://localhost (copy before the change: /var/backups/lexdraft/env.docker.bak-20261216-155230); no other setting names the old host. Then `ssh difai-vps deploy-api deploy/difai-in-only-20261216` 7ce5589 (= bf5b7fb code): no database changes, backup /var/backups/lexdraft/pre-api-20261216-155344.dump, API rollback `ssh difai-vps rollback-api prev-20261216-155344`. Verified: /api/health 200 on difai.in and the old host; calls allowed from https://difai.in and https://localhost (the app) on both hosts. Email links (sign-in, password reset, invites) now use difai.in.
- DEPLOYED 2026-12-16 15:43 UTC (web only; owner "make all the links difai.in ... do it"): deploy/difai-in-only-20261216 bf5b7fb = live 6503e8c + ea2418f (only difai.in). Rollback: `ssh difai-vps rollback prev-20261216-154303`. Verified live: difai.in, /pricing, /api/health 200; www.difai.in and difai.sirahdigital.in/ 301 to difai.in; old host /api/health and /app-version.json still 200; new bundle 17399c6d (built 15:43:38) names only https://difai.in (was https://difai.sirahdigital.in) and has the Google client id. Installed Android apps pick this bundle up through their self-update and then call difai.in. IndexNow 1233 URLs -> 200. Tests: web 17906/17907 (court-outbox "no signal mid-way" is flaky: passed 2 of 3 alone, no address in it), web + api tsc clean. Server settings + api: see the 15:55 entry.
- DEPLOYED 2026-12-16 13:14 UTC api + 13:18 UTC web (owner "run the database tests and deploy it"; server deploy commands enabled by the owner): deploy/whatsapp-nurture-20261216 6503e8c = live c9c7de7 + 3d7924b (deploy script reference) + fbbbdf1 (WhatsApp nurture) + 6503e8c (consent section said "no optional consents"). API via `ssh difai-vps deploy-api-migrate`: migration 0132_whatsapp_nurture applied (132 total), backup /var/backups/lexdraft/pre-api-20261216-131419.dump (16 MB), API rollback `ssh difai-vps rollback-api prev-20261216-131419`. Before it the deploy stopped safely: the running API (started by hand for came-from) had no saved image, so the owner rebuilt the same version as root and tagged it running; the owner also re-ran the API build as root at 13:15 and 13:16 (same commit, healthy). Web rollback `ssh difai-vps rollback prev-20261216-131810`. Verified live: difai.in, /auth, /privacy, /admin 200; /api/health ok; Google sign-up accepts whatsappUpdates (401 for the fake token, not 400); /api/admin/nurture/overview 401 without login; job nurture.run scheduled; NurtureView chunk has "WhatsApp nurture", "Send today", "Copy for Meta"; sign-up has the WhatsApp box; privacy text updated in both places. difai.sirahdigital.in pages now 301 to difai.in (nginx, not this deploy); its /api/health still 200. No Wasi template set, so nothing is sent automatically yet. IndexNow not run (no public page changed).
- feat(admin): WhatsApp nurture for new sign-ups, 1 week (owner 2026-12-16 "WhatsApp nurture them ... set that flow in my super admin dashboard ... 1 week for each client"; choices: auto + manual any time, all new sign-ups, students on their own track). /admin/nurture (Clients & users): Send today list with one-tap Open WhatsApp (wa.me from the admin's own number), Leads with day progress and start-by-hand, per-lead window (pause/stop/restart/opt-in/STOP, send any step, history), Messages editor (unpaid / paid / student, Solo/Chambers/Firm wording, Wasi template per step, Copy for Meta), Settings. Job nurture.run every 15 min enrols new owners with a verified number and auto-sends steps that have an approved Wasi template, 10:00-19:00 IST, by default only to people who ticked the new optional sign-up box "Send me setup tips on WhatsApp" (consent_log whatsapp_updates). Privacy policy text updated (it said no marketing messages); LEGAL_VERSION not bumped, owner to decide. Migration 0132. Branch feat/whatsapp-nurture, NOT deployed; needs an API + web deploy (API deploy is done by the owner as root). See features/whatsapp-nurture.md.
- fix(contract-review): an empty model answer (live 2026-12-07, right after a connection error) failed the review as "LLM did not return parseable JSON: Unexpected end of JSON input". Now retried once (not on refusal); failures show plain messages (empty / declined / too long / unreadable); stop_reason + token counts logged, never the answer text; max_tokens 4096 -> 8192 (12 verbatim-quote findings could cut the JSON). feat: type the party as the contract names it (features/contract-review-party.md). Not deployed.
- feat(seo-aeo): P3-9 + P3-10 drafts: /ai-tools-for-advocates-india (tools by job, prices and sources from each tool's own site), /difai-vs-vakeelpro, /difai-vs-ecourtsindia; all draft:true, awaiting owner review (preview LEXDRAFT/sales/aeo-phase3/compare-preview). Lawttorney.ai + NYAI pages held (too little stated on their own sites).
- fix(ecourts-sync): a case listed today showed only its last hearing (client report 2026-12-07). eCourts often leaves date_next_list empty (its app shows "Last listed on"); sync now uses date_last_list / the history's next dates as the listing, adds that day to the hearings (today/upcoming/past by IST date), sets next_hearing only to a listing of today or later, and no longer wipes the advocate's own next date when eCourts has none. eCourts' 0000-00-00 filler is now "no date" (it would have failed the sync). Web: eCourts screens show "Last listed on"; new-case modal pre-fills a today-or-later last-listed date. Not deployed.
- feat(seo-aeo): Phase 3 approved (owner "ok proceed" 2026-12-07; plan features/seo-aeo.md#phase-3). P3-0: DifAi schema parentOrganization now names Sirah Digital by @id + url (https://sirahdigital.in/#organization); nothing visible changes; DifAi stays the brand. Week-0 baseline (site audit + nginx crawler/referral counts) in TESTING.md. Copy for P3-3/5/6/7/8 + D6 in LEXDRAFT/sales/aeo-phase3 (outside repo). Not deployed.
- fix(strong-passwords): password-rule mirror test normalises CRLF, so it passes on Windows checkouts (bodies were identical; test compared CRLF text against a "
}
" marker).
- APPLIED 0130_audit_log_append_only on prod 2026-12-04 11:07 UTC (owner "yes, apply 0130"; ledger 130). Backup /var/backups/lexdraft/pre-0130-20261204-110726.dump. Verified: both triggers present, 73 audit rows unchanged, an UPDATE inside a rolled-back transaction is refused, site healthy.
- DEPLOYED admin-v3 A1 + B1 2026-12-04 10:36 UTC (7f6a3c6; api + web; engine and land-worker untouched). Owner OK ("yes proceed"). Migration 0130_audit_log_append_only NOT applied (pending; ask before applying). Backup /var/backups/lexdraft/pre-deploy-20261204-103121.dump; rollback lexdraft-api/web:prev-20261204-103121. Verified: site 200, /api/health 200, /api/admin/team 401 without or with a bad token, Google client id in the web build, no api errors.
- feat(admin-v3-team): /admin re-checks superadmin access in the database (60 s cache, 503 if the DB can't answer) instead of trusting the token claim, so a removed admin loses access at once instead of at token expiry. New Configuration → Team page: list superadmins (login id, added, last seen, two-step sign-in), add one (new login in DifAi's firm or promote an existing account), remove one; never yourself or the last superadmin. The Users page edit/suspend/delete use the same guards. Audit: superadmin.grant / superadmin.revoke with the user id.
- feat(admin-v3-shell): admin menu in groups (Insights, Clients & users, Operations, Configuration) from one list that also names the top bar; audit_log append-only (0130: no UPDATE/TRUNCATE, DELETE only past retain_until for the DPDP purge); secrets redacted from every audit payload (guard: the default withAudit payload copies request/response bodies; no current route logged a password); non-uuid ids on /admin and /admin/errors routes → 400; admin red card/outline buttons and red-tinted error rows made black and white.
- feat(coming-soon-open): eFiling, Clause Bank, Matter Intelligence, Title Reports and Mock Arguments open for every account; only firms with a user in COMING_SOON_EMAILS (Ananth's firm) still see SOON / the parked page / no eFiling KPI. Server flag `comingSoon` on the user object; no migration.
- release(android): DifAi 2.5 (versionCode 16) — Court Mode app (bundled files + self-update, SQLite, Open settings). Signed AAB uploaded via play-publish.mjs; internal + PRODUCTION full rollout 2026-12-02 (owner: "directly push it to the production"); in Google review. App users sign in once after updating. Next upload versionCode >= 17.
- fix(court-mode-app-install): the app makes update folders before downloading (the phone downloader does not create them; found in the live self-update test — every update would have failed). Test downloader now behaves like the phone.
- DEPLOYED Court Mode 2026-12-02 12:39 UTC (bb570ed; api + web + land-worker). Migration 0127_idempotency_keys applied on prod with owner OK. Backup pre-0127-20261202-123255.dump; rollback prev-20261202-123255. sw.js briefly 403 (deploy umask) → fixed, web rebuilt. Checks: health 200, sign-in 400, sw.js 200 with offline copy, all 189 app-version files 200, 0 API errors. IndexNow 1275 → 200. Android 2.5 Play release still pending (owner OK).
- fix(court-mode-outbox): from the final device pass — "Waiting to send" list refreshes after sending; a task marked Done offline shows "Done · waiting to send"; the draft edit area has a visible frame.
- feat(court-mode-ai-queue): "Ask AI later" in Court Mode keeps a drafting request on the phone; with signal a bar says "N drafting requests from court" and "Draft now" opens the Draft page with the case and request filled in (DraftBotModal initialPrompt). Today's hearings show a suggested paper (adjournment memo / written submissions / list of witnesses / bail application / counter affidavit) with "Draft now". No AI runs and no credits are used without a tap. Not deployed.
- feat(court-mode-draft-edit): small edits to saved drafts in Court Mode with no signal (Edit in the draft window). Sent later with the version the edit started from (PUT /drafts/:id baseUpdatedAt); if the draft changed meanwhile the server answers 409 draft_changed and never overwrites — the phone shows both (Compare) and the advocate picks Keep mine / Keep theirs. A 2nd offline edit replaces the waiting one. Phone keeps full drafts. Not deployed.
- feat(court-mode-outbox): write in court with no signal — Next date (hearing + note), Note, Reminder, Photo or voice note, Task done — kept on the phone and sent by itself when the signal is back, oldest first, each exactly once (Idempotency-Key + migration 0127 idempotency_keys on case-notes, hearings, tasks, documents, reminders). Refused items stay as "Not sent: reason" with Try again / Delete. Bar shows "N changes waiting" / "Back online · N sent". Sign-out warns before deleting unsent work. Migration 0127 (was numbered 0126 before main took 0126) applied LOCALLY only — needs owner OK for prod. Not deployed.
- feat(court-mode-app-install): a ready update also applies when DifAi comes back after 30+ minutes in the background, unless something typed is on screen.
- feat(court-mode-reference): every format opens online and offline — the phone keeps all library formats (Word + PDF); the server builds and converts each form once and shares it for a day (GET /drafting/engine/library/:id/files), so opening formats is faster online too. Nightly cleanup never removes formats.
- fix(court-mode-prepare): offline, the Court Mode board shows "Ready for court · N cases · saved <time>" instead of "Nothing saved yet" (found in the Android device test).
- fix(court-mode-calculators): web Docker build copies apps/api/src into the build stage (the web app imports the API calculator files and the IPC→BNS map; the image would have failed to build). Final image unchanged (dist only). Local docker build not run (Docker Desktop not running): the imports reach only files inside apps/api/src; verify with the deploy build.
- feat(court-mode-calculators): limitation, s.138, court fee, stamp duty and vakalatnama compute on the device (the web app runs the API's own pure calculator files: one copy of the rules, API untouched). /app/calculators and /app/limitation open offline (saved deadlines say they need internet). The plan's feature list is remembered per user so an offline start shows the same menu (Court Mode item, no false "locked"). Court Mode board links to bare acts and calculators. Not deployed.
- feat(court-mode-reference): bare acts offline at /app/court/acts (BNS, BNSS, BSA, Mediation Act; search by number or words) and old → new numbers (IPC/CrPC/IEA) from each section's own old-number table plus the curated map notes. Text ships with the app. Formats library offline NOT included (see feature doc). Not deployed.
- feat(court-mode-reader): Court Mode screens /app/court (board: today, tomorrow, limitation week, kept; search; "Get ready for court") and /app/court/:id (case, hearings, orders, documents with Open / Save this too / Always keep, drafts, notes, tasks; Keep for court). Shared FileView used by the document viewer and Court Mode. Opening an internet-only page offline shows "This needs internet" (an open page stays as it is); opening the app offline lands in Court Mode; popup offers Open Court Mode. Sidebar: Court Mode (gavel). Not deployed.
- feat(court-mode-prepare): saves the cases needed in court while online (today/tomorrow mine+unassigned, limitation <= 7 days, kept): case, parties, timeline, notes, tasks, drafts, eCourts order list + latest order PDF, documents by priority within 50 MB/case 300 MB/day (Word as viewable PDF, > 10 MB on Wi-Fi only). Auto: on open (2 h), on return online, on sign-in; one run across tabs. Morning/evening brief adds "Open DifAi to save them for court" on hearing days. latestOrder moved to useEcourts. Not deployed.
- feat(court-mode-store): on-phone store for Court Mode, no PIN. Android app: SQLite + SQLCipher (@capacitor-community/sqlite 8.1.1, passphrase random, kept by the plugin); document files AES-GCM encrypted in app-private files, indexed in SQLite (key inside the encrypted DB). Website/iPhone: IndexedDB, every value AES-GCM with a non-extractable key. Nightly cleanup (case-meta rule), wipe on sign-out/401/other user. Not deployed.
- feat(court-mode-connectivity): automatic offline switch (no answer or a read lagging > 5 s), back online only after 2 good checks 10 s apart; queries pause offline, writes fail fast; "You're offline" popup (once per spell + on internet-only actions) with Open settings (new native NetworkSettings plugin, Android 2.5+) and Continue offline; black & white offline bar + "Back online". Not deployed.
- fix(court-mode-app-install): self-update runs only in the new app (https://localhost); Play 2.2-2.4 load the live site and must not download a copy. Test added (11/11).
- feat(court-mode-app-install): Android app carries its own files (no live-site shell) + self-updates from app-version.json with boot-OK rollback; website service worker keeps an offline copy (/app pages network-first 5 s, assets saved-first); links/API from the app use the live origin. Not deployed (launch with all Court Mode features).
- DEPLOYED 2026-12-02 07:50 UTC (api + web + new land-worker, 6aff95a): land-worker + land-saved-copies. Migration 0126 applied (owner OK; 128 total). LAND_WORKER_SECRET added to server .env.docker. Backup /var/backups/lexdraft/pre-deploy-20261202-073326.dump; rollback images lexdraft-api:prev-20261202-073326 / lexdraft-web:prev-20261202-073326. Verified: site 200, sign-in 400, /api/land-records/saved 401, engine healthz, api→worker /health, worker healthy.
- FOUND on deploy: eservices.tn.gov.in was rebuilt. /eservicesnew/* is 404; home is /login/CitizenServices.html, cards call api/menu/open?id=N (id 1 = Patta returned a broken redirect → 404 on the site itself); Patta form now /login/ViewChitta.html with new field ids (district, taluk, village, subdvnno, surveyno_urb, areaflag, fin_sub_btn) + ViewChitta.js. Our TN integration fails every search (portal_down) until it is rebuilt for the new site.
- feat(land-saved-copies): every land record a firm fetches is kept (latest per land, encrypted PDF, no owner names in the row); Saved copies tab opens them when eservices.tn.gov.in is down; "saved copy from <date>" offered before spending an OTP; file a saved copy into a matter / title report. Migration 0126 (additive). Not deployed.
- feat(land-worker): Land Records browser moves to its own container (land-worker) so a hung Chromium can't take the API down and API deploys don't end searches; search cap 4; logs per call with outcome (portal_down / portal_rejected / worker_error). Not deployed — needs LAND_WORKER_SECRET on the server.
- feat(seo-aeo): 57 Mediation Act, 2023 section pages + /mediation-act-sections published (owner "publish all" 2026-12-01). DEPLOYED (web only) 045e8f9: sitemap 1275, sign-in 400; IndexNow 200. Rollback lexdraft-web:prev-20261201-100747. (Test gate stopped the first attempt: test built index slugs from the short name.)
- feat(seo-aeo): Mediation Act, 2023 section pages (57) from the Gazette as drafts; generator handles Acts without a predecessor.
- feat(seo-aeo): all 170 BSA section pages + /bsa-sections published (owner "publish all" 2026-12-01). DEPLOYED (web only) 948daff: sitemap 1217, sign-in 400; IndexNow 200. Rollback lexdraft-web:prev-20261201-093547.
- feat(seo-aeo): BSA section pages (170) built from the Gazette as drafts; BNSS gains 3 confirmed CrPC numbers.
- fix(seo-aeo): related list shows a statute index only on its own Act's pages (BNSS index made the list 11 > 10). dd22ac1 had been deployed with this test failing: my deploy chain filtered test output instead of checking the exit code — now gated on the exit code.
- feat(seo-aeo): all 531 BNSS section pages + /bnss-sections published (owner "publish all" 2026-12-01). DEPLOYED (web only) dd22ac1 + fix a967684: 531 pages 200, sitemap 1046, sign-in 400; IndexNow 200 (1046 URLs). Rollback lexdraft-web:prev-20261201-092318.
- feat(seo-aeo): BNSS section pages (531) built from the Gazette as drafts; sections.mjs handles any Act; library pages per Act.
- feat(seo-aeo): all 358 BNS section pages published (owner "publish all" 2026-12-01). DEPLOYED (web only) 5fe3b0e: sitemap 514, sign-in 400; IndexNow 200. Rollback lexdraft-web:prev-20261201-091123.
- feat(seo-aeo): remaining 208 BNS sections checked and added as drafts; fix(seo-aeo): BNS data — confirmed-only old IPC numbers, clean headings, hyphenation, s.358 tail (live pages 62, 80, 81, 190 etc. correct on next deploy).
- feat(seo-aeo): BNS batch 3 (50 offence sections, ss.50-166) published 2026-12-01 (owner "publish all"). DEPLOYED (web only) 3451920: 150 section pages live, sitemap 306, sign-in 400; IndexNow 200. Rollback lexdraft-web:prev-20261201-085754.
- feat(seo-aeo): BNS batch 2 (50 sections) checked and published 2026-12-01 (owner "publish all", chose not to wait a week). DEPLOYED (web only) 8d8aac0 08:51 UTC: 100 section pages live, sitemap 256, sign-in 400; IndexNow 200. Rollback lexdraft-web:prev-20261201-085124.
- feat(seo-aeo): S1 pilot published (owner "publish all" 2026-12-01): 50 BNS section pages + /bns-sections index, linked from index.html. DEPLOYED (web only) d5e4216 07:30 UTC: pages 200, unreleased 404, sitemap 206, sign-in 400; IndexNow 200. Rollback lexdraft-web:prev-20261201-073018. llms/landing tests: sections reached via their index; related list 5 same-kind + 5 hubs.
- fix(drafting-quality): offence table (offence-kb.json) bail/cognizable values corrected to the Gazette for BNS 75, 117(2), 137, 308, 336, 340(2), 351(2); regression test against bns.json. DEPLOYED (API only) 2026-12-01 08:15 UTC at 42356c9, owner "deploy the API": no migrations pending (0125 = repo), DB backup pre-deploy-20261201-080614.dump, rollback lexdraft-api:prev-20261201-080614; /api/ready db ok, key loaded, sign-in 400, engine library 401, corrected values read back from /app/dist/data/offence-kb.json. First build attempt failed (the new test used import.meta under CommonJS tsc) and left the old API running; fixed in 42356c9.
- feat(seo-aeo): S1 statute section pages: Gazette extractor + bns.json (358 sections) + generator; pilot of 50 BNS section pages and /bns-sections index as drafts (not published).
- feat(seo-aeo): guides batch 6 (10) published (owner "publish all" 2026-12-01).: DEPLOYED 080d948, 10 pages 200, sitemap 155, sign-in 400; IndexNow 200. Rollback lexdraft-web:prev-20261201-065518.
- feat(seo-aeo): guides batch 5 (10) published (owner "publish all" 2026-12-01).: DEPLOYED 3e20d2e, 10 pages 200, sitemap 145, sign-in 400; IndexNow 200. Rollback lexdraft-web:prev-20261201-063800.
- fix(drafting-quality): 13B second motion: six-month cooling period counted from presentation of the first-motion petition (s.13B(2)), not the order date. DEPLOYED 2026-12-01 06:17 UTC with 1ed6327 (ENGINE + WEB, owner "publish all and deploy the engine"): healthz ok, fix verified in container. Rollback lexdraft-engine:prev-20261201-061720.
- feat(seo-aeo): format batch 6 (10 pages) published (owner "publish all" 2026-12-01). DEPLOYED 1ed6327: 10 pages 200, sitemap 135, sign-in 400; IndexNow 200. Rollback lexdraft-web:prev-20261201-061720.
- feat(seo-aeo): P2-D High Court case-status pages for Madras, Karnataka, Kerala, Andhra Pradesh published (owner "publish all" 2026-12-01). DEPLOYED (web only) 50cf2f3: 4 pages 200, sitemap 125, sign-in 400; IndexNow 200. Rollback lexdraft-web:prev-20261201-055852.
- feat(seo-aeo): guides batch 4 (10) published (owner "publish all" 2026-12-01) and linked from index.html. DEPLOYED (web only) 7adebc8 05:47 UTC: 10 pages 200, sitemap 121, sign-in 400; IndexNow 200. Rollback lexdraft-web:prev-20261201-054726.
- fix(drafting-quality): MACT cites s.150 (not s.149) for insurer liability on accidents from 1 Apr 2022 and flags the Supreme Court stay of s.166(3); court affidavits now carry the jurat; public MACT page states the s.166(3) position. DEPLOYED 2026-12-01 05:13 UTC (60472dd, ENGINE + WEB, owner "deploy the engine and the web"): engine compileall OK, recreated same token/network/volume/restart, /healthz ok, fixes verified in container; web 200/404 ok, MACT page live, sign-in 400, API untouched; IndexNow sent. Rollback lexdraft-engine:prev-20261201-051305 and lexdraft-web:prev-20261201-051305.
- fix(drafting-quality): lease deed clause 12 (TN tenancy Act 2017) only for Tamil Nadu premises; other leases get a State-neutral tenancy-law clause. DEPLOYED 2026-12-01 04:57 UTC (7ac4f85, ENGINE only, owner "deploy the engine"): compileall OK, recreated same token/network/volume/restart, /healthz ok, detector + template verified in container; site 200, sign-in 400. Rollback lexdraft-engine:prev-20261201-045734.
- feat(seo-aeo): guides batch 3 (10 legal-question guides) published + linked from index.html; maintenance-petition-format no longer says "Minor child" (BNSS 144(1)(b) dropped "minor"). DEPLOYED (web only) 2026-11-30 at 42adb59: 10 pages 200, sitemap 111 URLs, sign-in 400, API untouched; IndexNow sent. Rollback lexdraft-web:prev-20261130-133201.
- fix(drafting-quality): stamp-duty notes in sale, gift, lease, mortgage, relinquishment, agreement for sale, partnership and both POA templates no longer tie the deed to Tamil Nadu; property deeds follow the State where the property is situated. DEPLOYED 2026-11-30 13:08 UTC (8ca48cb, ENGINE only, owner "deploy the engine"): compileall OK, container recreated (same token/network/volume/restart), /healthz ok (84 doc types), no TN stamp notes left inside the container; site 200, sign-in 400. Rollback lexdraft-engine:prev-20261130-130802.
- DEPLOYED 2026-11-30 11:48 UTC (e1ef6ba, ENGINE only, owner "deploy the engine"): image rebuilt, compileall OK on py3.11, container recreated with same token/network/volume/restart policy; /healthz ok (84 doc types); 3 fixes verified inside the container. Rollback lexdraft-engine:prev-20261130-114839.

- fix(drafting-quality) 2026-11-30 (owner "fix the engine"): indigent petition cites O.XXXIII R.5(c) (was 5(e)) for fraudulent disposal; summary suit para 11: summons for judgment served after the defendant appears (O.XXXVII R.3(4)), not "upon institution"; dissolution deed stamp note no longer hard-codes Tamil Nadu. Templates patched in place (docx are the source; build_templates.py summary text kept in step).

- DEPLOYED 2026-11-30 11:20 UTC (284b3c1, web only, no migration; server on main): format batch 5 + guides batch 2 LIVE; sitemap 101 URLs. Verified pages 200, unknown 404, Google client ID in bundle, /api/auth/sign-in POST 400; IndexNow 101 -> 200. Rollback lexdraft-web:prev-20261130-112025.

- SEO/AEO PUBLISHED (2026-11-30, owner "yes publish all"): format batch 5 (10) + guides batch 2 (10). 55 of 84 formats public; 25 guides. Engine fixes (indigent R.5(c), summary suit R.3(4), dissolution TN stamp) NOT done — not clearly approved.

- SEO/AEO P2-G batch 2 (2026-11-30): 10 guides as drafts (CrPC→BNSS, IPC→BNS, Evidence Act→BSA tables; bail vs anticipatory bail; zero FIR; cognizable vs non-cognizable; summons vs warrant; decree/judgment/order; certified copy; how to calculate limitation). Preview + points in LEXDRAFT/sales/guides-2-preview/.

- DEPLOYED 2026-11-30 10:54 UTC (b87a019, web only, no migration; server on main): P2-J layout + 2 libraries LIVE; sitemap 81 URLs; batch 5 still drafts (404). Verified pages 200, rail present, Google client ID in bundle, /api/auth/sign-in POST 400; IndexNow 81 -> 200. Rollback lexdraft-web:prev-20261130-105417.

- SEO/AEO P2-J layout (2026-11-30, owner: "fit fully with desktop page and mobile friendly"): public pages use a 1180px layout with a sticky "On this page" + CTA rail on desktop; tables scroll inside their own box on phones; related links cut to 6 same-kind pages + libraries; footer lists product pages + libraries (not every format); new /legal-formats and /legal-guides libraries in the top menu and llms.txt.

- SEO/AEO P2-H batch 5 (2026-11-30): 10 format pages as drafts (habeas corpus, SLP, probate, restitution of conjugal rights, judicial separation, dissolution of partnership, summary suit, indigent petition, surrender petition, substituted service). Preview + points in LEXDRAFT/sales/format-pages-5-preview/.

- DEPLOYED 2026-11-30 10:34 UTC (4d83560, web only, no migration; server on main): format batch 4 LIVE; sitemap 79 URLs. Verified pages 200, unknown 404, Google client ID in bundle, /api/auth/sign-in POST 400; IndexNow sent. Rollback lexdraft-web:prev-20261130-103421.

- SEO/AEO P2-H batch 4 PUBLISHED (2026-11-30, owner "publish all"): 10 format pages public; 45 of 84 formats now public.

- SEO/AEO P2-H batch 4 (2026-11-30): 10 format pages as drafts (counter affidavit, civil appeal, criminal appeal, revision, cheque bounce notice reply, specific performance suit, permanent injunction suit, execution petition, amendment petition, mortgage deed). Preview + points in LEXDRAFT/sales/format-pages-4-preview/.

- DEPLOYED 2026-11-30 10:20 UTC (a91a462, web only, no migration; server on main): format batch 3 LIVE; sitemap 69 URLs. Verified pages 200, unknown 404, Google client ID in bundle, /api/auth/sign-in POST 400; IndexNow sent. Rollback lexdraft-web:prev-20261130-102029.

- SEO/AEO P2-H batch 3 PUBLISHED (2026-11-30, owner "publish all"): 10 format pages public; 35 of 84 formats now public.

- SEO/AEO P2-H batch 3 (2026-11-30): 10 format pages as drafts (lease deed, eviction notice, DV complaint, MACT claim, contempt, transfer, adjournment, temporary injunction, condone delay, default bail). Preview + points in LEXDRAFT/sales/format-pages-3-preview/.

- DEPLOYED 2026-11-30 10:06 UTC (c311b32, web only, no migration; server on main): format batch 2 LIVE; sitemap 59 URLs. Verified pages 200, unknown 404, Google client ID in bundle, /api/auth/sign-in POST 400; IndexNow sent. Rollback lexdraft-web:prev-20261130-100636.

- SEO/AEO P2-H batch 2 PUBLISHED (2026-11-30, owner "publish all"): 10 format pages public; review points accepted as written.

- SEO/AEO P2-H batch 2 (2026-11-30): 10 format pages as drafts (will, gift deed, partnership deed, relinquishment deed, agreement for sale, caveat, quash petition, maintenance petition, cheque bounce complaint, succession certificate). Preview + points in LEXDRAFT/sales/format-pages-2-preview/.

- DEPLOYED 2026-11-30 09:53 UTC (8a6778f, web only, no migration; server on main): 10 limitation guides LIVE; sitemap 49 URLs. Verified pages 200, unknown 404, Google client ID in bundle, /api/auth/sign-in POST 400; IndexNow sent. Rollback lexdraft-web:prev-20261130-095352.

- SEO/AEO P2-G batch 1 PUBLISHED (2026-11-30, owner "publish all"): 10 limitation guides public; review points accepted as written.

- SEO/AEO P2-G batch 1 (2026-11-30): 10 limitation guides as drafts (cheque bounce complaint, civil appeal, criminal appeal, revision, execution, specific performance, possession, consumer complaint, written statement time limit, condonation of delay). Preview + points in LEXDRAFT/sales/limitation-guides-preview/. P2-D High Court pages ON HOLD (no HC case verified on prod).

- DEPLOYED 2026-11-30 09:40 UTC (c7b2966, web only, no migration; server on main): 4 comparison pages LIVE; sitemap 39 URLs; llms.txt Comparisons section. Verified: pages 200, unknown 404, Google client ID in bundle, /api/auth/sign-in POST 400. IndexNow 39 URLs -> HTTP 200. Rollback lexdraft-web:prev-20261130-094054.

- SEO/AEO P2-C PUBLISHED (2026-11-30, owner "publish all"): /compare, /difai-vs-lawgger, /difai-vs-provakil, /chatgpt-for-legal-drafting public; review points accepted as written. Recheck competitor facts monthly.

- SEO/AEO P2-C (2026-11-30): 4 comparison pages as drafts for owner review: /compare, /difai-vs-lawgger, /difai-vs-provakil, /chatgpt-for-legal-drafting. New page kind `compare` ("facts checked on <date> from their own public pages" note, llms.txt Comparisons section). Facts only from each product's own pages (researched 2026-11-30). Preview + points in LEXDRAFT/sales/compare-pages-preview/.

- DEPLOYED 2026-11-30 09:21 UTC (ef0573d, web only, no migration; server on main): IndexNow + 15 format pages LIVE; sitemap 35 URLs. Verified: format pages 200, unknown path 404, key file served, Google client ID in bundle, /api/auth/sign-in POST 400. IndexNow: 35 URLs -> HTTP 202. Rollback lexdraft-web:prev-20261130-092139.

- SEO/AEO P2-H batch 1 PUBLISHED (2026-11-30, owner "publish all"): the 15 format pages are public (sitemap, llms.txt Formats section, homepage links). Review points accepted as written.

- SEO/AEO P2-H batch 1 (2026-11-30): 15 format pages as drafts (not built until the owner approves): legal notice, reply to legal notice, cheque bounce notice, bail application, anticipatory bail, plaint, written statement, writ petition, vakalatnama, affidavit, divorce petition, rent agreement, sale deed, power of attorney, consumer complaint. Preview + review points in LEXDRAFT/sales/format-pages-preview/.

- SEO/AEO P2-E (2026-11-30): IndexNow ping `node apps/web/seo/indexnow.mjs` after each web deploy (sends every sitemap URL; never fails a deploy). New page kind `format` (Article schema, sources, Last checked) + `pre.format` style; llms.txt skips empty sections.

- DEPLOYED 2026-11-30 07:39 UTC (c3d5891, web only, no migration; server on main): SEO/AEO Phase 2 steps 1-2 LIVE — new homepage title, Why-DifAi box on every public page, /why-difai + 4 buyer pages; sitemap 20 URLs. Verified: all new pages 200, unknown path 404, app route 200, Google client ID in bundle, API sign-in POST 400. Rollback lexdraft-web:prev-20261130-073849.

- SEO/AEO Phase 2 step 2 (2026-11-30): 4 buyer pages for how advocates search — /ai-for-advocates-india, /legal-drafting-software-india, /case-management-software-for-advocates, /law-firm-software-india; llms.txt "For advocates and firms" section; landing links. Directory-listing copy for the owner in LEXDRAFT/sales/directory-listings.md. Not deployed.

- SEO/AEO Phase 2 step 1 (2026-11-30, owner): homepage title "DifAi: AI Drafting + eCourts Case Tracking for Advocates"; "What is DifAi / Why advocates choose DifAi" box under the answer on every public page; new /why-difai page; llms.txt opens with "one platform ... drafting and eCourts case tracking"; CTA no longer promises a free account. features/seo-aeo.md (Phase 2). Not deployed.

- Team documents (2026-11-26, owner): who made each document is shown; copies sit under their original; "X is working on this now" on documents and case notes; Send to teammate (task + notification) with Done ticks and replies, tasks closed and the marker told when all are done. Migration 0125. features/team-docs.md. **LIVE 2026-11-26** (7d83211; 0125 applied on prod, backup pre-0125-20261126-063145.dump, rollback tags prev-20261126-063145).

- DEPLOYED 2026-11-25 08:27 UTC (96b10e9, web only; main): images upload again (HEIC on computers, big photos scaled). Rollback lexdraft-web:prev-20261125-082605.

- Fix: images upload again in Documents — computers accept iPhone HEIC photos (converted to JPEG where the browser can), photos over 12 MB are scaled down instead of refused.

- DEPLOYED 2026-11-25 07:43 UTC (a737016, main; api + web; no migration): finger marks by default + every save a new copy. Before it: 07:27 c915b98 (Word preview 3ee5c58 + iOS notification fix 3d1dd82) from deploy/review-copy, then at 07:31-07:32 another session deployed main 3d1dd82, which put the Brief Pack prices (a996d6a, fd61571, 0704b84) and 5327196 live; owner asked to confirm the prices. Server is on main now. Backup pre-deploy-20261125-074027.dump; rollback lexdraft-api/web:prev-20261125-074027.

- Review copy: a finger draws by default on touch screens (two fingers scroll; the Apple Pencil switches it off); every "Save a copy to Documents" makes a new, separately named copy, never overwriting an earlier one.

- Word files open on screen in the document viewer (converted to PDF pages); notification box on iPhone/iPad: permission asked straight from the tap and no endless waits; sheet fits Safari's toolbar. features/document-preview.md. Not deployed.

- iOS: no blank space above the header or below the footer when scrolling past the top/bottom (bounce off on iOS; Safari's bar colour follows the page in light and dark). Not deployed.

- Edge swipe for the menu (2026-11-25, owner): swipe in from the left edge (or tap the new edge tab on phones, or swipe from the iPad icon rail) to open the menu; swipe back to close. features/ios-sidebar-swipe.md. Not deployed.

- Mark up case files and paper (2026-11-25, owner "both"): "Mark it up now?" after uploading a PDF/Word/photo, Mark up in the document viewer, photos of paper become upright pages, several files marked together, New handwritten page (blank A4) and Add page; iPhone photos upload as JPEG. No migration. features/case-markup.md. Not deployed.

- DEPLOYED 2026-11-25 06:44 UTC (api + web; 0124 applied with owner OK): review-copy auto-save c93fd47, iPhone/iPad web app 89ba192 (incl. the Pencil "dot instead of line" fix), hearings calendar feed aef9c3e. From server branch deploy/review-copy (c55770c), still WITHOUT the unapproved Brief Pack prices (a996d6a, fd61571, 0704b84) and 5327196. Backup pre-0124-20261125-064101.dump; rollback lexdraft-api/web:prev-20261125-064101. Smoke: ready db ok, site 200, sign-in 400, /api/calendar-feed 401, bad feed link 404, /api/reviews 401, engine ok, Google id + calendar section + Pencil fix in build, Home Screen meta served.

- Hearings in Apple Calendar (2026-11-25, owner): Settings → "Hearings in your calendar": a private, self-updating calendar link for Apple Calendar (iPhone/iPad/Mac), Google Calendar and Outlook; Reset / Turn off; Calendar page shortcut. Migration 0124 users.calendar_feed_version. features/hearings-calendar-feed.md.

- iPhone/iPad friendly web app (2026-11-25, owner): Home Screen app tags, no phone-number links, iPads recognised (notifications prompt), full-height screens fit Safari's address bar (dvh), Review copy full-screen on iPad/iPhone with a slide-up notes panel, Pencil strokes kept whole when the browser gives no in-between points. Review copy now saves the draft automatically first (c93fd47). features/ios-web-app.md.

- DEPLOYED 2026-11-25 05:55-06:00 UTC (api + web; 0123 applied with owner OK): review copy b805d31 + cold-start retry 3e07578, from server branch **deploy/review-copy** (cfe228d = live 70527fb + those two) so the not-yet-approved Brief Pack prices (a996d6a, fd61571, 0704b84) and 5327196 missing-details fix stay off prod. Backup pre-0123-20261125-054956.dump; rollback lexdraft-api/web:prev-20261125-054956. Smoke: ready db ok, site 200, sign-in 400, /api/reviews 401 signed out, /app/review 200, "Review copy" + Google id in build, HTML->PDF (Tamil) in the api container ok on first call after restart.

- Review copy (2026-11-25, owner): mark a frozen copy of a draft or case PDF/Word file with a pen (Apple Pencil: draws; finger: scrolls; palm ignored), highlighter, eraser, undo/redo and margin notes; saves itself; "Save to Documents" = one PDF per review with the marks drawn in and a notes page (Tamil/Hindi via LibreOffice Noto); teammates view only; notes "Send to Redraft". Migration 0123 document_reviews. features/review-copy.md.

- DEPLOYED 2026-11-23 07:42 UTC (70527fb, api + web; no migration, engine untouched): save as case note. Backup pre-deploy-20261123-073923.dump; rollback lexdraft-api/web:prev-20261123-073923. Smoke: ready db ok, site 200, sign-in 400, case-notes 401 signed out, Google client id + "Save as case note" in build, msword in api.

- Save as case note (2026-11-23, owner): Draft page "Save as case note" saves the document's text as a separate note in each chosen case, Shared or Only me (existing POST /case-notes, no migration); Case Notes upload accepts .doc (LibreOffice -> mammoth in text-extraction). features/save-as-case-note.md.

- DEPLOYED 2026-11-23 07:02 UTC (e22a280, api + web + engine; 0122 applied with owner OK): open and edit your own document. Backup pre-0122-20261123-065249.dump; rollback lexdraft-api/web/engine:prev-20261123-065249. Smoke: ready db ok, site 200, sign-in 400, document/open + edited-file 401 signed out, live read-docx ok, Google client id + "Open a document" in build.

- Open and edit your own document (2026-11-23, owner; Option A): Draft page "Open a document" (.docx, .doc, PDF as text) for a case or no case; Case/Documents "Edit in DifAi"; the original is kept untouched as "<name> (original)" and the edited Word copy is filed in Documents (one row, replaced each save, firm-visible, shareable); "Copy to another case" makes an independent copy. Engine: /v1/read-docx, apply-edits handles added/deleted paragraphs, start/end alignment fix. Migration 0122 (drafts.source_document_id, edited_document_id). features/import-edit-document.md.

- DEPLOYED 2026-11-20 10:25 UTC (7448960, api + web; 0121 applied): daily brief. Backup pre-0121-20261120-102152.dump; rollback lexdraft-api/web:prev-20261120-102152. Smoke: ready db ok, site 200, sign-in 400, /notifications/brief 401 signed out, brief.morning 07:00 IST scheduled, Google client id in build.

- DEPLOYED 2026-11-20 09:30 UTC (e065f51, api + web; 0120 applied): reminders + Android push plumbing + c7412fd activation funnel. Backup pre-0120-20261120-092345.dump; rollback lexdraft-api/web:prev-20261120-092345. FCM not configured yet.

- Daily brief (2026-11-20, owner): 07:00 IST morning brief (today, tomorrow, tasks, reminders; quiet day names the next hearing) and an evening brief of tomorrow's hearings after the 19:00 eCourts run (eCourts + manual + diary), re-sent only if an eCourts retry changes it. Replaces the per-case evening notices. Settings switch; 0121 users.daily_brief. features/daily-brief.md.

- DEPLOYED 2026-11-19 08:22 UTC (b67ad17, api + web; no migration; engine untouched): limitation ladder fix. Live check: notice served 1995-09-29 -> 1995-10-14 / 10-15 / 11-15 (Saketh India). Backup pre-deploy-20261119-081919.dump; rollback lexdraft-api/web:prev-20261119-081919. Smoke: ready db ok, site 200, sign-in 400, calculate 401 signed out, notice-received field + Google client id in build.

- Limitation ladder fix (2026-11-19, owner): s.138 ladder now one calendar month from the cause of action (Saketh India), optional notice-received date, premature-filing warning, proviso to s.142(1)(b) instead of s.473 CrPC, national holidays flagged. features/limitation-ladder-fix.md.

- DEPLOYED 2026-11-19 07:53 UTC (8ea6e0f, api + web; engine untouched; no migration): claude-only 2704aa5 + cocounsel-guest-scope 8ea6e0f. Live env: llmProvider anthropic, REVIEW_PROVIDER default, failover off, no xAI key, claude-sonnet-5-5. 0 existing co-counsel guest accounts on prod, so nobody keeps the old free plan. Backup pre-deploy-20261119-074836.dump; rollback lexdraft-api/web:prev-20261119-074836. Smoke: ready db ok, site 200, sign-in 400, guest-cases 401 signed out, Google client id in build.

- Co-counsel guest scope (2026-11-19, owner): a new advocate accepting a handover gets an unpaid account that opens only the shared matter; the rest needs a paid plan (was: free plan till 1 Jun 2027). features/cocounsel-guest-scope.md.

- Claude only (2026-11-19, owner): env.claudeOnly drops xAI/OpenAI keys and provider settings at boot; Contract Review moves to Claude; no vendor failover. features/claude-only.md.

- DEPLOYED 2026-11-18 (a9e344f, api + web): ₹1 test code at onboarding. Allow-list unchanged (support@sirahdigital.in only). Backup pre-deploy-20261118-085223.dump; rollback prev-20261118-085223.

- ₹1 test code at onboarding (2026-11-18, owner): "Have a code?" on the onboarding plan step and Finish payment; only allow-listed emails (BILLING_TEST_EMAILS) get ₹1.

- DEPLOYED 2026-11-18 engine only (from 2b772f2): court-heading fix 2f000c8 now live. Image built, compileall on py3.11.18 ok, container recreated with same network/volume/token/restart; healthz ok. Rollback image lexdraft-engine:prev-20261118-082417.

- DEPLOYED 2026-11-18 (2b772f2, api + web; engine NOT rebuilt, so 2f000c8 court-heading fix is not live): pay-before-app + onboarding-fields. Backup pre-deploy-20261118-081930.dump; rollback lexdraft-api/web:prev-20261118-081930. Smoke: ready db ok, /onboarding 200, sign-in 400, onboarding/complete 401 signed out, Finish-payment screen in build, no logo upload.

- Pay before app (2026-11-18, owner): closing Razorpay no longer opens the dashboard. Unpaid owners stay on onboarding ("Finish your payment"); after paying, "Confirming your payment…" until the webhook opens the app. Replaces the 30-minute unpaid window. features/pay-before-app.md.

- Onboarding fields (2026-11-18, owner): logo upload removed from "Your practice" (logo stays in the Letterhead editor); with Aadhaar/PAN the enrolment number is optional (still shown; drafts/eFiling use it when given). Server already optional.

- DEPLOYED 2026-11-18 (1f38b96, api + web; engine untouched; no migration): team-join (Teams-style) + auth card flicker fix 03c0eb0. Backup pre-deploy-20261118-075042.dump; rollback lexdraft-api/web:prev-20261118-075042. Smoke: ready db ok, /auth 200, invite email/start 400 on {}, join 401 signed out, unknown invite 404, Google client id + new invite page + 44px Google slot in the build.

- Team join, Teams-style (2026-11-18, owner): one "Add member" = invite (link + WhatsApp). Invitees join with Google or email + password (WhatsApp code). Existing DifAi users sign in and confirm "Join" (account moves; old workspace stays, export offered). Direct "Add member" account creation removed (made accounts nobody could sign in to). No migration. features/team-join.md.

- Auth card flicker fixed (2026-11-18, owner screenshot): Google's button iframe grows to ~80px while loading / swapping to "Continue as <name>", so the centred card grew and jumped. The Google slot is now a fixed 44px (GoogleWhatsAppVerify WebGoogleButton + .auth-google).

- DEPLOYED 2026-11-18 (23c7102, api + web; engine untouched): Google sign-up prefill, WhatsApp forgot password, strong passwords on invite/co-counsel. Migration 0117 applied on prod (ledger). Backup pre-deploy-20261118-070236.dump; rollback lexdraft-api/web:prev-20261118-070236. Smoke: ready db ok, /auth 200, sign-in + password/forgot + password/reset 400 on {}, Google client id in build.

- Forgot password via WhatsApp (2026-11-18, owner): "Forgot password?" -> work email -> 6-digit code on the account's verified WhatsApp -> new strong password. Same reply for unknown emails; superadmins/suspended never get a code. API /auth/password/forgot + /reset; migration 0117 (additive). features/forgot-password-whatsapp.md.

- Google sign-up prefill (2026-11-18, owner): after Sign up with Google the Create-account form shows name + email from Google (email locked); only WhatsApp number + password are typed. The separate Google card is gone. features/google-signup-prefill.md.

- Google sign-up = WhatsApp + password on every path (2026-11-18, owner): self sign-up already required both. Team-invite accept and co-counsel link accept (Google + WhatsApp OTP) used to create accounts with an unusable random password; both now require a strong password (API schema + new NewPasswordField on InviteAcceptView / CoCounselAcceptView). Dead unusablePasswordHash removed.

- Password checklist removed (2026-11-18, owner: "remove this wordings"): no "8+ characters / Uppercase / …" row under the password. The strong rule is unchanged; a weak password shows the rule once as a field error (after leaving the field or pressing START), like the other fields.

- DEPLOYED 2026-11-18 (c8ccf67, web only): NUSI-size sign-in / create-account card. Rollback lexdraft-web:prev-20261118-060332. Smoke: site 200, sign-in 400, Google client id + new CSS in the live build.

- Auth card = NUSI size (2026-11-18, owner "maintain this size" with the NUSI sign-in screenshot): fixed desktop sizes copied from NUSI at the owner's 125% scaling — card 980px wide, form column 450px, 96px mark, 32px title, 70px field rows, 140×46 button, 77px Google strip. Create account tightens (72px mark, shorter rows) only on windows under 800px tall so it still fits. Replaces the vh-scaled sizes of 9a574b1.

- Auth card fits the page (2026-11-18, owner: "make it correct fit to the page"; laptop at Windows 125% scaling = 1536×728 CSS window): every card size now follows the window height (vh), capped at the NUSI size, so it fills and fits the page at any height/scaling. Supersedes the "scrolly" variant 789d195.

- Spacious + scroll (2026-11-18, owner NUSI picture: "i need the same spacy and scrolly"): NUSI-sized card on every desktop window (1225px card, 120px mark, 38px title, ~85px field rows, 58px START); short windows scroll. Height-based compact layouts removed on desktop; phones keep the compact form.

- Spacious card fix (2026-11-18, owner: "no changes happened" on a 1080p screen = ~910px browser window): spacious layout now from 860px window height (was 940), card trimmed to 763px (Create account) / 680px (sign-in); the "By continuing you agree…" line under the card is hidden on Create account in this layout (the card has its own Terms tick box).

- Spacious auth card (2026-11-18, owner NUSI picture "like this i need as spacious"): on windows ≥ 940px tall the sign-in / create-account card is wider (1220px), form column 620px, 112px round mark, 36px title, taller 17px fields, bigger START, roomier Google strip. Windows < 940px tall get the compact card (breakpoint raised from 860, so 864–939px windows no longer scroll). CSS only.

- DEPLOYED 2026-11-18 (1c61f0d, api + web): strong passwords + Create account subtitle removed. Backup pre-deploy-20261118-044045.dump; no migration. Smoke: weak password on /auth/signup/email/complete → 400 with the rule text; ready/db ok; site 200; sign-in 400; Google client id + rule text in the live build; no API errors.

- Strong passwords + cleaner Create account (2026-11-18, owner): the "Plans from ₹699 … We send a code" line under CREATE YOUR ACCOUNT removed; every password a person sets (email + Google sign-up, admin/firm add-user) needs 8+ chars with uppercase, lowercase, number and symbol (API `lib/password.ts`, web mirror, live checklist under the field). Auto-generated passwords are now random strong ones instead of the guessable Name@123; admin reset too. Existing passwords still sign in.

- Playwright full-UI suite committed (2026-11-18, from the 2026-11-12 work): web suite (public pages, sidebar, tabs, topbar, palette, CRUD, tools, mobile layout; E2E-* cleanup) + phone suite driving the installed Play Store app over adb. `pnpm --filter web test:e2e`. Fix: Android Back now closes the search palette instead of the page behind it (CmdK listens for difai:back). Not deployed.

- DEPLOYED 2026-11-17 (865221c, web only): Create account fits one screen. Google client id and new CSS in the live build; no API change.

- Create account fits one screen (2026-11-17, owner: "page is scrolly … becoming big"): smaller round mark, tighter field spacing, the WhatsApp-code hint folded into the line under the title, slimmer Google strip. All fields and the Terms tick box unchanged.

- DEPLOYED 2026-11-17 (9ddd632, api + web): email sign-up form restored. Backup pre-signup-form-20261117-125255.dump; no migration. Smoke: /auth/signup/email/start empty → validation error (name/email/phone required); /complete without acceptTerms → Terms message; password sign-in bad creds 401; Google client id + new form text in the live build; no error logs.

- Email sign-up form restored (2026-11-17, owner: "use the old logic itself", NUSI-style picture): Create account = round mark, CREATE YOUR ACCOUNT, Your name / Work email / WhatsApp (+91) / Password, Terms tick box, START (right) → 6-digit WhatsApp code → account (unpaid; plan + payment on onboarding); "Or sign up with Google" strip at the bottom. Create account no longer opens Google by itself. The F3 protection stays: Google never joins a password account by email. Server plan feature text synced with the web card.

- DEPLOYED 2026-11-17 (839c4d5, web only): brand-panel bars removed; Continue with Google back on the sign-in card. Google client id present in the live build; no API change.

- Sign-in (2026-11-17, owner): grey line bars beside the logo on the brand panel removed; Google sign-in back on the card — "or" + full-width dark Continue with Google pill under the SIGN IN row, above "New to DifAi? Create your account".

- DEPLOYED 2026-11-17 (b048194, web only): Create account screen matches the sign-in card. Google client id and new CSS present in the live build; no API change.

- Create account screen restyled to the NUSI-style sign-in card (2026-11-17, owner: "when I click account creation it is going here, fix it"): round DifAi mark, centred CREATE YOUR ACCOUNT (one line), price line, full-width Continue with Google, steps as numbered circles, centred "Already have an account? Sign in". Same head on the WhatsApp/password step. The small wordmark header shows only on later sign-up steps (no double logo on phones).

- DEPLOYED 2026-11-17 (7f1dd6e, web only): NUSI-style sign-in card. Google client id (still used by Create account) and the new copy present in the live build; no API change.

- NUSI-style sign-in card (2026-11-17, owner: "like this i need", exactly NUSI, no Google): round black DifAi mark, SIGN IN, "Welcome back to DifAi.", email + password with icons, Forgot password left / black SIGN IN pill right, "New to DifAi? Create your account". Google is only on Create account (sign-up). "Talk to us" off the card (pricing still has "Speak with us"). Brand panel stays on the left.

- DEPLOYED 2026-11-17 (219eb05, web only): sign in with Continue with Google first. Google client id and the email-link text present in the live build; no API change.

- Sign in: Continue with Google first (2026-11-17, owner): the sign-in card shows a full-width dark "Continue with Google" pill (Google's button, logo + text centred) under "Sign in / Welcome back."; email + password is behind "Sign in with email instead" (kept for the password accounts and the Play review account; opens by itself when Google says the email has a DifAi password). Create account / Talk to us rows unchanged.

- DEPLOYED 2026-11-17 (546d3ca, web only): sign-in alignment polish. Google client id and new CSS present in the live build; no API change.

- Sign-in alignment polish (2026-11-17, owner: "alignment is not looking … Create account and Talk to us"): form column 400 px so the Google button is exactly as wide as Sign in; Google button white outline (secondary) under a solid black Sign in (no shadow, 44 px); Forgot password right-aligned under the password; "New to DifAi? — Create your account →" and "Nine or more advocates? — Talk to us →" as two rows under a divider. GoogleButton gets an optional theme (default unchanged).

- DEPLOYED 2026-11-17 (e476b0a, web only): sign-in right side matches the brand panel + plan pre-pick only from a fresh pricing click (f29af76). Google client id, plan-pick code and new CSS present in the live build; no API change.

- Sign-in right side redesigned to match the brand panel (2026-11-17, owner): left-aligned, "Sign in" in the panel's bold sentence-case style, full-width solid dark Sign in button, Forgot password under it, "or" divider and Google inside the form (no grey bottom strip), links left-aligned; the duplicate DifAi logo is hidden on desktop (kept on phones). Create-account screens use the same style.

- Plan pre-pick fixed (2026-11-17, owner: "plan choosing is not updated"): onboarding pre-selects a plan only from a "Start with …" click on pricing in the last 2 hours (difai-plan-pick), cleared when setup finishes. Old remembered answers (old sign-in tabs, landing size question) no longer pick a new account's plan; otherwise "Choose your plan" with all three.

- DEPLOYED 2026-11-17 (4bbfd78, web only): sign-in brand panel. Google client id and the new headline present in the live build; no API change.

- Sign-in brand panel (2026-11-17, owner): the card's left panel shows the Play Store feature graphic built in HTML (DifAi wordmark with line bars, "Drafting that defies the clock.", "AI drafting, case diary and eCourts for Indian advocates") instead of the illustration; sign-in form stays on the right. AuthArt component kept in the repo, no longer used.

- DEPLOYED 2026-11-17 (4ada924, web only): sign-in back to the card layout. Full-page CSS absent from the live build; Google client id present.

- Sign-in back to the card layout (2026-11-17, owner: "no need of full screen"): full-page CSS from 517677f removed; kept only the hide of the phone-only "Firm with 9+ lawyers? Book a demo" link (duplicate of "Nine or more advocates? Talk to us").

- DEPLOYED 2026-11-17 (517677f, web only): full-page sign-in. Google client id and the new CSS present in the live build; no API change.

- Full-page sign-in (2026-11-17, owner): the sign-in card fills the window (no outer margin, border, radius or shadow); Terms line + trust strip in a thin bottom strip; the old phone-only "Firm with 9+ lawyers? Book a demo" link hidden (the card has "Nine or more advocates? Talk to us").

- DEPLOYED 2026-11-17 (23ac89f, web only): one sign-in card, plan chosen on the plan page. Google client id and the new tagline present in the live build; no API change.

- One sign-in card (2026-11-17, owner approved Claude's recommendation): the Advocate / Chambers / Firm tabs are gone from the sign-in page. One card: email + password, Google, "New to DifAi? Create your account" (opens Google at once), "Nine or more advocates? Talk to us". The plan is chosen only on the plan page after sign-up (or pre-picked by "Start with …" on pricing and confirmed there).

- DEPLOYED 2026-11-17 (77e18af, web only): plan chosen once. Google client id and the new "Not the right plan?" text present in the live build; no API change.

- Plan chosen once (2026-11-17, owner: "we give the option to choose twice"): the plan is picked on the sign-in tab (Create account on Advocate / Chambers / Firm) or by "Start with …" on pricing; onboarding step 1 then shows "Your plan" (that card, monthly/yearly, Munshi seats, price) with "Change plan" instead of the three-plan grid. Left rail shows the chosen plan's price. Removed leftover "1 credit = one 400-word page" and the "payment opens soon, free until then" note; Advocate card says "Practice analytics".

- DEPLOYED 2026-11-17 (c080b5f, web only): sign-up starts in Google. Google client id, new steps text and the FedCM prompt code present in the live build; no API change.

- Sign-up starts in Google (2026-11-17, owner: "by tapping create account it should go"): tapping Create account opens Google's account chooser at once (One Tap / FedCM); the sign-up card now has a large "Continue with Google" button in the middle (no longer only in the footer), the four steps, and the right price per tab.

- DEPLOYED 2026-11-17 (0274d44, web only): Firm tab sign-up fix 5e90e75, plus another session's mobile-responsive commits a57fee7, e7176a1, 0274d44. Google client id present in the build; no API changes; no migration.

- Mobile responsive (2026-11-17, features/mobile-responsive.md; not deployed): audited ~70 screens/overlays at 360, 390, 768, 1024 and 1366. Touch screens (phones, tablets, Android app) now get 44px tap targets (buttons, small buttons, chips, tabs, toggles, top-bar icons, selects, stand-alone links) and 16px form text (no iOS zoom); the closed phone drawer no longer draws a grey strip down the left edge or sits in the tab order; long screen titles wrap to two lines; field hints and stacked invoice due dates no longer get cut; opening the drawer on a tablet no longer squeezes the page to 16px; admin Users table scrolls in its own box at 1024; calculator basis amount no longer squeezed at 1024. Mouse/desktop layout unchanged. New local audit tool apps/web/scripts/mobile-audit.mjs.
- Firm tab sign-up (2026-11-17, owner: "for firm I am not able to create the account"): on /auth the Firm tab only offered the Enterprise "Talk to us" enquiry, and "No DifAi account uses this email → Create your account" opened it too — left over from before the self-serve Firm plan. Now: "New firm on DifAi? Create your firm account" (team sign-up; onboarding pre-selects Firm) and "Nine or more advocates? Talk to us".

- DEPLOYED 2026-11-17 (953a86d): sign-up hardening F1-F7 (Google-only sign-up, paid-only firms/invites, server Terms gate, no free fallback). Backup pre-signup-fix-20261117-095751.dump; no migration. Smoke: password sign-in 401 on bad creds, email sign-up 404, Google connect needs auth (401), Google sign-in bad token 400; Google client id present in the web build.

- Sign-up hardening (2026-11-17, features/signup-hardening.md, branch fix/signup-flow, NOT deployed): new accounts are Google only (email + password sign-up removed; Google never links a password account by email — 409 google_link_required, connect Google in Settings); every new firm is Solo / 1 seat / no trial until a plan is paid; members (invite, accept, Add member) only on a set-up, paid firm (402 plan_required); unfinished accounts sign in and go to onboarding, a payment opens the app and onboarding never resets a paid plan or charges twice; parallel webhook deliveries apply a payment once; payments off → 503 instead of a free plan; the API enforces Terms consent (403 terms_required); "free" wording removed; invoice WhatsApp only to a verified number. No migration.

- Analytics name by plan (2026-11-17, owner): the analytics page stays on every plan (16 Nov decision) but is named "My Practice Analytics" on Advocate, "Chambers Analytics" on Chambers and "Firm Analytics" on Firm — menu, page title, search and the dashboard link.

- Stale code files after a deploy (2026-11-17): a page or the Android app opened before a deploy no longer shows "Failed to fetch dynamically imported module"; it reloads once to pick up the new files (lib/stale-chunk.ts; vite:preloadError, unhandled rejections, ErrorBoundary), with a 30 s guard so it never loops. Server: /opt/lexdraft/.env (gitignored) now holds VITE_GOOGLE_CLIENT_ID so every `docker compose build web` keeps Google sign-in.

- DEPLOYED 2026-11-17 (6adc078): credits-not-pages + admin credit pricing + app-handoff (bd6dd8e). Backup pre-credits-20261117-084225.dump; 0116 was already applied; counts unchanged. WHATSAPP_CREDITS_TEMPLATE=difai_credits_low set (Meta-approved). WHATSAPP_PLAN_ACTIVE_TEMPLATE / WHATSAPP_RENEWAL_TEMPLATE still empty (plan WhatsApp messages off).

- Credits, not pages (2026-11-17, features/credits-not-pages.md, owner): drafts are never cut into locked pages any more. Before drafting, DifAi checks the credits that kind of document usually needs (median of recent drafts of that type, else 2) and stops with "Your AI credits are over / Buy credits" if short — nothing drafted or charged. A new draft that runs longer than the credits left is delivered whole; the balance goes to 0 and DifAi absorbs the rest (logged), if at least half was there; streamed drafts are always delivered. Growing re-renders without credits are refused. Low-credit warnings at ≤ 20% and at 0: app banner + bell + WhatsApp (template difai_credits_low, pending Meta; env WHATSAPP_CREDITS_TEMPLATE). "Page" removed from credit wording.

- Admin AI credits priced (2026-11-17, owner: "it should calculate the amount"): the add-credits form calculates the amount = credits × price per credit (default = best Brief Pack rate ₹12.88 ex-GST, sent by the server), shows GST and the total to collect; rate and amount stay editable; "Free (goodwill)" tick for no payment/no invoice; the form lists what is missing instead of a silent grey button.
- App hand-off + renewal reminders (2026-11-17, features/app-handoff-and-renewal-reminders.md, NOT deployed): website-only "Get the DifAi app on Google Play" + "Sign in with the same account (<email>)" after a plan payment (Plan & Billing return, incl. onboarding) and a "Get the Android app" landing footer link; "plan active" WhatsApp (template `difai_plan_active`) sent right after the invoice message in the same job, once per plan payment; renewal reminders on WhatsApp (`difai_plan_renewal`) 7 / 1 / 0 days before renews_at, daily 10:00 IST job `plan.renewal.reminders`, once per firm+period+kind. Both off until `WHATSAPP_PLAN_ACTIVE_TEMPLATE` / `WHATSAPP_RENEWAL_TEMPLATE` are set. Migration 0116 (plan_active_wa_* on subscription_invoices, plan_renewal_reminders).

- DEPLOYED 2026-11-17 (578fc3d): invoice on WhatsApp. Live migration 0115 after backup pre-invoice-wa-20261117-064417.dump (counts unchanged); WHATSAPP_INVOICE_TEMPLATE=difai_invoice set in prod .env.docker (backup env.docker.pre-invoice-wa-*).

- Invoice on WhatsApp (2026-11-17, features/invoice-whatsapp.md): after any payment (Razorpay plan, Brief Pack, custom plan, paid credits) DifAi sends the GST invoice to the account owner's verified WhatsApp number through Wasi Hub (same sender as the OTP), template `difai_invoice`, with a 7-day private link to the PDF (`/api/i/<token>`). Sent by a background job (3 retries); the payment never waits on WhatsApp. Admin firm page shows sent / not sent (reason) per invoice with "Send on WhatsApp". Migration 0115 (invoice WhatsApp columns, invoice_links). Off until `WHATSAPP_INVOICE_TEMPLATE=difai_invoice` is set.

- DEPLOYED 2026-11-17 (7c889c2): superadmin console v2 (spend guard, custom plan, per-user caps, Firm 360, Land Records TN gate) + main's logo/Android web commits. Live migration 0114 applied after a pg_dump backup (/var/backups/lexdraft/pre-admin-v2-20261117-061845.dump); row counts unchanged. ANTHROPIC_ADMIN_KEY not set yet (spend shows DifAi estimate). SMTP blank on prod: budget alerts reach the bell only.

- Land Records for Tamil Nadu advocates only (2026-11-17, features/land-records-tn-gate.md): superadmin on/off switch (Overview) and per-firm override (Firm page: follow rules / always on / off). Advocates with no state are asked once; Tamil Nadu gets the services, other states see "Land Records for <state> coming soon" (menu badge SOON + screen), switched off = hidden. Every /land-records API call is refused (403) unless allowed. Menu label "TN Land Records" → "Land Records".

- Admin Firm 360 (2026-11-17, features/admin-firm-360.md): Overview shows plans by current plan name (firms, paid now, MRR), MRR + ARR ex-GST, plans ending in 7 days and sign-ups that never paid. MRR now counts only plans paid for and still running (it counted every non-suspended firm, incl. expired and free). Firms list: plan name, credits left, paid until, filters. Firm page: AI use per member with caps, payments (online + manual) and GST invoice PDFs, credit history (50 a page), extend plan by whole months at no charge (audited). Sidebar "Free plan" → "Free launch".

- Admin per-user AI usage (2026-11-17, features/admin-per-user-usage.md): /admin → AI usage lists each user's calls, tokens, estimated ₹ cost, credits used and top feature, with a monthly credit cap DifAi can set per user (users.credit_cap_month, 0114). A capped user gets 402 `user_cap_reached` (charge, availability check, draft pages and unlock), nothing taken; the firm's pool and other users are unaffected; refunds don't count; resets with the plan month.

- Admin custom plan (2026-11-17, features/admin-custom-plan.md): Firm detail → "Custom plan": plan name, advocate + Munshi seats, AI credits a month, price ex-GST (GST + total shown), month / year / custom end date, and the offline payment (UPI / bank transfer / cheque / cash, reference, date). Saves the plan, logs a `manual` billing event and issues DifAi's GST invoice (plan name on the line, payment on the footer); ₹0 = complimentary, no invoice. Add-credits now goes to 100,000 credits / 730 days and can record a paid top-up with an invoice. An owner on an active custom plan can't overwrite it by checkout (409 custom_plan_active) and counts as subscribed. Migration 0114 adds billing_events.note, subscription_invoices.line_label/payment_note.

- Admin AI spend guard (2026-11-17, features/admin-ai-spend-guard.md): /admin shows AI spend this month (Anthropic's own bill via ANTHROPIC_ADMIN_KEY, else DifAi's estimate), a monthly budget with alerts (bell + email to superadmins, once per threshold per month, hourly job `ai.budget.check`), optional auto-pause at 100%, a "Pause AI for everyone" switch and a per-firm AI pause. Paused calls are refused on the credit path (503 `ai_paused`, nothing charged) with a provider-client backstop. Migration 0114 (platform_settings, firms.ai_paused, firms.custom_plan_name, users.credit_cap_month).
- Play: Android app is sign-in only (2026-11-17, owner; features/play-sign-in-only.md): in the app there is no sign-up (/signup -> welcome, ?signup=1 -> Sign in, sign-up/demo links hidden), no onboarding plan picker (neutral "Your account setup isn't complete." + Sign out), no renew plan picker at sign-in ("Your plan isn't active."), and no prices, buy/upgrade/renew prompts or "manage on the website" text (welcome, cap modal, locked draft, free-plan lock, banners, Plan & Billing invoices/notes, Munshi, Members, Settings, credit meter, server error messages). One copy module: lib/play-policy.ts. Website unchanged.

- Android 2.3 (versionCode 14, 2026-11-17, features/new-logo.md): new DifAi logo as launcher, adaptive, round, themed and splash icons; only native change. On Play internal testing; production not released.

- New logo v2 (2026-11-17, owner): the symbol is now the D of the word, so the lockup reads "DifAi" (was "D DifAi"). Symbol at cap height on the baseline, "ifAi" kerned 9 units after it; one lockup at every size (compact = same). Updated everywhere the lockup appears (landing, sign-in, splash, welcome, sidebar, SEO header, offline page, invoice, og-image) and in the owner's final logo folder (v1 files backed up).

- New logo (2026-11-17, features/new-logo.md): the owner's approved "Draft Lines" logo replaces the old wordmark across the web app (sidebar, rail, landing header, sign-in, sign-up, onboarding, dialogs, legal/share pages, splash, route + boot loaders, SEO pages, offline page, favicon, apple-touch-icon, og:image, JSON-LD logo, GST invoice header). One component set in brand/Logo.tsx, currentColor for light/dark; loaders and splash use the logo's signature motion. Android app icons not changed (parked).

- Pricing cards on the landing page (2026-11-16, owner): Pricing (desktop tab, phone button, footer link) scrolls to a pricing section on the landing page itself, in the original card design (schedule label, big price, Monthly / Yearly switch, highlighted first card, Included list), fed from the shared plan catalogue (pricing v5, + GST). No sign-in, no other page.

- Pricing on phones (2026-11-16): phones and tablets get a Pricing link in the landing header (the tab bar is hidden there) that opens /pricing without sign-in. Paid-only wording: landing "No card required" -> "Plans from ₹699 a month + GST"; public pages' "Start free" -> "Get started".

- Pricing without sign-in (2026-11-16): the landing page Pricing menu (and /#pricing links) open the public /pricing page instead of the sign-in screen.

- Pricing v5 (2026-11-16, features/pricing-v5.md): new plans by team size, prices + 18% GST:
    - Advocate ₹699 (150 AI credits), Chambers ₹1,699 (up to 3 advocates, 350), Firm ₹3,699 (up to 8, 750), Enterprise quote;
    - Munshi ₹149 + GST; Brief Packs ₹429–4,249 + GST.
  - Checkout charges price × 1.18 to the paisa. Invoices show the price as the taxable value with CGST/SGST or IGST.
  - Migration 0113:
    - moves every v4 firm, keeping paid-until;
    - analytics on every plan;
    - Enterprise credit allowance (admin editor);
    - exact paise on billing events;
    - Firm seat floor 8.
  - v4 checkouts paid after the switch are still honoured.
  - Terms 1.2. Plan cards, onboarding, billing, sign-in, landing, /pricing and the legal pages say "+ GST" and "AI credits".
- Munshi on solo plans (2026-11-16, features/solo-munshi.md): Sanad, Vakalat and Brief owners get a "Your Munshi" box on Plan & Billing to invite, see and remove their Munshi, within the Munshi seats paid for. Seat-limit errors now reach the web app with their code.
- Translation price + s.138 dates (2026-11-16): translating a draft costs ½ credit a page (Draft button shows 1½ credits a page for another language); s.138 complaints no longer refused over stand-in dates (dispatch = notice date; memo receipt before the notice); the dishonour date is read as the memo date; the composed body no longer adds a second list of documents.

- Seat enforcement (2026-11-16, features/seat-enforcement.md): Roles & Access "Add member", role changes between advocate and Munshi, and re-activation now respect the advocate and Munshi seats paid for.

- Paid-only sign-up gate (2026-11-16, features/paid-signup-gate.md): the server keeps the app closed (403 onboarding_required) until a new account finishes onboarding and payment; a sign-up can no longer skip onboarding or start as "paid"; the free interactive demo account is gone ("Book a demo" = contact form only).

- Regional languages (2026-11-16, features/regional-languages.md): drafts in Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. Drafted and checked in English, then translated as the last step with a figures/placeholder check per line; layout and tables kept; language saved with the matter; High Court / Supreme Court documents stay English (Art. 348). Fonts for all these scripts added to the API image.

- Share several files on WhatsApp (2026-11-16, features/multi-share.md): case Documents tab gets a tick box per file, Select all, and "Share N on WhatsApp" (up to 10). Password ON by default (random PIN); turning it off needs two ticks. Secure link (default, any file type, one message with a link per file) or Attach files (PDFs locked with the PIN; Word/images blocked while a password is on). Two steps (Prepare, then Send) so the share window is never blocked. PIN shown with Copy to send separately.

- Client portal + client messages removed (2026-11-16, features/remove-client-portal.md): owner decision, only advocates use DifAi. Gone: /portal sign-in and screens, Client Messages inbox + nav, dashboard client-message tile, Clients "Portal" column + tile, "Visible to client" (case), "Shared"/"Ack req'd" (documents), "Visible on client portal" (applications), client emails on new hearing/invoice. Old /portal links go to the home page. No database change (columns/tables kept, unused). Also ends the guessable firstname@123 portal passwords.

- Plan cards match the app (2026-11-16): Associates plan now includes the firm dashboard (migration 0112, Practice tier; owner/partner/lead roles only, not Associates or Munshi). Partners card no longer claims SSO (not built): "Audit logs and firm analytics".

- Secure share link (2026-11-16, features/secure-share-link.md): "Send secure link on WhatsApp" on the Draft Share card and in the document viewer. The client gets a DifAi link that expires (1/7/30 days), can need a password, counts views and can be cancelled ("Manage secure links"). Each link keeps its own encrypted file copy; a nightly job deletes copies of expired links. Token stays after # so no server log records it. Migration 0111 (new table share_links).

- Evidence tables part 2 (2026-11-14): built-in formats (s.138 complaint, counter affidavit, call-for memo, appeal record cost schedule, SLP list of dates + index of annexures) print their lists as ruled tables; table dates/amounts tidied; columns sized by content; editor plain text keeps paragraphs and tables; Copy text pastes into Word as a table.

- Password-protected PDF (2026-11-14, features/protected-pdf.md): "Lock PDF with password" on the Draft Share card and in the document viewer. The server stamps "Confidential - for <client> - <date>" on every page and locks the PDF with AES-256 (qpdf, new in the api image). A random 6-digit PIN is suggested; the password is never stored or logged and the WhatsApp note says it comes separately. If locking fails, nothing unlocked is sent.


- eFiling fits the page (2026-11-14): the eFiling sign-in card and the eFiling screens use the full content width. Before, the card was capped at 760 px and centred, and the page at 1240 px.

- Website sign-in animation = 2.4 s (2026-11-14): matches the Android app's launch animation at its normal pace; the app keeps 4 s after sign-in.
- Key lockdown (2026-11-14, features/key-lockdown.md): FIELD_ENCRYPTION_KEY moved out of the app folder into root-only /etc/lexdraft/secrets.env (loaded via the server's docker-compose.apiport.yml); env files and DB dumps made root-only (were readable by the `ubuntu` login); .dockerignore no longer lets apps/api/.env.docker into image builds.


- Sign-in animation on computers (2026-11-14): larger wordmark/tagline and a taller courtroom from 900 px wide (phones unchanged); for the 4 s sign-in the moves are stretched 1.6x so it finishes at ~3.2 s instead of sitting still after 2 s. Chrome's "Change your password" box is the browser's own breach warning, not DifAi.

- Sign-in animation on the website (2026-11-14): the 4 s DifAi animation now plays after sign-in (or after "I agree" on the Terms screen) on the website as well as the Android app. The cold-start launch animation stays app-only.

- Splash before the dashboard (2026-11-14): when the new Terms must be accepted, the 4 s app animation now plays after "I agree", not hidden behind the Terms screen; otherwise right after sign-in as before.
- Evidence tables (2026-11-14, features/evidence-tables.md): a list of documents, index of annexures, list of dates or summary of admissions in a draft is now a ruled table in the preview, the editor, Word and PDF, only where the content calls for one. Engine: tables.py, compose.py table blocks, blocks/edits/splices read and write table rows. API: both drafting prompts, Markdown tables kept as rows and never numbered. Web: preview and editor show the table and map edits back row by row.


- Loading screen everywhere (2026-11-14):
  - A DifAi wordmark with a thin moving bar shows from the first paint (index.html) until the app starts.
  - The same screen shows whenever a page is loading: the landing page, sign-in, legal pages, onboarding, admin, the client portal, and each in-app page (inside the content column).
  - Replaces the plain "Loading…" text.

- Splash after sign-in (2026-11-14): in the Android app the launch animation now also plays for 4 s right after every sign-in (Google, password, new account, MFA), so the dashboard no longer just appears. Cold start unchanged (2.4 s); tap skips; a restored session doesn't trigger it.
- Document encryption at rest (2026-11-14, features/document-encryption.md): uploaded documents are AES-256-GCM encrypted on the server disk (same FIELD_ENCRYPTION_KEY as PII fields) and decrypted only when the API serves a signed download. Old plaintext files still open. Production refuses an upload if the key is missing. One-time backfill: `scripts/encrypt-existing-uploads.ts` (dry run, then `--apply`).

- Sign-in page (2026-11-14):
  - The plans line under "Create your account" is removed.
  - The art card shows today's live date and time instead of a fixed "Next hearing, Oct 27, 10:30, Court 4". It is labelled "Hearing today" with "Court 4 · Arguments" (owner wanted the hearing wording back).

- Sign-in tabs follow the plans (2026-11-14): Advocate · Chambers · Firm (Law student removed, no price on the page). Chambers = Associates 2-8 (14-day trial, team sign-up); Firm = Partners 9+ ("Talk to us" enquiry). The pick pre-selects the plan in onboarding.

- Landing without prices (2026-11-14): Pricing section and price list in the FAQ removed from the landing page; the Pricing tab and /#pricing links open sign-in; Settings' "See plans & upgrade" opens /app/billing. Public /pricing page kept (Razorpay).
- Share on WhatsApp (2026-11-14, features/whatsapp-share.md): case documents (the file itself via the share sheet, else download + WhatsApp note; drafts as text), matter update from the case page's More menu (case no., court, stage, next hearing only), hearing reminder on each diary hearing, invoice details. Draft screen's PDF share now uses the same helper.


- Owner's ₹1 test code (2026-11-14): a Code field on Plan & Billing; the owner's code makes a plan or Brief Pack ₹1 for allow-listed test accounts only.

- Pay per period, no Autopay (2026-11-14): plans are bought for one month or one year as a single payment (any UPI app, card or netbanking); nothing renews automatically. A reminder appears in the last 7 days, and access ends on the paid-until date. Paying for the same plan early adds the time after the current end; a different plan starts today. Terms and refund page updated.

- Refund & cancellation and Contact pages (2026-11-14): /refund-policy and /contact with Sirah Digital's details; the Terms' refund part now matches the approved rules; the landing footer's old contact links are fixed.

- Terms + Privacy pages v1.1 (2026-11-14), not deployed:
  - New /terms page: Terms of Service, Cookie and Device Permissions Notice, and Subscription and Refund Policy.
  - /privacy now holds the full Privacy Policy and DPDP Notice: OpenAI named, Grievance Officer published, operator details from the GST certificate.
  - Linked from the landing page, sign-up and Settings. The old dead `mailto:legal@lexdraft.in` and `/legal/terms` links are fixed.

- Munshi role + landing v4 (2026-11-14):
  - A real **Munshi** (clerk) role: diary, cause list, hearings, eCourts, eFiling and documents, no AI. A Munshi seat (₹149) covers it.
  - The landing page and SEO pages show the v4 plans.
  - Until live online payment is switched on, new sign-ups start on the free launch.

- Brief Packs (2026-11-14), not deployed: buy 25 / 60 / 130 / 330 AI credits (₹499 / ₹999 / ₹1,999 / ₹4,999, GST incl., valid 12 months) on Plan & Billing. One-time Razorpay payment, credits added by the payment webhook, a GST invoice for each. Not shown in the Android app.

- AI credits (2026-11-14), not deployed, ships with pricing v4:
  - Every AI feature costs credits: 1 credit = one 400-word drafted page, small actions ½ to 3, contract review 6+. One shared pool per firm, monthly.
  - Pages past the balance are drafted but locked: cut on the server, unlocked with credits; a locked draft can't be saved, downloaded or e-filed.
  - Credit meter in the composer and Plan & Billing; "not enough credits" sheet; admin can see a firm's credits and add an audited grant.
  - Free-launch accounts: 25 credits a month till 1 Jun 2027.

- feat(seo-pricing) 2026-11-14: /pricing page with v4 prices (unpublished) and one `V4_LIVE` switch that also swaps the free-launch line on every SEO page, CTA, footer and llms.txt.
- Pricing v4 plan catalogue (2026-11-13), not deployed, release together with ai-credits:
  - Plans on sale: Sanad ₹199 (25 pages), Vakalat ₹399 (75), Brief ₹1,499 (200), Associates ₹649 per advocate (2-8, shared pages), Munshi seat ₹149, Partners on quote. Yearly ₹2,190 / ₹4,490 / ₹16,490 / ₹7,140 per advocate / ₹1,590. All GST-inclusive; one config file `apps/api/src/lib/plans.ts`. DRAFT prices.
  - No free plan for new sign-ups: onboarding opens Razorpay at once. Existing free-launch accounts keep free till 1 Jun 2027 (migration 0107 `free_launch`).
  - Munshi seats for Paralegal / Legal Secretary, at checkout, invite and accept. Invoices name advocates and Munshi seats.
  - Fix: accepting an invite no longer counts that invite twice against the seat cap.

- Full UI test suite (2026-11-12): Playwright tests for every web screen (public pages, sidebar, tabs, topbar, palette, CRUD, tools, mobile layout) on the local DB with E2E-* cleanup; and a phone suite that drives the installed Play Store app over adb (dock, every sidebar screen, topbar, Back, resume, task + diary write/delete on live with a cleanup sweep). Fix: Android Back now closes the search palette instead of the page behind it (not deployed).

- Draft PDF on WhatsApp (2026-11-12): the Share card has "Share PDF on WhatsApp", which sends the draft as a PDF file (same PDF as Download PDF: preview filing PDF, else engine .docx with edits via LibreOffice, else rasterised copy) with a short covering note. Android app: native share sheet. Chrome/Edge/phones: Web Share with files. Other browsers (no file sharing): the PDF downloads and WhatsApp opens with the note so the advocate attaches it. The text button is now "Send as text on WhatsApp".

- Draft share on WhatsApp (2026-11-12): the draft's Share card has "Send on WhatsApp for review" next to Email. It sends the same covering note and plain-text draft through wa.me. Drafts over 65,000 characters are cut, with a note asking the client to get the full copy by email.

- Bar Council verification off (2026-11-12): sign-up no longer asks for the State Bar Council or runs any enrolment check; advocates still enter their ID/enrolment number. Monthly roll import retired. Verification code left in the repo, unused.

- Pricing v2 phase A (2026-11-11), not yet deployed:
  - Drafts made through intake now count toward the monthly limit, once per matter and document.
  - New limits per advocate: Free 30, Solo 50, Chamber 40.
  - Practice is now sold as **Chamber**: ₹2,999 for 2 advocates plus ₹899 per extra advocate, up to 8, with a seat picker at checkout and on the renew screen. Seats are set only from Dodo's add-on quantity in the webhook.
  - Solo shows "incl. GST" and Chamber "+18% GST".
  - The billing page has a drafts meter with a notice at 80%.
  - The limit-reached modal names the renewal date and links to /app/billing.
  - New env vars `DODO_ADDON_CHAMBER_SEAT_{MONTHLY,ANNUAL}`. Migration 0104.

- AI cost efficiency (2026-11-11): intake document-type pick and question wording run Sonnet 5.5 at `low` effort (less hidden thinking billed as output). Fact extraction, drafting and every other feature unchanged. Quality gate on 12 benchmark briefs: same results as before; extraction at `medium` failed the gate and was not shipped. Admin AI-usage now prices gpt-5.5 at $5/$30 (was shown at about half). `INTAKE_EFFORT_TUNED=false` turns it off.

- Bar Council verification, phase 3 (2026-11-11): Punjab & Haryana and J&K advocates are checked against the councils' published roll PDFs, imported monthly (1st, 02:30 IST; only enrolment no. + name kept). Uttarakhand and Rajasthan checked live against their recent-enrolment lists (older enrolments not published by those councils). Migration 0103.

- Bar Council verification, phase 2 (2026-11-11): automatic roll check for Karnataka, Andhra Pradesh and Gujarat ("Check with the Bar Council" in onboarding, and again when onboarding finishes). New "inactive" outcome for advocates the roll lists as died, retired, suspended or transferred. Kerala and MP block automated checks; UP not built (result layout unconfirmed).

- Bar Council verification, phase 1 (2026-11-11): onboarding asks advocates for their State Bar Council (all 24 listed). Tamil Nadu & Puducherry advocates can verify on the spot: DifAi runs the council's own search, the council SMSes them an OTP, and the record (name, enrolment no./date, status) must match their number and name. Other councils are saved as "no automatic check" for now. Admin → Users shows BAR VERIFIED / UNVERIFIED. Migration 0102 (applied locally only).

- Co-Counsel lockdown (2026-11-10): an outside advocate gets exactly one case. Share link/QR is bound to their WhatsApp number (a forwarded link is refused); existing DifAi users accept from the link (was a dead end); "Remove access" on the Co-counsel tab and "Leave this matter" for the guest; guests see the matter chat only from the day they joined; expired links show Expired. Removed the unused email-invite and cross-firm-user API paths. Migration 0101.

- Draft box "Check what's missing" (2026-11-10): lists up to 6 facts the detected document still needs; the advocate's text is never rewritten.
- Draft box answers questions (2026-11-10): a legal question gets a short answer (one call, grounded on our law sources, unconfirmed sections listed to verify, recalled judgments removed) instead of starting a wrong format or a paid open draft. No matter is created.
- Android app 2.2 (code 13) loads https://difai.sirahdigital.in, so web deploys update the app on next open; offline/unreachable shows a bundled "Try again" page.
- Dictate works in the Android app (device speech recogniser via Capacitor plugin; website unchanged). 2.1-preview.3.

- Mobile fixes (2.1-preview.2, not committed: no git): notifications sheet portalled to body on phones + closes on Android back/Esc (was stuck under the blurred top bar); Draft composer no autofocus on touch; dock + FABs hide while the keyboard is open (lib/native.ts kb-open); no purchase UI in the Android app (Play policy); fontScale in configChanges so a font change no longer restarts the app.
- Launch splash (not committed: no git): Di grows into DifAi, "Powered by Sirah Digital", over an ink courtroom line drawing (fans turning, scales swaying, gavel tap); ~2.4 s, tap to skip, reduced motion respected; app lock prompt waits for it.
- Mobile app lock (not committed yet, no git): fingerprint/face/phone PIN on cold start and after 60 s away (Android build only); Settings → App lock (turning off needs an unlock); back on the lock screen exits; recents thumbnail hidden on Android 13+. Plugin @aparajita/capacitor-biometric-auth 10.
- Drafting (not committed yet): plaint and summary suit no longer crash with a 500 on a bad territorial basis. The jurisdiction clause now uses the s.20 CPC wording, not raw codes. A splice no longer fails on multi-line paragraphs. Ejectment-style composes are no longer lost to a filled gap or a "Rs. 0". The fallback draft gets the per-format guide and authorities. Mutual-consent briefs are classified correctly.
- eFiling Sign In: compact two-column card that fits one screen; State list retries a failed load instead of staying empty.
- eFiling redesign step 1: DifAi PageHeader (connected-as meta, Sync / Profile / Log out / New filing), 8 sections in a PillNav with a screen chip row; old `?m=` links still open the same screen; Sign In as a DifAi card (chips for user type, Listen / New code); portal header, menus and efiling-portal.css no longer used by the page. PillNav wrap: square corners so wrapped pills are not clipped.
- eFiling Sign In: the portal one-step Sign In (captcha shown on load, audio captcha, Register / Forgot Password); a new Sign In never ends a live session; unused Sign In pages close after 3 min.
- Land Records results: the result is shown as the government's own document (the site's page printed with its screen styles, or the PDF it served - Patta extract, FMB sketch, etc.) drawn in the panel; the parsed table is only a fallback when there is no document.
- Drafting r7 (2026-11-05): "Draft now" re-drafts on the engine after filling its own gaps; motion/reply dates default to today, an s.106 quit date to notice + 16 days; BNSS defaults apply to any format with a fresh-proceeding field (maintenance); a WS/counter pleads unanswered paragraphs "not admitted"; the extractor derives period counts, place of signing, jurisdiction basis and obvious categories. Suite runs 6 at a time.
- Drafting (2026-11-06): MACT pleads the computed compensation when the advocate's total differs, and says so in the chat; the dev Claude Code route survives extension updates.
- Drafting (2026-11-06): no stray "[to be drafted]" left in a composed draft (filled from the brief or named); prayers read cleanly ("pleased to dismiss...", not "pleased to To dismiss...,"); bail drafts no longer print "Crime No. Crime No.".
- Drafting efficiency (2026-11-07): the drafting progress poll no longer counts toward the 600-per-15-min IP limit, so a whole office drafting behind one IP no longer hits 429s.
- Drafting (2026-11-07): stand-in dates show as "[DATE TO BE CONFIRMED]" in the TN dot format and never equal a real date; notice, lease-expiry and cause-of-action dates are derived from the record; compose fills a placeholder the brief states; the extractor derives the district and the deponent.
- Drafting efficiency (2026-11-07): typing in the "Missing details" panel re-drafts on the engine only (no model call, does not use the hourly drafting limit or AI quota); "Update document" applies the full wording polish.
- Drafting (2026-11-07): a bail petition left without an application date is dated today, not with the offence date.
- Drafting (2026-11-07): civil suits per senior review — plaint (firms' place of business, agreed interest, cause of action from invoice/notice dates, Art. 14), summary suit (Art. 35, City Civil Court below Rs. 1 crore), ejectment (vacant site outside TN 2017 Act, s.50 valuation), specific performance (Art. 54, s.45(a), refund interest), consumer complaint (CPA ss.34/69 in the skeleton, full money prayer), Rent Court eviction (notice date with service gap), indigent application (all defendants, s.37(1) share valuation).
- Drafting (2026-11-07, r13): 11 Close formats - descriptive defendants as name gaps (amendment_ia), unknown batta side = Plaintiff, call-for-records case from the purpose, s256 affidavit opener not repeated, no 'intestate succession' as a personal law, writ respondent addresses + in-order para labels, own-occupation ground pleaded by its words with no clause letter / verify note (hrcp_eviction), opposite parties split + account numbers allowed + COA-date extraction rule (consumer_complaint regression), I.A. in A.S. header + computed delay only (condone_delay_petition), indigent parentage gaps + pleaded plaint facts/heirship, s80 plaintiff from client + no-notice illegality.
- Drafting (2026-11-08, r14): 12 formats made deterministic - empty place fields from the court/party town (API), lettered grounds and (a) sub-items re-lettered with no empty "9. D.", sale-deed payment mode cut to its instrument, call-for-records case from case_ref when cc_no is the own case, hrcp prose own-occupation ground classified, ejectment schedule always printed, affidavit_kind optional, unstated "not registered" / case_dismissed dropped, succession age + no-nominee, condone-delay unexplained stretches named and restored, indigent plaint cause noun phrase + own verification count.
- Deadline alerts (2026-11-08): limitation deadlines notify at 90, 30, 7 and 1 day before and on the day; open tasks notify by priority (very high from 3 days before to 1 day overdue, low on the day only). Bell for all, email for the urgent ones.
- Drafting (2026-11-08, r15): 6 formats held deterministic across runs - substituted_service role-string plaintiffs ("(client in ...)", "my client") become a name gap; indigent descriptive respondents ("Brothers of her late husband (names not stated)" etc.) become numbered R1/R2 gaps; dv_application respondents joined by ";"/"and"/"," split + de-duplicated, MUST_PLEAD s.3/s.17/s.27; affidavit authority (Tahsildar) derived from proceeding/body/brief, deponent = applicant, request derived; condone_delay gap markers kept even when the narrative slot is filled, appeal petitioner = Petitioner/Appellant, sub-items re-lettered from any start and keep content after a cut opener; criminal_revision para 1 names the impugned appellate judgment (engine) and is re-anchored after compose (API), a ground left with only a back-referring fragment goes.
- Drafting (2026-11-08, r16): the 16 benchmark checklist FAILs fixed in engine/API code - s138 notice invokes proviso (b) and states RPAD; bail cause titles print "S/o"; injunction plaint has age/occupation, a pecuniary averment and a clean "restraining the defendant, his men ... from" prayer; WS cites the Limitation Article and explains an Order VIII Rule 1 delay; mutual divorce has Hindu/age/address cause title, HMA averment and Section 19; pension writ cites the TN Pension Rules, dates the representation and is dated today; deeds have two witness slots.
- Drafting (2026-11-08, r17): 5 v2 checklist items the compose step lost now come from the engine skeleton + MUST_PLEAD - s138 complaint s.141(1) averment per officer-accused "at the time the offence was committed" and s.142(1)(b) one-month limitation with the cause-of-action and last dates; injunction defendant relationship (defendant_relationships) in cause title and para 1; WS denies a claimed interest rate as excessive and not agreed (plaint_claims or a reply quoting it); mandamus prayer "within a period of eight weeks from the date of receipt of a copy of this order" (compliance_period).
- Drafting (2026-11-08, b1 criminal): the 22 b1 checklist FAILs across 13 criminal formats fixed in the engine - appeal cites Art. 115(b)(i) with its meaning; revision pleads s.138 NI Act from a cheque conviction, sets aside both judgments and acquits, suspension affidavit; quash marks inferred sections "[to be confirmed against the FIR]" and drafts the affidavit and the stay Crl.M.P. in full; him/her, he/she, "C.C. / Crime No." and the surety-history alternative resolved; recall_warrant and s317 affidavits; s317 date line; surety memo cause title and grammar; memorandum files the surety affidavits and prays to accept and release; surety affidavit Rule 14(4)/(6); call-for-records clean C.C. line and the complainant as filer; s256 restore prayer only on restore_sought/case_dismissed with an advocate note. API: withBriefSignals (restore_sought, quash section marker) + quash MUST_PLEAD.
- Drafting (2026-11-08, b3): 14 family/MACT checklist FAILs fixed in the engine skeleton (+ MUST_PLEAD where wording matters) - HMA averment in contested divorce, judicial separation and RCR; JS/RCR petitioner age + occupation in the cause title; JS s.10 read with s.13(1)(ia); RCR respondent residence from the facts; maintenance s.145 BNSS, no stub para, verification; DV s.17 right to reside + s.27; MACT Tribunal name as briefed, verification + claimant's affidavit.
- Drafting (2026-11-08, b4): batch-4 engine checklist FAILs - general_notice Sub: line (subject field, else derived from act_required); appeal record row pages "(120 pages)"; batta_witness unknown side -> "[Plaintiff / Defendant]" gap; coding_sheet Place/Date/counsel signature; copy_application rule -> named gap "[rule under the Civil Rules of Practice]" + documents named in the body; POA executed abroad -> foreign place (from executant description) or a named gap; civil summons O.VIII R.1A documents direction (Form 1 App. B wording); urgent_petition prejudice plea (prejudice field, else derived from construction grounds) and Dated always printed (filing_date fallback).
- Drafting (2026-11-08, b2): 29 civil-batch checklist FAILs fixed in engine output (+ compose guards) - plaint firm "rep. by its Managing Partner"; summary suit pecuniary reason for the City Civil Court and the agreed rate cites the loan agreement; ejectment s.106 TPA as amended in 2002; specific performance schedule; injunction prayer without "till the suit is disposed of" and no "[to be drafted: ...]"; indigent age, O.XXXIII R.5(e), co-heirs' shares; condone-delay affidavit in the first person; adjournment suit nature, date line, deponent age; substituted-service affidavit prayer; execution salary bank + s.60(1) CPC limits; civil revision prayer allows the I.A., Art. 227 limitation, stay-CMP affidavit; first appeal s.52 valuation basis + O.XXVI R.10 ground; SLP list of dates and annexure index derived from the facts; transfer deponent age; O.39 R.2-A property set out or named; counter affidavit blank reply answered from the respondent's own case, prayer with costs; sentence splitter keeps an all-caps case title ("REP. BY LRS.") whole.
- Contract Review provider (2026-11-08): REVIEW_PROVIDER=openai runs Contract Review on OpenAI (gpt-5.5) while drafting stays on Claude Sonnet 5.5; a missing OpenAI key fails the review instead of switching providers.
- Redraft (2026-11-08): exact corrections ("change X to Y", "X should be Y", "delete para 5", "add para after 7: ...") are applied by code with no AI call, no quota and no hourly limit; anything else still goes to the AI.
- Drafting (2026-11-08, b1-b4 v2): last 22 checklist FAILs fixed in the skeleton, tail or prayer so compose cannot lose them (criminal appeal title particulars; s.138 reply return period; surety memo documents; plaint rate claimed vs agreed; summary-suit article never a gap; HRCP arrears months x rent in the prayer; registered agreement; indigent valuation/jurisdiction/co-heirs named gap; condone-delay decree ref; SLP index with the impugned judgment; supporting affidavits for divorce, judicial separation, RCR, succession; second-motion 18-month statement; MACT next friend and s.147/149 indemnity; demand notice principal vs interest; s.106 month-end rule guard). Bracket stubs dropped from composed bodies.

## fix(engine-choice-fields) — 2026-11-08
- An optional choice field the brief reading left blank or off-list no longer sends the whole draft to the AI fallback.
- Contested divorce: s.19 limb derived from the stated places; named gap when none is in the court's town. DV: incident category read from its description.
- Compose (2026-11-08): s.138 complaint's territorial-jurisdiction para restored by code if dropped; counter-affidavit documents and writ delay rules; counter stance tolerant; affidavit jurat dated today.
- Attached formats (2026-11-08): each blank is read with its sentence so the value fits; typed clause numbers kept; hints beside blanks dropped; "Rs. 110000," grouped (bug hit every format); "the 5" -> "the 5th"; "1 month(s)" resolved.
- Attached formats (2026-11-08): a failed PDF/photo read shows a plain message; the provider's billing or key text only goes to the log.
- fix(attached-formats): in dev, PDFs and photos are read through the Claude Code route (`attachments` via stream-json), not the API. Court heading no longer doubles "COURT"; a blank opening its line sees the line above; s138_reply cheques read mid-sentence; composer no longer writes sentences or end tags only to hold a gap.
- fix(attached-formats): when the Anthropic read of an attached format fails, the same read runs on OpenAI (`OPENAI_API_KEY`, `OPENAI_MODEL`); if both fail the advocate sees the plain message. A firm's letterhead stays fixed text.
- feat(open-drafting): F1. The format picker can say a document is not on the list, instead of forcing a related format. Only the document's name, not facts after it, can pick a format. Until F2 lands the advocate is told to attach a format.
- feat(open-drafting): F2. A document with no format here is drafted by blueprint, draft, review and repair, modelled on the firm's formats or the closest built-in. No database change.
- feat(open-drafting): F3. Judgments from memory are removed; provisions our sources cannot confirm are listed to verify; invented dates and figures and misnamed Acts go back for repair.
- feat(open-drafting): F4. Word layout follows the kind of document; court layout stays the default.
- feat(open-drafting): F5. The screen says when a draft had no verified format and shows the points to confirm and citations to verify.
- fix(open-drafting): F6 findings. Today's date is never the document date; inferred places bracketed; computable figures worked out; no saved limitation unless stated; section cited alone unless certain; review drops notes that misstate the law; picker judges by the main relief.
- fix(drafting): stand-in dates read "[date to be provided]", one gap style the missing-details panel recognises.
- fix(engine): adjournment petition f-string broke the Python 3.11 server image; guard test added.
- Land Records fixes: Tamil extracts (Patta) printed as boxes on the server - Tamil/Devanagari Noto fonts added to the API image; FMB/TSLR sketch kept as the PDF the site sent (its link is single-use) instead of a print of Chromium's PDF viewer.
- 2026-11-11 fix(land-records): FMB sketch shown in a viewer/iframe (blob or embed) is fetched as the PDF, never printed; Download PDF also at the top; nav label "TN Land Records".
- 2026-11-11 fix(land-records): OTP mobile number no longer remembered in the browser (was shown to every account on that browser).
- 2026-11-11 fix(land-records): result print drops trailing blank pages (Patta came out as 2 pages, 2nd blank).
- 2026-11-11 fix(land-records): Patta result = extract + the FMB sketch the site embeds under it (kept as it arrives, single-use), as page 2; viewer frame no longer prints blank.
- 2026-11-12 fix(navigation): Back returns to the previous tab instead of leaving the page. Tabs on the case page, Settings, People & Roles, Workload & Profitability, Calculators and Research now live in the URL as history entries (useUrlTab); Land Records keeps the open service while on My applications and adds a back button to it.

## feat(seo-pages) — 2026-11-13
- 8 prerendered public pages (6 feature pages, FAQ, About) from `apps/web/seo/pages.mjs`; static HTML, no JS, per-page canonical/OG/JSON-LD (WebPage, BreadcrumbList, FAQPage).
- Build writes `404.html`, `sitemap.xml`, `llms.txt` (`node seo/prerender.mjs` after `vite build`; not in the Android build).
- nginx: real 404 for unknown paths, SPA prefixes keep the app shell, trailing slash 301.
- robots.txt allows search and AI bots; landing links all pages.

## feat(seo-guides) — 2026-11-13
- Published: user approved all 5; `draft` removed, linked from index.html. 13 pages prerendered, sitemap 14 URLs. Web suite 204/204.
- 5 source-cited answer guides in `apps/web/seo/pages.mjs`, all `draft: true` (not in build, sitemap or llms.txt) until approved. Tests extend to drafts.

## fix(landing-claims) — 2026-11-13
- Landing states 84 formats, eFiling hand-off, English drafting, data in Mumbai, District/High Court tracking.

## feat(razorpay-billing) — 2026-11-13
- Razorpay replaces Dodo Payments (Dodo never went live). Checkout = Razorpay subscription + `/api/billing/pay/:id` page (Razorpay Checkout, redirect back via `/api/billing/callback`); plan changes only on the signed webhook `/api/billing/webhook` (X-Razorpay-Signature, event id idempotent).
- Migration 0105 (additive, local only): `firms.razorpay_*`, `razorpay_plans` (one Razorpay plan per plan/cycle/advocates/price, created on first purchase).
- Plan change = new subscription from the renewal date; old one cancelled at cycle end once the new one is authorised (no double charge, works with UPI Autopay).
- Kept from the Dodo test run: Solo refused for a practice with members; first charge not logged as a renewal.
- Test keys ignored in production. Billing, admin and privacy text say Razorpay. `DODO_*` env removed.

## fix(razorpay-billing) — 2026-11-13
- Two paid checkouts no longer leave two live subscriptions: the newest wins, the other is cancelled at once (refund from the dashboard); stale retries can't switch the plan back.
- Webhook signature failures log which part is missing (no secret values).

## fix(razorpay-billing) — 2026-11-13 (2)
- Plan change: when the new subscription starts, the replaced one is cancelled at once (safety net if the end-of-cycle cancel didn't take).
- Billing banner tick icon no longer stretches across the row.

## feat(gst-invoices) — 2026-11-13
- Every successful Razorpay subscription charge gets a GST tax invoice from Sirah Digital (DIF/FY/serial, gapless), CGST+SGST in Tamil Nadu else IGST, PDF in DifAi format.
- Owners: Invoices list + PDF on Plan & Billing. Superadmin: GST invoices list in /admin/billing. Migration 0106 (additive).

## fix(engine-court-heading) — 2026-11-18
- New `bare_designation()` in pipelines/_court.py strips a leading "(In) (the) Court of (the)" / "The"; used by s138_complaint and cause_title so headings never read "COURT OF THE THE".

## test-payment (2026-11-18)
- Test code on allow-listed accounts = simulated payment: no Razorpay, plan applied after 10 s, no GST invoice (owner). Brief Packs keep ₹1.
- DEPLOYED 03b159a 2026-11-18 (api only; backup pre-deploy-20261118-114318.dump; rollback image lexdraft-api:prev-20261118-114318).

## formats-page (2026-11-18)
- Sidebar "Formats": the 54 LAWE forms on their own page; view in-app, download blank PDF/Word (web only).
- DEPLOYED e0db362 2026-11-18 (web only; rollback image lexdraft-web:prev-20261118-170725).

## solo-wording (2026-11-18)
- Solo accounts: org section/breadcrumbs "Practice" (Chambers/Firm on those plans); Team Chat hidden without a Munshi seat; Settings wording by plan.

## coming-soon (2026-11-18)
- eFiling, Clause Bank, Matter Intelligence, Title Reports, Mock Arguments marked Coming soon; co-counsel "Send on WhatsApp". Anantha test account switched to Firm (DB, owner request).
- DEPLOYED efaa029 2026-11-18 (web only; rollback lexdraft-web:prev-20261118-172451). Includes solo-wording 71b09e7.

## team-work (2026-11-18)
- Teams-style work assignment: member workload cards, Assign task/case, member picker for tasks, board filters, assignee notifications (+ WhatsApp once a template is approved). Migration 0118 (additive).

## hearing-reminders (2026-11-18)
- Checked eCourts sync on prod (working). Hearing reminders now go to the case lead; day-before WhatsApp once an approved template is set (WHATSAPP_HEARING_TEMPLATE).
- DEPLOYED 25ac53b + 7add287 2026-11-18 (api+web; 0118 applied after backup pre-deploy-20261118-175709.dump; rollback images prev-20261118-175709).

## web-push (2026-11-19)
- Phone notification bar for every in-app notice (web push, VAPID). Settings → Phone notifications. Migration 0119 (additive). Email reminders dropped (owner).
- DEPLOYED e5dd534 2026-11-19 (api+web; 0119 applied after backup pre-deploy-20261119-044726.dump; VAPID keys in prod .env.docker, backup env.docker.pre-vapid-*; rollback images prev-20261119-044726).
- 2026-11-20 feat(draft-loader): while a draft is written the prompt box shows the DifAi "Draft Lines" loader (lines type in, cursor blinks) with the live stage; the "Draft in BNS / BNSS" switch is removed (drafting already follows BNS/BNSS/BSA and maps IPC/CrPC sections); the credits meter takes its place beside Language.

- 2026-11-20 feat(activation-funnel): admin dashboard "Sign-up funnel" — last 8 sign-up weeks (IST): signed up → paid → first draft → active in week 2 → paid again; test/admin/free-launch firms left out. GET /admin/business/funnel (read-only, no migration). Not deployed.
- 2026-11-20 feat(reminders): Remind me on hearings (automatic, or also at a picked time); Reminders card + Set a reminder on the case page; reminders.due job every 5 min; 19:00 "Hearing tomorrow"; Court Diary "remind N days before" now fires (was saved, never sent); Turn-on-notifications banner + bell row; Android app push via FCM (@capacitor/push-notifications, lib/fcm.ts, /notifications/push/native). Migration 0120 (reminders, push_subscriptions.kind), additive.

- 2026-11-24 feat(brief-pack-pricing): Brief Packs ₹119 / ₹285 / ₹615 / ₹1,549 + GST (25 / 60 / 130 / 330 credits), 42–45% margin at full use (was ₹429 / ₹849 / ₹1,699 / ₹4,249, 78–83%). Admin hand-sale default follows the best pack rate: ₹4.69. Prices come from the API, so web needs no change.

- 2026-11-24 feat(brief-pack-pricing): band C — Brief Packs ₹179 / ₹389 / ₹799 / ₹1,899 + GST (25 / 60 / 130 / 330 credits), 53–63% margin at full use, so upgrading always beats topping up. Admin hand-sale default ₹5.75. Fix: a pack order opened at an earlier v5 price and paid after a price change is granted and invoiced at that price (was: money taken, no credits). Prices come from the API; web unchanged. No migration.

- 2026-11-24 fix(missing-details): typing in "Missing details" no longer re-drafts the document; it updates once on "Update document". Typed values survive closing the popup; the filled count and Update button are pinned at the bottom of the popup.
