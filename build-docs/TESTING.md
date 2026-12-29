# Testing
## wireflow-nodes — 2026-12-29
- web workflow-layout.test (15, new): tidy layout puts each step right of the furthest step before it, keeps the main path on one row, stacks branches in output order centred on their step, a join goes right of all its branches and between their rows, unreached steps in a last column, loops survive; top-to-bottom flows are detected for tidying; a new node goes one column right on its output's row and moves down off another node; a rule is trigger → only if → actions in one line; move action earlier/later; icons for every trigger/step; problem marks (no message, unknown template, missing keyword). wireflow.test (v1 map) removed with wireflow.ts.
- Rendered with the live flows, rules and templates in Chromium (Playwright), light and dark: sign-up flow 25 nodes / 26 lines readable at open, student flow, node drawer, "What happens next?" picker, rule (4 nodes) and new rule; click-through: + on a new rule adds an action and opens it, Add node → Wait adds a node, bin deletes it, Tidy up; no console errors.
- web 95 files, 18,613 tests pass; web tsc clean; web build passes.
## sales-wireflow — 2026-12-29
- web wireflow.test (6, new): sources, pipeline and one event per trigger always drawn and wired (sign-up -> New + lead created, payment -> Paid, pipeline -> stage changed, scheduler -> reminders); active rule wired event -> rule -> action (template name on the wire) -> WhatsApp output; switched-off rule and its action / output drawn off; flow wired from its start event, from WhatsApp in for replies, to Send WhatsApp, Move stage / Set temperature loop back; keyword flow from the message event, manual flow from the sales team; every wire has two existing ends, ids unique, no overlapping cards in a column. nav.test: Sales · Wireflow label.
- Rendered with the live rules, flows and templates (8, 4, 25) in Chromium (Playwright), light and dark: 38 nodes, 58 wires, no console errors; screenshots checked.
- web 95 files, 18,604 tests pass; web + api tsc clean; web build passes (WireflowView chunk 13.5 kB).
## sales-pipeline — 2026-12-28
- api sales.integration (36, new) on PGlite: moveStage only writer, forward-only, LOST needs a reason, parallel moves -> one wins (409); rules: conditions, claim once per (rule, ref), parallel fire -> one run, failed action -> ERROR and the user action still succeeds, depth limit 3, inactive rule silent, template with a missing variable refused; scheduled: 24 h / 2 h demo reminders once, no-contact rule once per quiet spell and not at night, reach count; sending: simulated stores only, live text in window / template outside / no template -> failed with reason, opt-out blocks, rule yields to a flow; flows: wait + job, quiet hours hold, wait for reply branches / timeout / unexpected reply, STOP/START, wamid dedupe, new WhatsApp number at night gets the menu at once, stop stage ends runs and Paid starts the paid flow, activation problems list, failed message -> FAILED + notify; sources: sign-up sync, invited member not a lead, demo then sign-up keeps one lead; webhook signature 503/401/200.
- Old suites: nurture.test, nurture.integration, nurture-view.test deleted with the feature. api tsc clean; api unit 121/122 files, 1,410 pass (share-links needs apps/api/.env, unchanged).
- Related integration on PGlite: team-join 5, plan-whatsapp 12, invoice-whatsapp 6, paid-signup-gate 4 pass. signup-flow fails more often than on the live branch (8–9) on PGlite: the background sales sync after a payment shares PGlite's single socket and mixes prepared statements ("bind message supplies N parameters"). With salesHooks mocked, the extra failures go away, and the one left (F4 renewal) passes 3 of 4 runs, the same flakiness as the baseline. Not a code fault: real Postgres (CI) gives each query its own pooled connection.
## signup-code-ux — 2026-12-22
- api phone-otp.integration (8, new) on PGlite 0.6.3: first code arriving after a resend verifies, then all codes of that sign-up are used up; another Google account / email or another number never counts; expired -> otp_expired; one guess counts on every live code, 5 wrong -> both real codes dead (attempts 5,5); a fresh code after typos works; password reset: a late reset code works once, a sign-up code to the same number never resets and is untouched; "Wait 29/30 seconds"; 5 an hour -> "Try again in 10/11 minutes (after h:mm am/pm)", retryAfterSeconds. Wasi stubbed, no real message.
- api team-join.integration AC1b (new): invite email path, slow first code joins after a resend. password-reset 5, signup-flow 21, co-counsel 14, team-join 5 pass.
- web code-wait.test (7, new): 2-3 minute note, expiry countdown, Resend disabled until resendAfterSeconds then enabled, expired -> Resend enabled, Sending…; both code screens use it; Start not disabled by Terms, hint + focus id. terms-consent.test updated (Start enabled). web 86 files: all pass except court-outbox.test, flaky and untouched (passes 2 of 3 runs alone). api + web tsc clean, eslint no errors on changed files.
## whatsapp-nurture owner gate — 2026-12-17
- api nurture.integration (17, was 15) on PGlite: earlier tests now run with approval given; new: before approval the job joins and sends nobody and Start / Start again / send return 409; approval refused before a test; Send test gives a wa.me link to the typed number (normalised) with sample name, nothing via Wasi; Test via Wasi refused without a template, then sends the template to that number only; bad number refused; number + last test saved; approve saves who/when, un-approve clears it; audit rows. Pass. Dummy number in tests, not the owner's.
- web nurture-view.test (9, was 7): not approved -> banner with the two steps, Start and send buttons off, 4 switches; approved -> no banner, Messages has the saved test number and Send test. Pass.
- Full suites: api 1,383 pass (share-links needs apps/api/.env + DB on 5433, same as before); web 81 files, 18,278 pass; api + web tsc clean.
## 35 guides published — 2026-12-17
- Final review of all 35 (seven reviewers, one per batch, brief REVIEWER.md): every review note settled from sources opened today or the page changed; 35 APPROVE, 0 HOLD. Reports: scratchpad blog/reports/review-*.md (copied to LEXDRAFT/DifAi-guides-for-advocate-review-2026-12-17/working-files/reports/).
- Spot checks by hand: the 9 Sep 2026 curative order (Medico Legal Society v. Bar of Indian Lawyers), MITC Rolling Mills (2025 INSC 1300) paras 17 and 19, John Mathew (2026 INSC 1020) PDF on sci.gov.in.
- Rule check 35 drafts, 0 problems; 121 source and judgment links all 200; web 18504/18504 on the deploy branch.
- Live: 35/35 pages 200, canonical difai.in, in sitemap (1268), no noindex; IndexNow 1268 -> 200.

## whatsapp-nurture — 2026-12-16
- api lib/nurture.test (15): profile/track/segment from onboarding answers, segment wording replaces "all" per day, turned-off steps skipped, due step = latest come and after the last done (no burst on a late start), round closes after last step or 10 days, placeholders + unknown ones caught, wa.me encoding, 10:00-19:00 IST window, IST day start. Pass.
- web nurture-view.test (7): Send today splits by-hand from automatic with the reason, auto-enrol-off warning, Messages by stage with template + Copy for Meta, Leads day chips, 3 settings switches, {name} -> {{name}}, no colour tokens on any tab. Pass. nav.test: the new menu item has a route. Pass.
- api nurture.integration (15) on PGlite 0.6.3 (Postgres 17 + pgvector, local socket; no Docker/Postgres on this PC): who joins (new owner yes; old, unverified, invited no), auto-enrol off, no template -> Send today, template + opt-in + window -> one Wasi send with name/firm/link and never twice, no opt-in -> by hand unless the rule is off, 21:00 IST nothing sent, Wasi failure kept and not retried, by hand records + wa.me link + 409 twice + resend, dashboard auto refuses without opt-in, paying -> paid track + conversion, students' track, STOP consent + restart round 2, late start sends latest step + round completes, message validation, sign-up box saves whatsapp_updates consent only when ticked. Pass. 0132 applied twice in a fresh schema: OK (18 messages).
- Related integration on PGlite: team-join, password-reset, plan-whatsapp, invoice-whatsapp, superadmin-team pass; signup-flow 16/21 (the same 5 fail on unchanged main on PGlite: its socket mixes parallel connections' prepared statements, not a code fault).
- Regression: api unit 115/116 files, 1,383 tests pass (share-links.test needs apps/api/.env + local DB on 5433, absent in the worktree; unrelated). web 81/81 files, 18,276 tests pass. api + web tsc clean.

## contract-review empty answer + typed party — 2026-12-07
- api review-empty-answer-party.test (25): empty then good -> completed (2 calls); empty twice -> plain message, no JSON/LLM words; refusal not retried; max_tokens / garbled messages; PERSPECTIVE accepts presets, Disclosing Party, Sri Ram & Co. (Lessor), Franchisee/Owner, Tamil name; rejects short, >60, newline, JSON, <script>, leading '-'; trims; prompt reviews for the typed party. Fail found: Tamil name rejected (vowel signs are \p{M}) -> rule fixed in API + web. Pass.
- web contract-review-party.test (10) pass. Regression: review-provider, reviews.service, review-pages (21) + api src/lib (346) pass; api + web tsc clean.

## ecourts-sync last-listed fix — 2026-12-07
- api case-sync-listing.test (14): listingDate next/last-listed/history fallback, 0000-00-00, disposed; patch sets today from last-listed, keeps advocate date when eCourts has none or only a past date, 0000 never reaches the column, disposed clears; hearing rows: today row beside last hearing, no duplicate day, future = upcoming, disposed adds none. Pass.
- Regression: ecourts-sync-runs (5) + ecourts-link.service (12) pass; api + web tsc clean. No web tests cover the eCourts screens / new-case modal (type-checked only).

## SEO/AEO Phase 3 baseline (week 0) — 2026-12-07
- Site audit: 1,275/1,275 sitemap URLs OK (25-URL sample 200); Googlebot/bingbot/GPTBot/PerplexityBot/ClaudeBot get 200; canonical, robots index, JSON-LD on every page checked; old domain 301; IndexNow key 200.
- Web-search proxy (US index): DifAi named in 0/8 queries; site: 0 pages; brand query not found. Not representative of Google (see logs).
- nginx logs 23 Nov-7 Dec (aggregate only): Googlebot 2,673 req/1,189 paths; bingbot 71/25; OAI-SearchBot 688/607; GPTBot 1,363/1,328; ChatGPT-User 44/13; PerplexityBot 71/32; ClaudeBot 7/7; Claude-User 21/11; meta-externalagent 3,131/1,308. Referrals: google.com 355 (1 → 194/day peak 4 Dec → 13 on 7 Dec), chatgpt.com 2, gemini 1. Top Google landings: amendment-petition-format 13, transfer-petition-format 10, petition-to-recall-warrant-format 8.
- P3-0 schema test: `seo.test.mjs` "P3-0 brand schema" (DifAi stays the Organization + title; parentOrganization = Sirah Digital @id/url): pass. Full seo suite 16,950 pass, exit 0.
- P3-9/P3-10 drafts (ai-tools-for-advocates-india, difai-vs-vakeelpro, difai-vs-ecourtsindia) added to the P2-C compare rules (sourced, dated, fair section, no disparagement, DifAi claims guard) + CTR rules: seo suite 16,989 pass, exit 0. First run failed on 3 descriptions over 155 chars; shortened.
- Full web suite after P3-0: 7 files failed in this worktree — 6 from a stale node_modules (fake-indexeddb missing; fixed by pnpm install) and password-rule.test.ts comparing CRLF text (fixed in d7bfbe6). Re-run: 78/78 files, 17,389 tests, exit 0.
- AI-engine prompts (ChatGPT/Perplexity/Gemini/AI Mode): week 0 not yet run (owner, kit in LEXDRAFT/sales/aeo-phase3/aeo-prompts.md).

## admin-v3 B1 team — 2026-12-04
- api superadmin-team.integration (real PG, 12): requireSuperadmin lets an active superadmin through; revoke bites at once on the same token; a change made elsewhere bites after the 60 s cache; suspended → 403; DB error → 503 (never the claim); list = active superadmins; new login made in the granter's firm, audited with the user id, password not in the audit; weak password 422, taken login id 409; promote existing account / unknown email 404; self-revoke 400; last superadmin 400; non-superadmin 404; Users page edit/suspend/delete use the same guards. Pass.
- web team-view.test (list, You tag, MFA Off bold, Remove disabled for self and for the last admin, no colour tokens) + nav.test (Team has a route). Pass.
- Regression: api unit 113 files pass; integration signup-flow, team-join, password-reset, solo-munshi, custom-plan, firm360, audit-append-only pass. api + web tsc clean.
- Screenshot check (owner OK 2026-12-04, temporary LOCAL superadmin in its own firm, deleted after): Team, Add dialog (weak-password message), Error log, phone menu at 1536×728 and 375×812, light + dark. Black and white throughout; error log 5xx rows bold + ink edge. FOUND + FIXED: on a 728 px window the active menu item (Team) sat below the fold → admin sidebar scrolls the active item into view (as the app sidebar does). Console: only pre-existing items (403 from app-side prefetch for the planless temp firm; duplicate-key warning in BusinessOverview).
## admin-v3 A1 shell — 2026-12-04
- api audit-redact.test (passwords/OTP/PAN/tokens redacted at any depth; look-alike keys and counts kept). Pass.
- api admin-uuid-params.test (11 admin routes with a non-uuid id → 400 "Invalid id"; free-plan :key untouched). Pass.
- api audit-append-only.integration (real PG, 0130): UPDATE, TRUNCATE, DELETE of a live or no-deadline row refused; DPDP purge deletes expired rows only; write() stores redacted payloads. Pass.
- web admin nav.test (4 groups, every item has a <Route>, unique ids, Group · Page labels). Pass.
- Regression: integration ai-spend-guard, custom-plan, dpdp, firm360, land-records-gate, per-user-usage pass; migrations: apply pass, idempotency fails at 0042_case_kind (pre-existing, same on main); 0130 re-runs cleanly. api + web tsc clean.
- Screenshot check: done with B1 (see above).
## coming-soon-open — 2026-12-03
- coming-soon-flag.integration (real PG): listed owner + teammate in the same firm marked, other firm not. Pass.
- web coming-soon.test (nav: no SOON by default, SOON when marked, AI badges kept) + coming-soon-page.test (real page vs parked page). Pass.
- Regression: api unit 1333 pass; auth + signup-flow integration pass; web all pass except pre-existing password-rule and env-only share-link. tsc clean.
## Court Mode — final Android device pass (Samsung SM-E075F) — 2026-12-02
- Same safe setup as the first pass (local test API without jobs, made-up firm/cases, adb reverse, test-only settings not committed). Added a made-up task + draft.
- PASS: sign-in → saved 2 cases; suggested paper on today's hearing ("Written submissions · Draft now", greyed offline).
- PASS offline: note, task Done, draft edit (Edit → type → Save edit), Ask AI later — bar "3 changes waiting to send"; AI request "Draft it when you have signal", Draft now disabled.
- PASS reconnect: server shows the offline note exactly once, task moved to done, draft text "… Edited offline in court."; AI request "Ready to draft" → Draft now opened the Draft page with the request filled in and the case attached; nothing ran, no credit used.
- FOUND + FIXED (5c… this commit): (1) "Waiting to send" list didn't refresh after sending → Court Mode queries refresh on any outbox change; (2) task kept its Done button after an offline Done → shows "Done · waiting to send"; (3) draft edit area had no visible frame. Re-checked on the phone: list clears by itself after reconnect, sent notes appear, frame visible.
- NOT device-tested: formats offline (the drafting engine isn't running locally; covered by unit tests, to check on live), photo/voice upload (needs a camera pick on the phone), self-update (needs the live deploy).
## court-mode-ai-queue — 2026-12-02
- court-ai-requests.test.ts (5): request kept/counted/removed; never deleted by the nightly cleanup (cleanup fixed to keep ai-request records); Draft page state = case context + request; suggested paper from hearing purpose; filled-in request text. Pass.
- Regression: web suite all pass except pre-existing password-rule. vite build OK.
## court-mode-draft-edit — 2026-12-02
- Web (court-outbox.test.ts +3): edit sent with its starting version, saved draft then carries the server's new version; 2nd offline edit of the same draft replaces the waiting one (no false clash); changed meanwhile → "clash" with their version kept, Keep mine re-sends without the base, Keep theirs drops mine and shows theirs. API drafts-clash.test.ts (1). Pass.
- End-to-end on the local test API (made-up account): edit from current version 200; offline edit from the old version 409 draft_changed with their version returned; draft on the server unchanged.
- Regression: web suite all pass except pre-existing password-rule. API tsc clean.
## court-mode-outbox — 2026-12-02
- API idempotency.test.ts (5): first runs, retry with same key replays (no second create); other user's same key is separate; retry while running → 409; failed request frees the key; no key/GET/bad key. Pass.
- Real Postgres (local DB, migration 0127 applied LOCALLY only): same note POSTed twice with one key → 2nd answer `Idempotent-Replay: true`, exactly 1 note.
- Web court-outbox.test.ts (9): note + reminder sent oldest first with keys; signal drops mid-way → rest kept, retry reuses keys; refused → "failed" with reason, Try again / Delete; next date = hearing (+ note), status from date at send; task done = move to Done; photo = document + fresh upload link + PUT + finalize, then removed from the phone; nightly cleanup keeps unsent writes and waiting photos; bar shows waiting/sent counts; sign-out warning wording. Pass.
- Fixed during regression: sign-out now asked useConfirm → crashed outside ConfirmProvider (play-sign-in-only.test). Added useConfirmOrNative (falls back to the browser confirm). Web suite: all pass except pre-existing password-rule.
- NOT yet: device run of the outbox (write offline on the phone → reconnect → sent) — with the final device pass before launch.
## court-mode-reference (formats) + app-install (resume) — 2026-12-02
- API format-files.test.ts (5): Word+PDF for a form; many phones at once = one engine build + one conversion; rebuilt after 24 h; unknown → 404, needs facts → 409 without conversion; failed conversion not cached. Pass.
- Web court-formats.test.ts (4): all formats kept, second run fetches none, removed forms dropped; offline open (Word + PDF + list) from the phone, unsaved one says so; online unsaved → shared copy, kept; nightly case cleanup never removes formats (fixed cleanup: files of no case were removable). app-update.test.ts +1: apply on return after 30 min, not under 30, not with typed text. All pass.
- Regression: web suite all pass except pre-existing password-rule. share-link.test failed only while a copied local apps/web/.env (VITE_API_URL=localhost) was present; removed → passes (env-dependent test, not a code regression).
## Court Mode — Android device test (Samsung SM-E075F, Android 17) — 2026-12-02
- Setup: debug APK on the phone; local test API on this computer WITHOUT background jobs (WhatsApp → console, AI/payment keys blank), local DB only, made-up firm "Court Mode Test Chambers" + 2 made-up cases (TEST-1, TEST-2), linked over USB (adb reverse). Test-only mixed-content/cleartext settings used for the build, NOT committed. No real account or client data used.
- PASS: fresh install + airplane mode → app opens from its own files; "You're offline" popup; Open settings → phone Connections settings (2nd tap; 1st landed during the popup's open animation).
- PASS: sign-in → cases saved by themselves on reconnect ("Ready for court · 2 cases"); case with fake CNR "Partly saved" (eCourts lookup fails — expected).
- PASS: full restart with no connection at all → Court Mode lists saved cases; case page opens; saved PDF opens in the shared viewer with zoom; IPC 420 → BNS 318(4) offline.
- PASS: encryption — SQLite file header is scrambled (SQLCipher on, not "SQLite format 3"); case name/notes/document text found 0 times in the database or saved document files.
- BUG FOUND + FIXED: offline the board said "Nothing saved yet" (runPrepare returned before reading the last save time). Fix: read the status first, then stop if offline. Regression test added (court-prepare 10/10); re-checked on the phone: "Ready for court · 2 cases · saved 12:36 pm".
- Noted, not a Court Mode bug: a case with both a next-hearing date and a hearing row shows two lines for the same day (server materialises cases.next_hearing as a hearing).
- NOT tested yet: self-update from the server (needs the new web version deployed — test on this phone before the Play release); SQLCipher key survival across app update.
## court-mode-calculators — 2026-12-02
- New: court-calculators.test.ts (7): s.138 ladder and a Limitation Act article identical to the API calculator; court fee identical to the API service; bad input → the API's wording; /app/calculators and /app/limitation open offline; remembered plan features are per user; a calculator run offline opens no popup while a real save does. All pass. API limitations.calculator.test.ts 22/22 (unchanged).
- Build: rules + state tables in one lazy chunk (82.6 kB, 15.8 kB gzip).
- Regression: web suite all pass except the pre-existing password-rule failure.
## court-mode-reference — 2026-12-02
- New: court-acts.test.ts (7) on the real Act JSON: BNS 103 by number; "cheating" → 318, heading matches first; empty/nonsense search; IPC 420 → BNS 318(4); CrPC 438 → BNSS 482; curated map note merged without duplicate (IPC 76 → BNS 14); unknown number → none. All pass.
- Build: bns/bnss/bsa/mediation/sanhita-map ship as hashed assets listed in app-version.json (inside the APK; saved by the website service worker).
- Regression: web suite 17,335 pass; 1 pre-existing fail (password-rule).
## court-mode-reader — 2026-12-02
- New: court-reader.test.ts (7): board groups (today by time, tomorrow, limitation week, kept; each case once); search by party, CNR, note, document name; status line; offline gate (Court Mode pages open, others "needs internet", app home → Court Mode, online unchanged); shared FileView (iframe where the browser has a PDF viewer, drawn pages on Android, img for photos); "Save this too" for a skipped document and an older order; "Keep for court" on/off updates case-meta. All pass.
- Regression: web suite 17,328 pass; 1 pre-existing fail (password-rule). tsc clean. vite build OK (CourtModeView chunk).
- NOT yet run: visual check of the screens in a browser and on the phone (needs a signed-in local run) — owed before launch.
## court-mode-prepare — 2026-12-02
- New: court-prepare.test.ts (9): case selection = mine+unassigned today/tomorrow + limitation 0–7 days + kept (exactly 5 of 9); file priority (always-keep, pleadings, others, review copies; drafts/file-less skipped); limits (50 MB case, too-big, Wi-Fi-only > 10 MB, saved skipped); full run against the real browser store (latest order PDF only, Word saved as preview PDF, other case's files untouched, drafts/notes/tasks saved, case-meta written); second run fetches no file; eCourts down → partial; signal drop → stops; case 404 → removed; auto-run timing (new day / 2 h). API daily-brief.test.ts: nudge only on hearing days (+1), 3 expectations updated for the new sentence (intended text change). All pass.
- Fixed in test (test was wrong): a file waiting for Wi-Fi uses none of the case limit, so the next 40 MB file still fits; "too big" case now uses 60 MB.
- Regression: web suite 17,321 pass; 1 pre-existing fail (password-rule). tsc clean.
## court-mode-store — 2026-12-02
- New: court-store.test.ts (17). The same 6 contract tests run on BOTH backends — SQLite (real SQLite via node:sqlite, the SQL the app runs) and IndexedDB (fake-indexeddb): save/read records + documents; list by kind/case; no readable case text in storage; nightly cleanup keeps today/tomorrow/kept/limitation-week + outbox, drops finished cases and files only they used; another user starts empty; clearAll empties and stays usable. Plus: sign-out (auth store clear) wipes via the subscription; cleanup rule across month/year end and limitation window; tampered SQLite document file never shown. All pass (SQLite tests skip on Node < 22).
- Regression: web suite 17,312 pass; 1 pre-existing fail (password-rule). tsc clean (fixed TS 5.7 typed-array BufferSource errors in crypto.ts / store-native.ts found by tsc). Android: vite build --mode mobile + cap sync + assembleDebug BUILD SUCCESSFUL with @capacitor-community/sqlite (debug APK 20.9 MB).
## court-mode-connectivity — 2026-12-02
- New: connectivity.test.ts (13: offline on first failed check; one good check doesn't switch back; two 10 s apart do; failure resets; popup once per spell; reopens on internet-only action; a write tried offline reopens it; never online; Open settings only in Android 2.5+ app; healthy/no-answer probe; captive portal = offline; 5 s abort signal; bar text), connectivity-api.test.ts (4: read waiting 5 s → check; quick answer no; AI never counts; no answer → check). All pass.
- Regression: web suite 17,295 pass; 1 pre-existing fail (password-rule, same on origin/main). tsc clean. Android: cap sync + gradle compileDebugJavaWithJavac BUILD SUCCESSFUL (NetworkSettingsPlugin compiles). Device test of the popup button still owed.
## court-mode-app-install — 2026-12-02
- New: court-mode-sw.test.ts (10: install precache, offline → saved app, 5 s lag → saved app, 5xx → saved app, online = live, version swap keeps previous one round, failed download retries, assets saved-first, /api + landing + SEO + POST untouched, push still shows), app-update.test.ts (10: path-traversal guard, forward-only, full download index.html last, interrupted download cleaned, offline quiet, apply once, no downgrade after Play install, keep only after clean boot, crashed version not kept, website no-op), origin.test.ts (2), app-version.test.mjs (2), stale-chunk offline case (1). All pass.
- Real build: `vite build --mode mobile` → app-version.json lists 176 files incl. index.html, 0 missing, dist 6.8 MB. Fixed during build check: index.html was missing (Vite adds it after generateBundle) → manifest now written in writeBundle.
- Regression: web suite 17,277 pass; 1 fail = password-rule "same rule text as the API", fails on untouched origin/main too (pre-existing, not this change).
- NOT yet run: Android device test (no phone/emulator on 2026-12-02) — fresh install + airplane mode, self-update + rollback. Owed before the Play release.
## Land saved copies (features/land-saved-copies.md) — 2026-12-02
- `services/__tests__/land-saved-copies.integration.test.ts` 6/6 on local PG16 (AC1 keep/find/replace, AC2 list + label search + PDF, AC3 other firm blocked, AC4 delete removes row + stored PDF, AC5 normalisation, AC6 applications / "no records" not kept).
- Test fixed (not the code): AC5 first expected the land key to differ by service; the key leaves service out on purpose (service is its own column in the unique index). Moved to a real `find()` for another service → null.
- Web `land-saved-copies.test.tsx` 4/4 (list with date + Open, empty state, saved view stamped and never "fetched live", live result unchanged).
- Regression: land gate integration 5/5, land-worker + land-access 21/21, TN fixture flow e2e 14 passed / 1 skipped (+ check that the session returns the land fields as sent), land-access-gate web 4/4; api + web tsc clean; eslint clean on changed web files.
- Not run: live fetch through the app (eservices.tn.gov.in unreachable from this PC all day).

## Land worker (features/land-worker.md) — 2026-12-02
- `services/__tests__/land-worker.test.ts` 16/16: AC4 secret (none/wrong → 401, short secret refused, only the 11 listed calls, /health), AC5 values + error status/code through the worker (404 expired, OTP_REJECTED, internal text hidden, PDF byte-for-byte), AC1 dead worker / hung worker / missing secret → 503 LAND_WORKER_UNAVAILABLE, AC6 logs carry fn/ms/outcome and no mobile number or OTP, search cap.
- Regression: land-access 5/5; TN fixture flow e2e 14 passed / 1 skipped (skip is in the file); api tsc clean; full api vitest 1306 passed — 1 file (share-links) needs a local DB .env, fails the same without this change.
- Real worker process: refuses to start without the secret (exit 1). Live read-only probe through it: eservices.tn.gov.in did not answer (curl to it timed out while tn.gov.in answered) → worker returned 502 and logged `outcome: portal_down`, no personal data in the log.

## SEO/AEO Mediation Act, 2023 section pages (57 drafts) — 2026-12-01
- Gazette 2023/248775 (reachable; India Code and legislative.gov.in block automated fetches — owner asked to download Limitation Act, CPC, Constitution, and current RERA/IBC/CPA copies). 57/57 sections, 0 invalid.
- Fixed: last section's heading absorbed the Schedule's margin notes (headings now keep their first sentence; no BNS/BNSS/BSA heading affected). Generator supports Acts with no predecessor (old: null), drops "(Mediation Act)" echo, adds a staged-commencement note.
- IBC 2016 / CPA 2019 Gazette texts NOT used: amended since; need current official copies.
- vitest seo: all pass (exit 0).

## SEO/AEO S3 BSA section pages (170 drafts) — 2026-12-01
- Gazette 2023/250882. 170/170 sections, 0 invalid; 149 with a confirmed old Evidence Act number. BPR&D BSA table has columns new|old|subject (added --cmp-layout old-subject); subject accepted on similarity >0.6 OR >=60% of its words in the heading (wrapped subjects). Random sample of 30 mappings eye-checked: all correct.
- Fixed: s.170 ran into THE SCHEDULE (stop now also matches a single "THE SCHEDULE"); "Cross-/examination" lost its hyphen (cross, counter added). Rebuild changed 3 BNSS sections (new confirmed CrPC numbers 109=104, 170=151, 292=265D — correct); BNS unchanged.
- vitest seo: 15336 passed (exit 0).

## SEO/AEO S2 BNSS section pages (531 drafts) — 2026-12-01
- extract_act.py (no Schedule) reuses the BNS Gazette reader. Source: egazette 2023/250884 (byte-identical to the BNSS PDF used for the Schedule). 531/531 sections, 0 invalid; 422 with a confirmed old CrPC number (crpc table, sanhita-map, BPR&D rows whose subject matches the heading).
- Fixed: s.531 ran into the Schedules (reader now stops at "THE FIRST SCHEDULE"); old sections split over several new sub-sections got the last label ("154 -> 173(4)"), now no label; old sub-sections kept ("156(3)") and collapsed when the whole section is known.
- sections.mjs generalised (per-Act config); library pages filter by act. Sample of 22 mappings eye-checked: correct.
- New seo.test guards for BNSS data. vitest seo: all pass.

## SEO/AEO S1 BNS remaining 208 sections (drafts) + data fixes — 2026-12-01
- All 209 remaining Schedule rows hand-checked vs Gazette pages 169-189 (new: 173, 175, 176, 177, 180, 187): all match. Every Schedule row of the BNS is now eye-checked.
- Data bugs found and fixed: (1) old-IPC parser took the BNS's own number ("Section 178 of BNS merges ..."); (2) handbook map has copy errors (s.80 dowry death -> 354D, s.81 -> 509: repeated footnotes) — handbook numbers now kept only when the BPR&D correspondence table (Act numbering, verified 102/149 subject matches) agrees; heading-matched correspondence rows added. 257/358 sections now have a confirmed old IPC number (was 310 incl. unconfirmed); (3) margin citations in headings ("28 of 1961") and the Gazette signature block in s.358's heading; (4) signing officer line at the end of s.358's text; (5) "one-/fourth" joined as "onefourth" (10 sections).
- New seo.test guards for each of these. vitest seo: 6003 passed.

## SEO/AEO S1 BNS batch 3 (50 drafts, ss.50-166 offences) — 2026-12-01
- All 59 Schedule rows hand-checked vs Gazette pages 158-169: all match (incl. s.56 public-servant sub-row at the top of p.159).
- vitest seo: 4083 passed.

## SEO/AEO S1 BNS batch 2 (50 drafts) — 2026-12-01
- All 76 Schedule rows hand-checked vs Gazette page images (158, 160-168, 171-172, 174, 181-182, 185, 188-189): all match.
- CTR fixes: s.2 description padded to >=120; one-line sections (s.114) get a "where to read on" sentence to reach 40 words.
- Sitemap test matched draft slugs as substrings (section-223-bns inside private-complaint-section-223-bnss): now matches whole URLs.
- vitest seo: 3433 passed. Planned release ~2026-12-08.

## drafting-quality: offence table matches the Gazette — 2026-12-01 (owner: "fix the offence table")
- apps/api/src/data/offence-kb.json corrected against the BNSS First Schedule (page images): 75 non-bailable + Court of Session; 117(2) bailable + any Magistrate; 137 bailable; 308 extortion non-bailable; 340(2) cognizable + bailable + MFC; 351(2) non-cognizable (State notifications flagged); 336 bailable -> conditional.
- New src/lib/__tests__/offence-kb-gazette.test.ts: every BNS entry's cognizable/bailable vs the main Schedule row in apps/web/seo/statutes/bns.json (77 checks). It found 308, which the first cross-check had missed.
- validate-offence-kb: 0 errors (6 pre-existing warnings). API unit suite: 1290 passed; share-links.test.ts needs a local DB .env (fails identically without this change).

## SEO/AEO S1 BNS section pages pilot (50 drafts) — 2026-12-01
- Extractor validators: 358/358 sections, 465 Schedule rows, 0 held after overrides, 0 fatal.
- Hand check: all 121 First Schedule rows on the 50 pilot pages compared with Gazette page images (pages 159-189) — all match.
- Cross-check vs apps/api offence-kb.json: 29 agree; disagreements resolved by the Gazette in the extraction's favour. FOUND: offence-kb has wrong classifications — 75(2) sexual harassment is NON-bailable (kb: bailable), 117(2) grievous hurt is BAILABLE (kb: non-bailable), 137(2) kidnapping is BAILABLE (kb: non-bailable). Reported to owner; kb not changed in this commit.
- Bugs caught by validators/visual check and fixed: lost row 49 (top cut-off), merged sub-rows (gap threshold 14→11pt), page-top sub-rows glued to previous row, digits deleted by the column-number filter ("Imprisonment for years"), header "[Part II—" in text.
- vitest seo: 2778 passed. Desktop/phone screenshots: no page overflow.

## SEO/AEO guides batch 6 (10) as drafts — 2026-12-01
- civil: revision vs appeal, O.XXXVII, O.XLVII, transfer (s.24 CPC; BNSS 446/447/448 = old 406/407/408, writer corrected my brief from Gazette text), O.VIII set-off/counter-claim; s.106 TPA, cancellation of bail, s.63 BSA, examination of witnesses (BSA 140-168), writs (Art. 226).
- vitest seo: 2320 passed. Preview + POINTS-TO-CHECK in LEXDRAFT/sales/guides6-preview.

## SEO/AEO guides batch 5 (10) as drafts — 2026-12-01
- civil: stages of a suit, O.IX R.9, O.XXII, O.XXI execution, vakalatnama; criminal: s.223, s.359, custody, plea bargaining, s.193 BNSS. BNSS numbers checked against Gazette text; writer corrected my brief on s.293 (half / one-fourth of minimum).
- vitest seo: 2170 passed. Preview + POINTS-TO-CHECK in LEXDRAFT/sales/guides5-preview.

## drafting-quality: 13B second motion six months from presentation — 2026-12-01
- Bug (found writing the public second-motion page): six months counted from the first-motion ORDER date; s.13B(2) counts from PRESENTATION. Both limits now use presentation (order date only as fallback).
- New tests: presented 1 Jan / order 15 Feb / motion 2 Jul builds without waiver; motion 20 Jun refused. Full engine suite: 2218 passed.

## SEO/AEO format batch 6 (10) as drafts — 2026-12-01
- mutual consent first/second motion, certified copy, affidavit of service, O.XXXIX R.2A, dispense with appearance (s.355/228 BNSS), recall of warrant (s.72(2)), bail bond, surety affidavit, memo of appearance. Sections checked against Acts + engine templates.
- vitest seo: 2020 passed. Preview + POINTS-TO-CHECK in LEXDRAFT/sales/formats6-preview.

## SEO/AEO P2-D High Court pages (4) as drafts — 2026-12-01
- Read-only on prod (raw eCourts client, no DB write): HC list has all 6 planned courts; benches read; real case history fetched for KAHC010054082023, KLHC010849332022, APHC010067752022 (+3 Madras earlier). Delhi/Bombay: no public CNR found, so held.
- vitest seo: 1900 passed. Preview + POINTS-TO-CHECK in LEXDRAFT/sales/hc-pages-preview.

## SEO/AEO guides batch 4 (10) as drafts — 2026-12-01
- 10 guides (O.VII R.11, res judicata, O.VI R.17, O.XXXIX R.1-2, s.12A CCA, s.35 BNSS, s.187 BNSS, s.143A NI Act, discharge vs acquittal, DV Act reliefs); every section checked against the Act.
- Free-trial guard caught "14-day rule in Rule 18" in a description: reworded the page (guard kept). Then description 161 chars: shortened.
- vitest seo: 1810 passed. Preview + POINTS-TO-CHECK in LEXDRAFT/sales/guides4-preview.

## drafting-quality: MACT s.150 / s.166(3) stay + court-affidavit jurat — 2026-12-01
- test_b_v2_checklists: item13 now expects "147 and 150" (old assertion pinned pre-2022 law; law changed, not the feature); new tests for a 2021 accident (old s.149) and for the s.166(3) stay note.
- test_drafting_quality_forms: court affidavit carries the jurat with the attestor after BEFORE ME.
- Goldens regenerated: mact_claim_death (3 intended lines), affidavit (one blank line).
- Full engine suite: 2216 passed. vitest seo: 1710 passed.

## drafting-quality: lease clause 12 TN-only — 2026-12-01
- tests/service/test_deed_quality.py: Chennai lease keeps TN Act clause; Bengaluru and no-State place get the neutral clause.
- Two test mistakes fixed (not the feature): clause numbers are renumbered at render, and `place` is required (blank = 422).
- Full engine suite: 2213 passed.

## SEO/AEO guides batch 3 (10) published — 2026-11-30 (owner: "publish all", no pre-skim)
- 10 guides: ex parte decree (O.IX R.13), adverse possession, s.17 Registration Act, caveat s.148A, succession vs legal heir cert., bailable vs non-bailable, s.528 BNSS, maintenance s.144 BNSS, 13B divorce, consumer pecuniary limits.
- Every section/Article checked against the statute text; unverifiable points removed (s.145(1) "father or mother" venue, s.145(2) 3-month set-aside). BNSS 144(1)(b) confirmed "child" (no "minor"); live maintenance-petition-format row + FAQ corrected.
- vitest seo: 1710 passed.

## drafting-quality: deed stamp notes State-neutral (owner: "yes proceed") — 2026-11-30
- 8 docx (9 doc types) patched in place; 9 goldens updated to the new wording.
- New tests in test_law_slip_fixes_20261130.py: no deed note says "as applicable in Tamil Nadu"; property deeds name the property's State; partnership/POA name the State of execution.
- Full engine suite: 2210 passed.

## drafting-quality: 3 law slips found via the format pages (owner: "fix the engine") — 2026-11-30
- New tests/documents/test_law_slip_fixes_20261130.py (3 tests, one per slip) + goldens updated (indigent_application, summary_suit, dissolution_deed) + test_b2_checklists assertion moved to R.5(c).
- Engine full suite: 2207 passed.

## SEO/AEO format batch 5 + guides batch 2 published — 2026-11-30
- `draft` removed from 20 pages; linked from index.html.

## SEO/AEO P2-G guides batch 2 (drafts) — 2026-11-30
- 10 guides merged as drafts; code-table rows spot-checked by hand (IPC/CrPC/IEA key rows); seo all pass; web 1764/1765 (only the pre-existing password-rule mirror test).

## SEO/AEO P2-J layout (desktop width, phones, libraries) — 2026-11-30
- New P2-J tests: 1180px wrap + 2-column grid >=1000px + rail hidden on phones + viewport meta; every table wrapped in a scroll box (all pages); every "On this page" link hits a real unique h2 id; related list <= 10 and includes both libraries; /legal-formats and /legal-guides list every published format/guide, are in the top menu and the static landing.
- One failure found: /legal-guides description 156 chars; fixed the copy (rule unchanged).
- Playwright check at 1440x900 and 390x844 (compare, bail format, library): 0 px horizontal overflow; screenshots reviewed.
- seo all pass; web suite below.

## SEO/AEO P2-H format batch 5 (drafts) — 2026-11-30
- 10 format drafts merged; seo all pass; web 1401/1402 (only the pre-existing password-rule mirror test).

## SEO/AEO P2-H format batch 4 published (owner: "publish all") — 2026-11-30
- `draft` removed from the 10; linked from index.html.

## SEO/AEO P2-H format batch 4 (drafts) — 2026-11-30
- 10 format drafts merged; seo all pass; web 1281/1282 (only the pre-existing password-rule mirror test).

## SEO/AEO P2-H format batch 3 published (owner: "publish all") — 2026-11-30
- `draft` removed from the 10; linked from index.html. Web 1181/1182 (only the pre-existing password-rule mirror test).

## SEO/AEO P2-H format batch 3 (drafts) — 2026-11-30
- 10 format drafts merged; seo all pass; web 1161/1162 (only the pre-existing password-rule mirror test).

## SEO/AEO P2-H format batch 2 published (owner: "publish all") — 2026-11-30
- `draft` removed from the 10; linked from index.html. Web 1061/1062 (only the pre-existing password-rule mirror test).

## SEO/AEO P2-H format batch 2 (drafts) — 2026-11-30
- 10 format drafts merged. Failure found: AC13 old-plan-name guard (Partners) fired on the partnership deed's parties. Root cause: the plan-name check read legal text where "Partners" is a legal term. Fix: plan names checked on non-legal pages only; the GST-included check still reads every page.
- seo all pass; web 1041/1042 (only the pre-existing password-rule mirror test).

## SEO/AEO P2-G limitation guides published (owner: "publish all") — 2026-11-30
- `draft` removed from the 10 guides; linked from index.html. Web 941/942 (only the pre-existing password-rule mirror test).

## SEO/AEO P2-G limitation guides batch 1 (drafts) — 2026-11-30
- 10 guides merged as drafts; seo 617/617 (existing guide rules: lengths, sources India Code, Last-checked note, links); web 921/922 (only the pre-existing password-rule mirror test). Criminal appeal table checked by hand against Arts. 114-115.

## SEO/AEO P2-C comparison pages published (owner: "publish all") — 2026-11-30
- `draft` removed from the 4 compare pages; linked from index.html. Web 821/822 (only the pre-existing password-rule mirror test).

## SEO/AEO Phase 2 — comparison pages (P2-C, drafts) — 2026-11-30
- New P2-C tests (each page): kind compare, DifAi named in the answer, sources https + checked-on note rendered, fair "When to choose" section, no disparaging words, DifAi's own column/row/list claims nothing unbacked (research, Supreme Court, tribunal, trial, e-filing); helper test proves the guard still sees DifAi cells.
- Failure found: the existing pricing guards (AC13 "GST included", "14-day / free trial") fired on competitor facts (ChatGPT Go GST included, Lawgger 14-day trial). Root cause: guards read whole pages; their intent is DifAi's own offer. Fix: guards now read `ownPart(page)` (other products' cells and "When to choose <them>" lists removed); not weakened for any DifAi text.
- SEO 509/509; web 813/814 (only the pre-existing password-rule mirror test).

## SEO/AEO Phase 2 — 15 format pages published (owner: "publish all") — 2026-11-30
- `draft` removed from all 15; each linked from index.html "Learn more" (seo.test enforces). Web suite 758/759; only the pre-existing password-rule mirror test fails (fails on unchanged main too).

## SEO/AEO Phase 2 — 15 format pages (P2-H batch 1, drafts) — 2026-11-30
- Drafted from the engine templates (lexdraft-engine/templates/shared, golden outputs); every page passes the guide rules (official India Code sources, Last checked, error link, Article schema, links into DifAi) + CTR length rules, in both offer variants.
- Review fixes before merge: dropped the Powers of Attorney Act source (India Code handle 2360 shows another Act's title); flagged-word scan (free / research / citator) clean apart from the `${FREE}` placeholder.
- Result: seo all pass; full web suite 728/729 (pre-existing password-rule mirror failure only).
- Found: engine court affidavit prints the "Solemnly affirmed ... BEFORE ME" jurat only when there is no court (templates/shared/affidavit.docx) — owner question, not changed.

## SEO/AEO Phase 2 — IndexNow (P2-E) + format page type — 2026-11-30
- New tests: key file public/<key>.txt holds exactly the key; request body uses our host + keyLocation and drops foreign URLs. Guide rules (official sources, Last checked, error link, Article schema, links into DifAi) now also apply to kind `format`.
- Bug found + fixed while building: llms.txt would print an empty "## Formats" heading while all formats are drafts -> sections now print only when they have pages (a first attempt left `block` undefined; the suite failed to load, caught by the test count dropping to 13).
- Result: seo 274/274.

## SEO/AEO Phase 2 — 4 buyer pages (P2-B) — 2026-11-30
- seo.test.mjs new "P2-B": each page published as kind solution, answer names DifAi, linked from static landing + in llms.txt, no unbackable claim (200+, direct filing, Hindi templates, judgment research, citator, free trial), team-page prices from the V5 mirror; llms.txt "For advocates and firms" section.
- Failures found + fixed: 3 descriptions over 155 chars and 1 title at 61 chars (CTR rules) -> rewritten shorter.
- Result: seo 258 -> all pass with new tests; full web suite 576/577, the 1 failure is the pre-existing password-rule mirror test (fails on main too).

## SEO/AEO Phase 2 — homepage title + "What is / Why DifAi" + /why-difai — 2026-11-30
- seo/seo.test.mjs new: P2-A (title = owner's, <= 60, og/twitter match, description <= 155, not a competitor title, llms.txt opening line) and P2-I (box under the answer on every page, no "free account", /why-difai published + linked, box claims exclude research/Supreme Court/eFiling/free).
- Failures found + fixed: /why-difai description 171 then 158 chars (rule 120-155) -> shortened; my own test wrongly forbade the page's "Why advocates choose" h2 -> now checks the h3 inside the box only.
- Found while testing: CTA said "Create your free account" / "Try DifAi free" on every public page although sign-up is paid-only -> now "Create your DifAi account".
- Result: seo 218/218. Full web suite 522/523; the 1 failure (password-rule.test.ts web mirror vs API) fails the same on unchanged main 49b01c8 — pre-existing, not touched.

## Team documents (who made it, working now, copies under the original, send to teammate) — 2026-11-26
- Web: doc-tree.test.ts 4/4 (nesting order and depth, draft parents, missing parent / parent loop, maker line); presence-line.test.ts 1/1.
- API: presence.service.test.ts 4/4 (others only, 75 s expiry + leave, firm isolation, allowed targets).
- Local real runs (local PG16 with 0125, test@ account; a teammate simulated by id, no account created; all removed):
  - makers 4/4: upload and marked copy show the maker; the copy points to its original; times present; viewer gets the maker.
  - team work 10/10: send refuses non-members; a teammate's Done + reply recorded with name/time; review says who marked it; the marker's autosave keeps the tick and reply; a teammate can't change marks; all Done → the sent task moves to Done and the marker is notified; a tick can be undone; unknown note 404; other firm 404.
- Browser (WebKit iPad, simulated server) 7/7: copy right under its original; "by …" shown; "Priya is working on this now"; "Marked by Anand"; Send to teammate posts the picked teammate (yourself not listed); ticking Done shows who; no page errors. Screenshot checked.
  - **Failure found and fixed:** dialogs opened behind the full-screen review (layer 80 vs 50): Send to teammate and the Delete confirmation were invisible. Review screen now 48; shell bars/rails hide while it is open.
- Regression: review 14/14, notification 21/21, Word viewer 8/8 WebKit runs pass. Full suites: API 106/106 files, 1228 pass; web 58/60 (same 2 environmental); tsc clean; vite build ok.

## Images not uploading — 2026-11-25
- Cause found from prod logs: no POST /api/documents at all (stopped in the browser). My earlier change removed .heic from the picker on every device.
- Web: lib/__tests__/image-upload.test.ts 4/4 (HEIC accepted on computers, left out on iOS; HEIC detection; 3000 px scaling; .jpg name).
- Real upload through the dialog in Chrome (simulated server recording what is posted): picker lists .heic/.heif; a 19 MB photo arrived as a 5 MB JPEG (before: refused as too large); a small JPEG arrived unchanged. 4/4.
- Not tested here: converting an actual HEIC (needs Safari on a Mac; Chrome/Windows WebKit can't decode HEIC — they keep the original).
- Web suite 56/58 (same 2 environmental); build ok.

## Finger marking + saved copies never overwritten — 2026-11-25
- WebKit iPad/iPhone run 14/14: before any Pencil a finger draws; two fingers scroll without drawing; the Pencil draws a full line; "Draw with finger" switches off after the Pencil; then a finger doesn't draw; notes; no page errors; Chrome mouse draws.
- Local real run 4/4: two saves = two separate documents with their own names; the first copy's bytes unchanged after the second save; the original unchanged; the review opens from the latest copy.
- reviews.service.test.ts +1 (markedStamp: India date and time). Full suites: API 105/105 files, 1224 pass; web 55/57 (same 2 environmental); build ok.

## Word files open on screen + notification box on iOS — 2026-11-25
- Word preview, local real run (local PG16 + LibreOffice, test@ account; deleted after): 4/4 — .docx → PDF (4.6 s locally), .doc → PDF, PDF returned as is, another firm 404.
- Viewer in a browser (simulated server): iPhone (WebKit) shows the Word file as a PDF frame, computer (Chrome) draws the page; no "isn't available" message; Mark up shown; no page errors. Screenshot checked.
  - Found while testing: the PDF-lock option appeared for Word files once they displayed as PDF; display is now separate from the file type (`showAsPdf`).
- Notification box: WebKit iPhone / iPad / iPad landscape 21/21 (opens, fits, list scrolls, tap outside closes, tapping a notification opens it, page stays responsive). The hang wasn't reproducible in WebKit; the fix targets the iOS cause in code: push permission was requested AFTER a network call (iOS only answers when asked straight from the tap), and `serviceWorker.ready` had no time limit. lib/__tests__/push-enable.test.ts 4/4 (permission first; denied/dismissed; a never-ready worker times out instead of hanging; withTimeout). Sheet height 80dvh, list scroll contained.
  - My first test run "reproduced" a hang that was my test tapping inside the 80%-height sheet; fixed the test's tap point.
- Full suites: API 105/105 files, 1223 pass; web 55/57 (same 2 environmental); swipe 10/10 and review 13/13 WebKit re-runs pass; vite build ok.

## No blank space when scrolling on iOS — 2026-11-25
- Web: ios.test.ts +1 (AC6: iOS-only overscroll rule present), theme-color.test.ts 1/1 (AC7: tint = page background; fallback only without one).
- WebKit (iPhone 15 preset): light theme tint = page background rgb(244,244,243); switching to dark updates it to rgb(11,11,11).
  - **Failure found and fixed:** on first load the tint was set before the stylesheet applied, so it fell back to near-black; it now retries until the real background is there.
  - Not verifiable here: the bounce itself (Windows WebKit isn't iOS, so the iOS-only rule doesn't apply in it). Owner to check on an iPhone.
- Regression: swipe 10/10 and review 13/13 WebKit runs still pass; web suite 54/56 (same 2 environmental); vite build ok.

## Edge swipe for the menu — 2026-11-25
- Web: lib/__tests__/edge-swipe.test.ts 4/4 (AC1 start zone + 40 px sideways; AC2 close by swiping back; AC3/AC4 not on pen screen/dialogs, drawer widths 390/834 yes, 1024 no).
- WebKit run (iPhone 15 / iPad Pro 11 presets, Chrome 1366; simulated server, no account): 10/10 — tab shows, edge swipe opens, swipe back closes, mid-page swipe and a 30 px drag don't open, tapping the tab opens, iPad has no tab and the rail swipe opens, computer has no tab. Screenshots checked (closed tab, open menu).
  - Test fixes (not code): the Calendar page crashed on my simulated server (no `hearings` list), so the run uses Documents; two stray swipes in the script had opened the menu and hidden the tab.
- Full web suite 53/55 files (same 2 environmental failures); tsc clean; vite build ok.

## Mark up case files and paper — 2026-11-25
- API: services/__tests__/review-pages.test.ts 5/5 (image type from bytes incl. HEIC; EXIF orientation 1/6/none; upright 40x20 photo = 595x298 page, turned one = 595x1190; merge keeps order; blank A4; Add page keeps earlier pages). Fixtures made with Pillow (fixtures/photos.ts).
  - **Failure found and fixed (code):** "SOI not found in JPEG" — pdf-lib reads a Buffer's underlying ArrayBuffer and small Node Buffers share a pooled one; images are now copied before embedding.
- Web: review-ink.test.ts updated — photos are now reviewable (owner "both"); the old "photo.jpg is not reviewable" assertion described the previous rule. HEIC and text files stay excluded.
- Local end-to-end (local PG16 + storage, test@ account, 1 temp case; all deleted): 8/8 — a turned phone photo opens (rendered: upright), PDF + photo together = 2 pages, blank sheet in the case, Add page keeps page-1 writing, author-only, handwritten note saves to Documents, HEIC refused with advice, upload unchanged.

## Hearings in Apple Calendar — 2026-11-25
- API: services/__tests__/calendar-feed.service.test.ts 7/7 (AC2 valid VCALENDAR + refresh hints, 10:30 IST = 05:00 UTC, no time = all-day across year end, escaping + Tamil + 75-byte folding without broken characters; AC3-AC5 same link per version, Reset changes it, wrong/old/off/bad-id links get nothing).
  - Test fixed (not the code): call counts carried over between tests; mocks now cleared in beforeEach.
- Local end-to-end over real HTTP (createApp on a random port, local PG16 with 0124, test@ account, 1 temp case + hearing; all restored): 8/8 — public link 200 text/calendar without sign-in; 11:15 IST = 05:45 UTC; same link when turned on again; Reset → old 404, new 200; Turn off → 404; wrong user / odd names 404; managing needs sign-in (401).
  - Test fixed: my "../../me" path was resolved by fetch to /api/me (401), so it never reached the route; replaced with wrong-user / odd-file checks.
- Full suites: API 104/104 files, 1218 pass / 4 skipped; web 52/54 (same 2 environmental); tsc clean; vite build ok.

## iPhone / iPad friendly web app — 2026-11-25
- Web: lib/__tests__/ios.test.ts 7/7 (AC4 iPhone, old iPad, iPadOS-as-Mac with touch, real Mac, Android; AC3 every 100vh has a 100dvh twin; AC1 Home Screen tags, no viewport-fit=cover, manifest standalone).
- Real browser run (Playwright WebKit = Safari's engine, iPad Pro 11 / iPhone 15 presets; Chrome at 1366x768; server answers simulated, no account): 13/13 — review full-screen; notes behind "Notes" in iPad portrait, column in landscape; fingers scroll natively before any pen; Pencil (pointerType pen) draws a full line (11 points) and autosaves; a finger doesn't draw; Note tool adds a note and opens the panel; note autosaves; no page errors; iPhone no sideways scroll; Chrome mouse draws. Screenshot checked.
  - **Failures found and fixed:** (1) a Pencil stroke saved as one dot: `getCoalescedEvents()` returned an empty list, so every move was dropped; now falls back to the event itself. (2) WebKit refused pointer capture for the pen; that threw and stopped the stroke; now ignored. (3) Back arrow pointed right.
  - **Open:** Playwright's Windows WebKit hangs on any signed-in page at desktop sizes (also on main before this change; mobile presets fine; not scrollbars). Needs a check in real Safari on a Mac.
- Review copy auto-save (c93fd47): covered by the same run (save then review) via existing tests; tsc clean.
- Full suite: web 52/54 files (the same 2 environmental failures: password-rule CRLF, share-link with a local .env); tsc clean; vite build ok.

## Review copy — 2026-11-25
- API: services/__tests__/reviews.service.test.ts 11/11 (caps on marks/notes, rotation mapping for 0/90/180/270, flatten draws marks + pins + notes page, LibreOffice down still saves, rotated scan, notes HTML escaped).
- Web: lib/__tests__/review-ink.test.ts 10/10 (AC2 palm rejection + stylus touch, AC3 page-relative points, jitter + 2,000-point cap, eraser at two widths, undo/redo, AC6 excerpt + paragraph match, AC8 Review only on PDF/Word, errors worded).
- Local end-to-end (local PG16 with 0123, real LibreOffice, storage with a temp encryption key; test@ account + 1 temp case; all deleted): 15/15 — review from a draft (snapshot = draft PDF), Tamil note saved, teammate view-only (403 on save), other firm 404, Save to Documents twice = one row, notes page made, row carries reviewId, draft-changed flag, review from a Word file (file unchanged), delete keeps the saved PDF. Exported PDF rendered and inspected: red strike, yellow highlight, blue tick and pin in place; Tamil note prints.
  - **Failure found and fixed:** the notes page read "1. 1." (LibreOffice numbers an `<ol>` itself). Now plain paragraphs.
- Full suites: API 103/103 files, 1210 pass / 4 skipped; web 51/53 files, the 2 failures environmental as before (password-rule CRLF, share-link with local .env). tsc api + web clean; vite build ok.
- Not run: real iPad + Apple Pencil, signed-in browser E2E (no local E2E account). The Pencil/finger split relies on Safari's `touchType: 'stylus'`; owner to try on an iPad.

## Save as case note — 2026-11-23
- API: lib/__tests__/text-extraction-doc.test.ts 4/4 (AC5 .doc by mime or name, unconvertible .doc reported, AC6 .docx unchanged, msword accepted / unknown refused).
- Web: components/__tests__/save-as-note.test.ts 3/3 (AC1 one note per case, AC4 partial failure names the case, AC3 limit mirrors the API's 50,000).
- Local end-to-end (real LibreOffice + local PG16, test@ account, 2 temp cases, deleted after): 6/6 — real .doc read; separate shared + private notes; private hidden from another member; editing one note leaves the other.
- Full suites: API 101/101 files, 1188 pass / 4 skipped; web 435/437 (same 2 environmental failures as below: password-rule CRLF, share-link with local .env). tsc api + web clean; vite build ok.

## Open and edit your own document — 2026-11-23
- Engine: tests/service/test_user_docx.py 17/17 (read-docx layout + warnings; refusals: not docx, password/OLE, macro, zip bomb, tracked changes, empty, bad base64; added/deleted paragraphs keep header, footer, margins, logo, neighbour font + indent; table row clone; heading -> body format; unrelated text refused; same-count path unchanged; w:jc start/end). test_apply_edits.py: `test_added_paragraph_falls_back` replaced by `test_added_paragraph_is_written_into_the_docx` (the rule changed by owner approval, so the old assertion was wrong, not the code).
- API: services/__tests__/imported-documents.service.test.ts 19/19 + routes/__tests__/documents-list-imported.test.ts 3/3 (AC2-AC6, AC9: one edited row after 5 saves, original never changed, Option A copies are independent, rollback on failure, other firm 404).
- Web: lib/__tests__/imported-docs.test.ts 3/3 (every refusal worded, warnings, Edit in DifAi only on Word/PDF files).
- Local end-to-end (real local PG16 + worktree engine + LibreOffice + storage, with and without a temp FIELD_ENCRYPTION_KEY; existing test@ account, 2 temp cases; everything deleted after): 15/15 — docx/.doc/PDF open, original filed + encrypted + unchanged, edited copy in the case, 1 row after 4 saves, list shows original + edited (no draft row), copy to case 2 independent, bad file stores nothing. Edited .docx inspected: header, footer, margin, logo, table kept; added paragraph has Times 14 + indent.
  - **Failure found and fixed:** a .doc converted by LibreOffice failed to open (`WD_PARAGRAPH_ALIGNMENT has no XML mapping for 'start'`). Root cause: python-docx can't read `w:jc="start"/"end"`. Fix: read alignment from XML (tables.paragraph_align) in _extract_blocks and apply_edits.
- Full suites: engine 2204 pass; API 100/100 files, 1184 pass / 4 skipped; web 432/434 — the 2 failures are environmental and also fail without this change: password-rule CRLF mirror (pre-existing) and share-link base URL (only with a local apps/web/.env present; passes without it). tsc clean api + web; vite build ok.
- Not run: signed-in browser E2E (no local E2E account; owner rule: never create one). UI checked by tsc, unit tests and build only.

## Daily brief — 2026-11-20
- Unit daily-brief.test.ts 9/9 (compose, quiet day, cap at 3, IST dates, watchdog window). Integration daily-brief.integration.test.ts 5/5 (AC1-AC5) on local PG16; reminders.integration 4/4 (old AC3 moved to the brief).
- notificationsStore.create gained `repeat`; default unchanged, covered by the full suites below.
- Full suites: API unit 1147 pass (share-links needs apps/api/.env, pre-existing); integration 220/221; the one failure is migrations idempotency on old 0042_case_kind (constraint re-add), pre-existing and not touched here; web 430/431 (password-rule CRLF, pre-existing).

## Limitation ladder fix — 2026-11-19
- Replaced the three old s.138 tests (they asserted +45/+75 days and 'condonation' via CrPC, which is wrong in law) with AC1-AC8 in limitations.calculator.test.ts; weekend test now matches 'Saturday|Sunday' wording. Web: components/__tests__/limitation-ladder.test.tsx (AC9).
- Results: API unit 1142 pass / 4 skipped; web 427/428 (pre-existing password-rule CRLF mirror); tsc clean api + web.

## Co-counsel guest scope + Claude only — 2026-11-19
- New: co-counsel.integration 'guest-scope AC1-AC3', __tests__/claude-only.test.ts (AC1-AC4), web views/__tests__/cocounsel-guest-scope.test.tsx (AC4-AC5).
- Results: API unit 1137 pass / 4 skipped; integration 205/206 (pre-existing 0042 idempotency); web 426/427 (password-rule mirror fails on unchanged main too: CRLF checkout); tsc clean api + web.

## Google sign-up needs WhatsApp + password everywhere — 2026-11-18
- New routes/__tests__/google-signup-password.test.ts: invite + co-counsel accept → 400 without password / with weak password; strong passes validation. co-counsel integration: new account's hash matches the chosen password. Updated accept calls in co-counsel + signup-flow tests to send a password.
- Results: API unit all pass except env-only anthropic-failover; integration 180/181 (pre-existing 0042); web 415/415; tsc clean both.

## Password checklist removed — 2026-11-18
- Checklist test dropped (feature removed by owner); sign-up screen test now asserts no checklist + the password field error. Screenshot at 1536×728@1.25: weak password → one-line-wrapped rule under the field. Web unit 415/415, tsc clean.

## Auth card = NUSI size — 2026-11-18
- Measured: card 980 wide; sign-in 615 tall (NUSI 580; the extra is the OR + Google row inside our card), field pitch 70. Overflow 0 at 1536×728@1.25 (owner), 1920×910, 1920×1080, phone 390×844 (no horizontal scroll). Web unit 416/416.

## Auth card fits the page — 2026-11-18
- Page overflow 0px (sign-up + sign-in) at 1920×1080, 1920×910, 1536×728 @1.25 DPR (owner's laptop), 1366×657; 1280×600 sign-up 19px (rare size, acceptable). Web unit 416/416.

## Spacious + scroll — 2026-11-18
- Measured: Create account card 992px, sign-in 760px on desktop; page scrolls on short windows by design (owner). Phone 390×844: 0px overflow, no horizontal scroll. Web unit 416/416.

## Spacious card at 1080p — 2026-11-18
- Page overflow 0px on sign-up and sign-in at 1920×1080, 1920×910 (owner's window), 1536×864, 1366×657, 390×844. Web unit 416/416, tsc clean.

## Spacious auth card — 2026-11-18
- Playwright page scroll measured (signup with password typed, and sign-in): 1920×960, 1920×939, 1536×864, 1440×768, 1366×657, 390×844 → 0px vertical overflow everywhere (before: 1536×864 overflowed 51px). Screenshots checked. Web unit 416/416, tsc clean.

## Strong passwords + Create account subtitle removed — 2026-11-18
- New: api lib/__tests__/password.test.ts (each class required, >128 refused, 500 generated passwords valid + unique); auth-terms route test (weak password → 400 on both sign-up routes); web password-rule.test.ts (mirror equals API, checklist).
- Updated (rule changed by owner, not weakened): test passwords longenough1 → Longenough1!, integration-pass-1 → Integration-pass-1; sign-up screen test expects no "Plans from" line + the checklist.
- Results: web 416/416; API unit all pass except 1 env-only (anthropic-failover reads xAI model from local .env; untouched); integration 180/181, 1 pre-existing (0042_case_kind not idempotent; untouched). Screenshot checked at 1440×900.

## Playwright full-UI suite committed — 2026-11-18 (features/e2e-ui-suite.md)
- Rebased onto main: web tsc clean; e2e files type-check; `playwright test --list` = 147 tests in 9 files; web unit 413/413.
- Earlier phone runs (2026-11-13): 2 full runs, 43 passed / 4 skipped / 1 failed (palette Back — fixed in CmdK, goes green after a web deploy). Signed-in web projects need a local `.env.e2e` account (never commit it; ignored).

## Create account fits one screen — 2026-11-17
- Real browser (local build, real Google button): card 607 px tall at 1920×910 and 1366×700, no page scroll (was 849 / 741 px and scrolled). Web tests pass, tsc clean.

## Email sign-up form restored — 2026-11-17
- API: /auth/signup/email/start + /complete restored (unpaid Solo account, phone verified by the WhatsApp code). signup-flow acceptance: "routes are gone" replaced by an end-to-end form test incl. the takeover attempt (later Google sign-in to that email → 409 google_link_required, nothing linked; same email twice → 409). auth-terms: email sign-up Terms tests back (no acceptTerms → 400 with reason; false → 400). Web: terms-consent AC4 back to 2 sign-up calls; play-sign-in-only sign-up test = form fields + Start + Google strip, no auto Google prompt.
- Also fixed: server plan feature text (billingPlans) now matches the web card ("150 AI credits a month", "Practice analytics") — pricing-v5 mirror test caught the mismatch from 77e18af.
- API unit 1101 pass; integration 180/181 (only the known migrations idempotency at 0042); web 413 pass; tsc clean. Real-browser screenshot of the form.

## Brand panel bars removed; Google back on sign-in — 2026-11-17
- play-sign-in-only: the "no Google on sign-in" assertion (owner's earlier choice) replaced by a check that Continue with Google sits right after the sign-in form. Web 413 pass, tsc clean. Real-browser screenshot 1366×700 with the real Google button.

## Create account screen matches the sign-in card — 2026-11-17
- Real-browser screenshots of /auth?signup=1 (with the real Google button) at 1366×700 and 390×844: round mark, one-line CREATE YOUR ACCOUNT, price, full-width Continue with Google, numbered steps, centred Sign in link; phone shows one logo. Web 413 pass, tsc clean.

## NUSI-style sign-in card — 2026-11-17
- play-sign-in-only: 3 tests that described the superseded designs (Talk to us row, Book a demo link, Google-first with the email form hidden) updated to the owner's NUSI-style card (round mark, SIGN IN, email + password, Forgot left / SIGN IN right, one Create account line, no Google on sign-in); renew-box placement test kept. Web 413 pass, tsc clean. Real-browser screenshots desktop (filled) + phone.

## Sign in: Continue with Google first — 2026-11-17
- play-sign-in-only: new test (no password field by default, "Sign in with email instead" shown, plan-ended renew box outside the email form, centred-logo Google button). Web suite pass, tsc clean. Real-browser screenshot with Google's real button (dark pill, logo + "Continue with Google" centred, full width).
- Found while building: the plan-ended "Pay and continue" box lived inside the email form — hidden for Google users once the form is collapsed; moved above the form. google_link_required (Google refused for a password account) opens the email form automatically.

## Sign-in alignment polish — 2026-11-17
- Real-browser screenshots with the real Google button (local build with the public client id): 1366×700 filled and 390×844 — fields, Sign in, Google, divider and the two bottom rows share the same left/right edges (form column 400 px = Google's widest button). Web tests pass, tsc clean.

## Sign-in right side matches the brand panel — 2026-11-17
- Real-browser screenshots (local build + Playwright): 1920×1080, 1366×700 (empty + filled: button turns solid black), 390×844 (phone keeps the logo). Web tests pass, tsc clean.

## Plan pick only from a fresh pricing click — 2026-11-17
- Owner bug: a new account (jesheeba) saw "Your plan: Firm" from an old remembered intro.size (old sign-in tabs). onboarding-plan-once 5/5 (fresh pricing pick → Your plan; old intro.size → Choose your plan; pick > 2 h → Choose your plan); 2 fail on the old screen. Web 412 pass, tsc clean.

## Sign-in brand panel — 2026-11-17
- Markup + CSS. Real-browser screenshots (local build + Playwright) at 1920×1080 and 1366×700: left panel = wordmark + bars row, "Drafting that defies the clock.", sub-line; form on the right; no scroll. First attempt put the bars over the logo (.auth-art children are forced position:relative) — fixed by a logo + bars row. Web 410 pass, tsc clean.

## Full-page sign-in — 2026-11-17
- CSS only. Checked in a real browser (local vite build + Playwright screenshots) at 1920×1080, 1366×700 and 390×844: card at (0,0), full width, no page scroll; phone duplicate "Firm with 9+ lawyers? Book a demo" link hidden. Web 410 pass.

## One sign-in card — 2026-11-17
- web play-sign-in-only: the 2 Firm-tab tests replaced (owner retired the tabs) by 3 one-card tests (no tabs, one Create your account, Talk to us for 9+, sign-up steps say the plan is chosen next, startTrial opens Google and records no plan, app shows no links); AC4 heading regex → "Create your account". onboarding-plan-once 3/3 still pass. Web 410 pass, tsc clean.

## Plan chosen once — 2026-11-17
- web `onboarding-plan-once.test.tsx` 3/3: Firm pre-picked → "Your plan", Firm card only, Change plan, rail "Firm: ₹3,699 + GST a month"; nothing picked → "Choose your plan" with 3 plans; no "400-word page". 2 of 3 fail on the old screen (checked by stashing). play-sign-in-only promptGoogle source check window widened 400 → 900 chars (startTrial grew by the saveIntro line; what it checks is unchanged). Web 410 pass, tsc clean.

## Sign-up starts in Google — 2026-11-17
- web play-sign-in-only: new test (price per tab Firm ₹3,699 / Chambers ₹1,699 / Advocate ₹699, steps shown, no footer-only Google button, startTrial calls promptGoogle). Web 407 pass, tsc clean. Not verifiable in tests: the real Google One Tap / FedCM prompt (browser-only) — check on the live site.

## Mobile responsive — 2026-11-17 (features/mobile-responsive.md)
- Audit: apps/web/scripts/mobile-audit.mjs on the local stack (fictional data), baseline = origin/main 300e3bc served from a second worktree, same script for both. ~70 captures per width (51 screens, 10 case tabs, 9 overlays, 5 admin, native mode at 390). Screenshots (local only, not in git): `%LOCALAPPDATA%/difai-mobile-audit-2026-11-17/{before,after}/<width>/`.
- Before → after, per width (360 / 390 / 768 / 1024 touch; 1366 mouse):
  - page horizontal overflow (captures): 0/0/0/1 → 0/0/0/0 (admin Users at 1024).
  - form fields < 16px: 25/27/88/70 → 0/0/0/0.
  - tap targets < 44px: 979/968/959/835 → 448/39/41/42. Left: 360 top-bar icons 40x44 (by design), calendar day cells, Google button, eFiling portal links, landing (not touched), wrapped inputs.
  - tap targets < 24px: 24/27/33/25 → 5/5/5/5 (landing link, legal inline links, eFiling links).
  - text overflowing its box: 2/2/4/2 → 2/2/2/2; remaining = task avatar fed a full name by my seed (the app stores initials), not an app issue. Fixed: tablet open-drawer squeeze.
  - elements past the screen edge: 4/5/0/1 → 4/5/0/0; remaining = dashboard KPI carousel (scrolls by design, page does not).
  - dialogs larger than the screen: 0 → 0.
  - 1366 (mouse): identical counts (830 small / 70 fonts / 0 overflow); 54 of 70 screenshots byte-identical, the rest differ only in live content (captcha, temp CNR, timers, animation frames).
- Found while auditing (audit tool, not app): a Playwright full-page screenshot switches Chromium touch emulation off, so checks after it saw a mouse; the script re-enables it after each full-page shot.
- Failures found and fixed during the fix pass: a min-width on every .btn let flex rows squeeze text buttons and case tabs ("Overview" 54px text in 44px) → scoped to icon buttons (aria-label) + flex-shrink 0; 6px taller sign-up header on desktop → made touch-only.
- vitest mobile-responsive.test.ts 10/10 (rules present, touch/phone scoped). Web vitest 385/385 with the local apps/web/.env moved aside (share-link test fails only with VITE_API_URL set, known); web tsc clean; seo.test 161 + claims.test 13 pass; vite build OK.
- Not run: API tests (API untouched); the real Android app / iOS Safari (emulated only).
## Firm tab can create an account — 2026-11-17
- web play-sign-in-only "Firm tab on /auth" 2/2 (website: "Create your firm account" + "Nine or more advocates? Talk to us"; app: neither). The website test fails on the old AuthView (checked by stashing the fix). Web 396 pass, tsc clean.

## Sign-up hardening — 2026-11-17 (features/signup-hardening.md, branch fix/signup-flow)
- New `routes/__tests__/signup-flow.integration.test.ts` 19/19 through real HTTP routes (Google, Wasi, Razorpay, pg-boss, MX check stubbed): full Advocate flow (Google → OTP → Terms → onboarding → order ₹824.82 → signed webhook → Solo/1/150 credits/MRR 699, 1 invoice, invoice WhatsApp queued, redelivery no-op); wrong amount not applied; Chambers annual + 2 Munshi and Firm table rows; 30-min window expiry; F1 ×2, F2 ×4, F3 ×3, F4 ×2, F5, F6 ×2.
- Audit run (before the fixes) of the same file: F1, F2, F3, F4 tests failed as expected (second checkout + plan reset to trial; invite 201 + invitee app 200 + 25 credits; Google took over a pre-registered email; parallel deliveries added 2 months).
- Updated obsolete tests (rule changed, not weakened): auth.integration role=group / role=firm now expect an unpaid Solo firm (was Practice / Firm; the group one was the known failure); pricing-v5 onboarding: team plans stay Solo / 1 seat until paid, the "interim free launch without keys" test now expects 503 payments_disabled, mock reads the single user+firm query; auth-terms: email sign-up endpoint now 404, Terms 400 checked on Google sign-up; web terms-consent AC4: AuthView has one sign-up form. invoice-whatsapp fixture sets phone_verified_at; new test: unverified number → no_phone. Integration `seedUser` records Terms consent by default (`termsAccepted: false` to opt out), as real accounts have it and the server now enforces it.
- Regression: api unit 1101 pass (share-links needs apps/api/.env, known); api integration 180/181 (known: migrations idempotency 0042); web 394/394; api + web tsc clean.

## Analytics name by plan — 2026-11-17
- web `analytics-label.test.ts` 3/3 (Solo → My Practice Analytics, Practice → Chambers Analytics, Firm → Firm Analytics, in the menu built by visibleNavGroups). Web 394 pass, tsc clean.

## Stale-chunk reload — 2026-11-17
- `stale-chunk.test.ts` 5/5 (recognises the browser messages, reloads once, no loop within 30 s, retries after, ignores other errors). Web 391 pass, tsc clean.

## Credits, not pages — 2026-11-17 (features/credits-not-pages.md)
- New: `credits-not-pages.integration.test.ts` 5/5 (AC1 estimate by type / all / 2, LIKE chars escaped, pool below estimate → 402; AC5 levels, 20% then 0 → one bell + one WhatsApp each, no repeat, nothing above 20%); web `credits-low-banner.test.ts` 4/4.
- Rewritten because the owner retired page locking (old tests asserted locks): credits.integration "pages past the balance are locked" → AC2 delivered whole + absorbed logged, AC3 under half → 402 nothing stored, AC4 growing re-render → 402 draft unchanged, streamed draft absorbed, old locked draft still firm-scoped; per-user-usage cap test → cap never absorbed (402 user_cap_reached, incl. streamed); ai-credits stream unit test → full text, no lock event; play-sign-in-only AC12 expects the new website line "Buy credits to continue now." (app still has no buy wording/button).
- Bugs caught while building: LIKE-escape and SQL `escape` literal mangled by a scripted edit (fixed by hand before any run).
- Regression: api unit 1101 pass (+ share-links .env file); integration 159 pass + same 2 pre-existing; web 386 pass; api + web tsc clean.

## Admin credit sale priced per credit — 2026-11-17
- web `credit-price.test.ts` 3/3 (3000 × ₹12.88 = ₹38,640 + ₹6,955.20 GST; whole-rupee rounding; bad input = 0); api `admin-credit-price.test.ts` 1/1 (best Brief Pack rate ₹12.88, never above any pack rate). custom-plan + credits integration 23/23; web 378 pass; tsc clean.
## App hand-off + renewal reminders — 2026-11-17 (features/app-handoff-and-renewal-reminders.md)
- `plan-whatsapp.integration.test.ts` 12/12 (Wasi mocked): AC2 plan-active once per plan payment with plan/end date/Play link/email, retry no resend, renewal payment gets its own; not for Brief Packs; failure kept + retry sends; unverified number → nothing; template off → nothing. AC3 reminders at 7/1/0 days once per period; none at 8 days or after the end; none after renewal; skipped for free-launch/demo/enterprise/Autopay/superadmin/unverified; failed send retried by a later run; template off → nothing.
- `web lib/__tests__/app-handoff.test.tsx` 4/4: AC1 Play link + same-account email, no badge art, hidden in native, shown on checkout return when paid; AC4 landing footer link, landing web-only.
- Regression: api unit 1100 pass (share-links needs apps/api/.env, known); api integration 151/153 (known: migrations 0042, auth role=group); invoice-whatsapp 5/5; web 379/379; SEO 174/174; tsc api + web clean; vite build OK. Migration 0116 applied to local dev DB only.

## Invoice on WhatsApp — live check 2026-11-17
- Prod, owner's own invoice DIF/26-27/000001 (support@ account, phone …8581): invoiceWhatsappService.send(force) via the deployed code → "sent", whatsapp_sent_at recorded. A fresh /api/i/<token> link fetched from outside: HTTP 200 application/pdf, 29,619 bytes. Not covered: a new live payment triggering the job end to end.

## Invoice on WhatsApp — 2026-11-17 (features/invoice-whatsapp.md)
- `invoice-whatsapp.integration.test.ts` 5/5 (Wasi mocked): AC1 one difai_invoice message to the owner with number/amount/date/link, recorded, retry doesn't resend; AC2 WhatsApp failure leaves the invoice issued, error kept, job retries, next run sends; AC3 no number → nothing sent, reason kept; AC4 link resolves only that invoice, only while live, hash-only storage, bad tokens rejected; AC5 admin force resend.
- Live probes of Wasi (all refused before sending): header must be a ≤60-char string; per-message media fields are ignored. One real message via the approved template to the owner's number: HTTP 201, Meta status sent.
- Regression: api unit 1100 pass (+ share-links .env file); integration 139 pass + same 2 pre-existing; web 375 pass; api + web tsc clean.

## Land Records for TN advocates — 2026-11-17 (features/land-records-tn-gate.md)
- `land-access.test.ts` 5/5 (rule: TN spellings, no state, other state, platform off beats firm on, firm on/off), `land-records-gate.integration.test.ts` 5/5 (AC1-AC6 against Postgres, 403 codes + messages, audit), web `land-access-gate.test.tsx` 4/4 (services / state picker / coming soon + change state / switched off). All first run.
- 0114 (with the new firms.land_records column) re-run twice in a rolled-back schema: idempotent.
- Regression: api unit 1099 pass (+ share-links .env file); integration 134 pass + same 2 pre-existing; web 342 pass; api + web tsc clean.
- Not run: the live-site Land Records e2e (land-records.e2e.ts) — it hits eservices.tn.gov.in; the guard sits in front of the unchanged routes.

## Admin Firm 360 + plan overview — 2026-11-17 (features/admin-firm-360.md)
- `firm360.integration.test.ts` 6/6 (first run): AC1 MRR counts only paid, running plans (expired / free-launch / suspended excluded), ARR = 12 × MRR, overview MRR = stats MRR, plan mix labels; AC2 ending in 7 days, sign-ups never paid (> 30 min), list carries plan name + credits left; AC3 extend 1 month keeps one plan grant and the balance (no credit reset), audited; suspended / free-launch refused, unknown 404; payments show manual notes; ledger pages 50 + cursor.
- `firms-filter.test.ts` 3/3 (web): ending / unpaid / plan / custom filters. One type error in the test helper itself (field named like FirmSummary.status) fixed.
- Regression: api unit 1094 pass (+ share-links .env file); integration 129 pass + same 2 pre-existing; web 338 pass; api + web tsc clean.

## Admin per-user AI usage + caps — 2026-11-17 (features/admin-per-user-usage.md)
- `per-user-usage.integration.test.ts` 7/7 (first run): AC2/AC3 cap 10 → 11th credit 402 user_cap_reached, assertAvailable too, pool untouched, colleague unaffected; refunds don't count; cap 0 = AI off, null removes; drafted pages past the cap stay locked and unlock is refused; AC4 spend before the cycle no longer counts; AC1 per-user token totals = the firm's total, credits/top feature/cap shown, most expensive first; AC5 audited, unknown user false.
- Regression: api unit 1094 pass (+ share-links .env file); integration 123 pass + same 2 pre-existing; web 335 pass; api + web tsc clean.

## Admin custom plan + manual payment — 2026-11-17 (features/admin-custom-plan.md)
- `custom-plan.integration.test.ts` 12/12: AC1 plan fields + immediate 2000-credit balance, custom period end + MRR, <8 seats kept; AC2 invoice taxable = typed price, TN CGST+SGST, line label + payment note stored, listed for the firm, ₹0 complimentary (no invoice), payment required when priced; AC4 same key = 1 plan/1 payment/1 invoice; AC5 paid credits → grant + invoice, free → grant only, same key once; AC6 audit, bad dates, unknown firm 404, owner checkout refused 409 custom_plan_active.
- Failures found and fixed: the seat-floor trigger lifted a 3-seat Enterprise deal to 8 when the tier became Firm → seats now set in a separate update (bare seats updates are kept, per 0113). 10 unit tests read invoice insert values by position from the end → new columns moved before the tax columns (tests unchanged).
- Regression: api unit 1094 pass (+ share-links .env file); integration 116 pass + same 2 pre-existing; web 335 pass; api + web tsc clean.

## Admin AI spend guard — 2026-11-17 (features/admin-ai-spend-guard.md)
- Step 0 (prod, read-only): ai_token_usage, credit_ledger and ai_generations are all 0 rows ever, so the "0 AI tokens" tile is correct (no AI use on prod yet), not a recording bug.
- `ai-spend.test.ts` 5/5: Anthropic cost parsing (cents strings, exact sums, bad rows skipped), UTC month start, pause backstop cache.
- `ai-spend-guard.integration.test.ts` 7/7: AC4 platform pause (503 ai_paused, no credits taken, resume works), AC5 firm-only pause + unknown firm, AC2 estimate labelled without admin key, AC3 alerts once at 80 and 100 (hourly reruns send nothing), auto-pause only when on (audited as system), AC6 audit with actor.
- Failures found and fixed: month-to-date window ended at JS `now` (ms) and dropped rows written in the same ms (Postgres µs) → window is now the whole UTC month. Audit test read rows left by an earlier test → scoped to its own start time (test bug).
- 0114 run twice in a rolled-back schema: idempotent.
- Regression: api unit 1094 pass (share-links.test.ts can't load in a fresh worktree: reads gitignored apps/api/.env); integration 104 pass + 2 pre-existing (auth "role=group Practice-tier", migrations idempotency stops at 0042 cases_kind_check); web 335 pass; api + web tsc clean.
## Play sign-in only — 2026-11-17 (features/play-sign-in-only.md)
- New `play-sign-in-only.test.tsx` 22/22 (AC1–AC22): each surface rendered with Capacitor mocked native and web; interceptor rewrite tested on the real axios handler. First run: 2 failures from the test harness (zustand server render reads the store's initial state), fixed in the test, no logic change.
- Web 33 files / 368 pass, tsc clean; SEO 174 pass; vite build ok. API not touched.
- Visual (headless Chromium, built app, /api stubbed 401, `CapacitorCustomPlatform=android`): welcome, /auth, /signup (-> welcome), /auth?signup=1 (-> Sign in), /auth?reason=plan_expired (neutral banner), 390 wide; web versions unchanged (Create account / Book a demo / renew banner present).

## New logo v2 (symbol is the D) — 2026-11-17
- `brand-logo.test.tsx` rewritten 12/12: one D only (no lettered D anywhere: app, index, favicon, offline, SEO), ifAi offset = 101.5 + 9 - 104.18, 16 px minimum, motion classes, decorative mode. gst-invoices header test updated (symbol D + translate, no lettered D).
- Web 32 files / 346 pass, tsc clean; SEO 174 pass; vite build + prerender ok; API 1090 pass (share-links known), api tsc clean.
- Looked at: design study of scales/gaps at 96/36/22/16 px light + dark; landing header light/dark desktop + phone; sign-in; splash end frame; app sidebar + tour; SEO header; invoice header; og-image; owner's usage guide (light + dark) and full-*@2x.png.

## New logo — 2026-11-17 (features/new-logo.md)
- New `brand-logo.test.tsx` 10/10 (lockups render named "DifAi" in currentColor, small-size drawing, motion classes + reduced motion, old geometry gone, favicon/apple/JSON-LD links and PNG sizes, offline + SEO copies). `page-loader.test.tsx` updated for the loader motion (3/3). API: gst-invoices header test added.
- Web suite 32 files / 345 pass (incl. the new file), tsc clean; SEO tests 174 pass; vite build + prerender ok. API suite 1090 pass, only share-links fails (known: needs apps/api/.env); api tsc clean.
- Visual (headless Chromium, built app, API stubbed): landing header, intro modal, sign-in, splash mid/end, boot loader, app shell sidebar + rail, SEO page, offline page, invoice header, favicon at 16/32 px — light and dark, 1366 and 390 wide. Found: splash logo ignored its CSS width (inline width:auto from the component); fixed with !important on .splash-word.

## Landing pricing cards — 2026-11-16
- `landing-pricing.test.ts` 4/4 (tab scrolls on-page, section renders SIGNUP_PLANS with the cycle switch, phone button, footer link). Web suite 335 pass, tsc clean, vite build ok.

## Pricing link on phones — 2026-11-16
- `landing-pricing.test.ts` 3/3 (adds the phone/tablet link). Web suite 334 pass, tsc clean. Live check: desktop Pricing tab opens /pricing with prices; phone header had no Pricing link before this fix.

## Landing Pricing menu — 2026-11-16
- `landing-pricing.test.ts` 2/2: Pricing menu and /#pricing go to /pricing, never sign-in. Web suite 333 pass, tsc clean.

## Munshi on solo plans — 2026-11-16 (features/solo-munshi.md)
- `solo-munshi.integration.test.ts` 2/2 (AC1-AC7) through real HTTP routes.
- Found while testing: the error handler dropped `code` on legacy `.status` errors, so seat_cap_exceeded never reached the web client. Fixed in middleware/error.ts.
- Regression: api unit 1070 pass; integration 85 pass + the same 2 pre-existing failures; web 331 pass.
## Translation price + s.138 dates — 2026-11-16
- Price: translation ½ credit per 400-word page, min ½ (user). draft-translate.test 7/7 (new price test). Live via Claude Code: Telugu s.138 complaint charged 1.5 credits for translation vs 3 for the English draft.
- s.138 dates: 2 new fillMissingDate cases (missing dispatch = notice date, not a gap; missing memo receipt = marked stand-in after the memo date and before the notice; notice delivery still dispatch + 2). Root causes: the notice-service rule matched memo_received_date ("received"); a missing dispatch took the generic stand-in (cheque date - 1). memo_date label now names the dishonour date (the reader sees labels, not hints).
- Found in the same run: the composed s.138 body added a second list of documents (evidence-tables prompt said "always"); now only when the form has none. New compose test.
- Live via Claude Code (keys blank): the two briefs refused before now draft (EN and TE), memo 07.10, dispatch 14.10, one documents table. Test charges refunded; 4 test matters deleted.
- Full API suite: 1052 passed, 4 skipped.

## Seat enforcement — 2026-11-16 (features/seat-enforcement.md)
- `seat-enforcement.integration.test.ts` AC1-AC7 pass.
- Found while testing: firm-admin role change updated role_id but not users.role, so the Munshi seat count and no-AI rule kept the old role. Fixed: users.role follows an advocate<->Munshi switch.
- Regression: api unit 1070 pass; integration 83 pass + the same 2 pre-existing failures as on main.

## Paid-only sign-up gate — 2026-11-16 (features/paid-signup-gate.md)
- `paid-signup-gate.integration.test.ts` 4/4 (AC1-AC4).
- Web `terms-consent.test.tsx` updated: SignupView now has one sign-up form (the demo form was removed by design), so 1 acceptTerms call / 1 TermsAgree instead of 2.
- Regression: api unit 1070 pass; integration 82 pass + 2 pre-existing failures (migration 0042 not idempotent; password signUp role=group gives Firm tier) that fail the same on main without this change; share-links unit needs apps/api/.env (absent in the clean worktree). Web 331 pass.

## Regional languages, end to end — 2026-11-16
- Real API routes (local, port 4100, all API keys blank: Claude Code route only), as the user's own local account:
  - Open-drafted written arguments, Tamil: generated, 65/68 lines Tamil (the rest case numbers / [placeholders]), 11 table rows kept, Word built, 35 s. Reopened with no language sent: identical, instant (saved choice + cache).
  - Built-in s.138 complaint, Telugu: 47/51 lines Telugu, list-of-documents table translated (headings + cells, still 4 columns), Word built, 98 s. Live detail edit with no language sent: still Telugu, new address shown, 58 s (fresh engine re-draft); next edits 9 s and 0.5 s (cache).
  - High Court writ with Tamil asked: English + note, no translation charge.
  - Credits: one translation charge per document + language; reopen and edits charged nothing more.
- Found (not translation): the s.138 fact reader took a notice dispatch date of 30.09.2026 that was not in the brief (refused, safe), and left the return-memo date as [date to be provided] though given. Needs a separate fix.
- Found: translation costs as much as the draft (reviseCredits = 1 credit / 400 words; its comment says ½). Pricing decision pending with the user.
- Clean-up: all test charges refunded; the 7 test matters (44 fact-sheet versions) and 2 compose-outcome rows deleted from the local DB.

## Regional languages — 2026-11-16 (features/regional-languages.md)
- `draft-translate.test.ts` 6/6: invariants (figures, [placeholders], table cells); HC/SC kept English with a note, no model call, no charge; district-court draft translated + written into the Word file + charged once (same ref); live edit sends only changed lines; a line whose figure changes is retried then kept English with a note; English / not-generated unchanged.
- Full API suite 1050 passed (4 skipped); web tsc clean.
- Live run through the Claude Code route (all API keys blanked): written arguments (81 lines, 2 tables) -> Tamil in 35 s, legal notice (32 lines) -> Telugu in 19 s; 0 lines failed the checks, table rows kept, Word rebuilt; PDFs via LibreOffice render Tamil and Telugu script correctly (local fonts). Server fonts for Telugu/Kannada/Malayalam/Bengali/Gujarati/Punjabi/Odia arrive with the next API image build: check a PDF there after deploy.
- Seen: the Telugu notice kept "Thiru" (Tamil honorific) from the source.

## Share several files on WhatsApp — 2026-11-16 (features/multi-share.md)
- web `multi-share.test.ts` 11/11: 1..10 files; weak password refused; Word/image + password + files mode blocked (names the files, points to Secure link); Word as password link OK; every PDF locked with the same PIN + watermark; no lock without password; one link per file, same PIN and expiry; first failure stops, names the file, nothing sent; rules checked before any file is fetched; message lists every file+link, never the PIN; files note.
- `share-file.test.ts` +2 (9/9): several files reach one Android share sheet / one Web Share call.
- Regression: web 331/331; tsc clean. No API change.

## Client portal removed — 2026-11-16 (features/remove-client-portal.md)
- New `client-portal-removed.test.ts` 6/6: portal sign-in, dashboard, messages, documents and portal-admin endpoints no longer answer (404, or 401 from the auth guard), never 200.
- Deleted with the feature: `portal.test.ts` (tested the removed service).
- `page-loader.test.tsx`: minimum Suspense count 5 → 4 (the portal's own Suspense is gone; the rule "every Suspense uses the loader" is unchanged).
- Regression: web 318/318; api 1078 passed, 1 failed (anthropic-failover xAI, pre-existing). tsc clean (api, web, types).

## Associates firm dashboard + card copy — 2026-11-16 (features/pricing-v4.md)
- `associates-dashboard.integration.test.ts` 2/2: Associates owner (Firm Admin) sees firm.dashboard.view; Associate and Munshi do not; analytics.firm stays Partners-only; Solo plans still have no firm dashboard.
- Regression: munshi, permissions, credits integration (19), permissions/rbac-routes/pricing-v4 unit (81), web components (13): all pass.

## Secure share link — 2026-11-16 (features/secure-share-link.md)
- api `share-links.test.ts` 15/15 on the LOCAL dev Postgres (needs localhost:5433 + 0111; each test in a rolled-back transaction): exact bytes + view count; only token hash stored; expired/revoked/unknown → same 404; other firm can't list/revoke; password wrong/missing → 401, right → file; locked after 5 wrong (even right password); empty/>25 MB/bad expiry/short password refused; 200-link cap; sweep deletes expired copy; salted scrypt.
- web `share-link.test.ts` 7/7: upload headers (Tamil name encoded), no password header when none, note has link+expiry never password, status labels, `/s#token` URL, public calls post token in body not URL.
- Local end-to-end over HTTP (real app + local DB, temp firm deleted after): meta 200, open 200 same bytes, no-store, no password 401, right 200, bad token 404, manage without sign-in 401, rate limit hits within 30 tries.
- Found and fixed: (1) request logs printed the token in the URL → token moved to # and request body; 0 log lines contain it. (2) nginx SPA list lacked `s` → /s would 404 in prod (seo routing test caught it).
- Regression: web 318/318 after fix; api 1077 passed, 1 failed (anthropic-failover xAI, pre-existing).

## Evidence tables, part 2 — 2026-11-14 (features/evidence-tables.md)
- Built-in formats now print their lists as ruled tables: s.138 complaint (Sr. No | Date | Description | Remarks), counter affidavit and call-for memo (Sr. No | Description), appeal record cost schedule (7 columns), SLP list of dates (Date | Event) and index of annexures (Annexure | Description | Page). tools/tableize_templates.py did it (idempotent; sample rows size the columns).
- Text read-back (extract_text, goldens) now includes tables in reading order: 8 goldens regenerated after review (list lines -> rows, same content; copy application and batta witness tables now visible). 10 tests updated from "1. X (Original)" lines to the row form, same facts asserted.
- Found: tidy (dates dd-mm-yyyy -> dd.mm.yyyy, Rs. grouping) skipped table cells, so the s.138 list lost 01.12.2023 formatting (bundle test). Fix: evidence tables (marked by add_table) are tidied; hand-laid court schedules keep their own convention (earlier decision kept).
- Found: table borders were written after tblLook (schema order); fixed + test. Columns now sized by content (no mid-word breaks in Sr. No / Date). PDF checked through LibreOffice: s.138 TN complaint list and the written-arguments tables render ruled, header repeated.
- Found: htmlToPlainText merged all paragraphs into one and table cells into a run (feeds save, Sanhita replace, scan, Copy). Fixed: blocks a blank line apart, table rows as "| a | b |"; plainTextToHtml turns row blocks back into a table. Copy text now puts HTML (Word pastes a table) and plain text on the clipboard.
- Browser check (Chromium, the app's own modules via Vite, no sign-in): table shown in an editable box, typing in a cell maps back to the same row, round trip exact, paragraphs kept apart, clipboard has text/html with a table + text/plain rows. The full signed-in check could not run: the local e2e login (.env.e2e) is rejected by the local DB.
- Engine full suite 2178/2178.

## Password-protected PDF — 2026-11-14 (features/protected-pdf.md)
- api `pdf-protect.test.ts` 13/13: AES-256 args + random owner password; password only via a private arg file (not argv), removed after; watermark twice on every page (decoded content streams), page count kept; Tamil name dropped not crashing; bad passwords (short/long/newline/not text), non-PDF, empty, >25 MB, corrupt PDF → 400; qpdf missing → 503, no temp files left; no output → error.
- web `pdf-lock.test.ts` 7/7: PIN format/randomness, password rules, watermark text, note never holds the password, request headers (Tamil watermark URI-encoded), server error message shown.
- Bug found by tests: pdf-lib opens corrupt files leniently and crashed later (500). Fixed: any stamping failure → 400 "not a readable PDF".
- Review fix: document viewer fell back to sending the UNLOCKED original when the file fetch failed; now refuses when a lock was asked for.
- Regression: web 310/310; api 1062 passed, 1 failed (anthropic-failover xAI, pre-existing). Real qpdf lock to be verified in the api container after build.

## Key lockdown — 2026-11-14 (features/key-lockdown.md)
- Live server checks: secrets file identical to the old key line; api force-recreated with the key ONLY in /etc/lexdraft/secrets.env → healthy; 1/1 encrypted document decrypts; new upload encrypted on disk and reads back; public sign-in POST 400 (API up).
- Permissions: 0 env copies or dumps readable by non-root after chmod.
- Not yet done: old Docker build cache and 33 env backups still hold the key (root-only now); clean-up awaits user OK.

## Evidence tables — 2026-11-14 (features/evidence-tables.md)
- Engine `test_evidence_tables.py` 9/9: list of documents -> ruled Word table (bold heading row, repeated on each page, all borders); Markdown table with rule line; read back one "| a | b |" line per row in order; uneven rows padded/folded; prose with a pipe and a lone row stay text; no-table draft unchanged; cell edit written back; splice inserts a composed table; splice over an existing table replaces it.
- API `evidence-tables.test.ts` 5/5 + intake-compose 68/68 + open-draft 24/24.
- Engine regression: tests/service + template drift + placeholder integrity 877/877.
- Live drafts through the Claude Code route (no API key; all keys blanked for the run): written arguments in a maintenance case (PW-1 admissions + 3 filed documents) and a hand-loan legal notice.
  - Found: run 1 tabulated the documents but argued the 8 admissions only in prose; run 2 tabulated the admissions but dropped the documents list. Fix: prompt names both cases (admissions summary closing written arguments; documents filed/relied on always get the list table). Run 3: both tables (9x2 admissions, 4x4 documents) in text and Word.
  - Legal notice: no table (correct, nothing to tabulate).

## Document encryption at rest — 2026-11-14 (features/document-encryption.md)
- `storage-encryption.test.ts` 8/8: on-disk file encrypted (no plaintext, magic header); download returns original bytes + type; fresh IV; legacy plaintext still opens; tampered file refused; wrong key refused; empty file; prod without key refuses upload and writes nothing.
- Regression: `storage.test.ts` 6/6; full API vitest 1043 passed, 1 failed: `anthropic-failover` xAI fallback, fails on HEAD too (no xAI key locally), unrelated. tsc clean on touched files.


## Share on WhatsApp — 2026-11-14 (features/whatsapp-share.md)
- New `whatsapp-share.test.ts` 7/7: case/hearing/invoice/document messages carry only the listed fields, skip empty ones, never notes or fees; wa.me text encoded and capped at 60,000; share sheet result passed through, fallback downloads + opens WhatsApp with the note. Existing `share-file.test.ts` 7/7.
- Web tsc 0. Full web suite: 216 pass / 4 fail (SEO + policy-pages tests, from uncommitted legal-pages work, not this feature) - see clean checkout result in the commit.


## Draft PDF on WhatsApp — 2026-11-12
- `share-file.test.ts` 7/7: Android app shares the cached PDF + note; dismissed sheet = cancelled; browser shares a PDF File + note; no file sharing / no Web Share / expired click activation = fallback (download + wa.me); AbortError = cancelled.
- Failures found: 2 test-side (Node has no FileReader; afterEach unstubbed it). Fixed in the test, no app logic change.
- Regression: full web vitest 90/90; tsc clean on touched files. Not tried on a real phone yet.

## Playwright full-UI suite — 2026-11-12 (features/e2e-ui-suite.md)
- Local web (`npx playwright test`): public project 26/26 green. Signed-in projects (app, mobile) not run: `.env.e2e` account (Play review) does not exist in the local DB; needs a local account.
- Play Store app on the user's phone (`-c playwright.android.config.ts`, 48 tests, ~65 min): 2026-11-13 two full runs, both 43 passed, 4 skipped (not in the account's sidebar), 1 failed (palette Back, below). Cleanup sweep green both runs. Web unit 169/169.
  - FAIL (real app bug, fixed in code, not deployed): hardware Back left the search palette open and navigated the page behind it. Fix: CmdK listens for `difai:back` like NotificationPanel. Stays red on the phone until a web deploy. Local regression test added in shell.e2e.ts.
  - FAIL (test, fixed): diary flow. Root causes, all test-side: MATTER is pre-filled (fill() now select-all + delete); MATTER's suggestion list covers the DETAIL label (fill DETAIL first; fill() verifies the value landed); keys sent while the keyboard opens are dropped (fill() waits for it); a failed `uiautomator dump` left the previous XML, read as the current screen (dump() deletes it first, retries, throws). Diary test alone: 1 passed (10.5 min incl. cleanup sweep).
- Test-side fixes on the way: topbar/dock/footer taps must not scroll (tapPinned); tree bounds include parts under overlays (safe area); no swiping with the keyboard up (it typed "666666"); never press Back to reset (leaves the app → app lock); a Python edit wrote a literal backspace into a regex.
- Live data: leftovers deleted by their own row buttons: task E2E-mwdag0ut, diary "…E2E-mwdcth6u", "…E2E-mwdd03b9", E2E-mwddf6k6 (by the sweep). Verified 2026-11-12: no E2E task, Court Diary back to the 3 real entries.

## Bar Council verification, phase 3 (rolls + recent-enrolment councils) — 2026-11-11
- `bar-councils.test.ts` 19/19: added Uttarakhand table (transferred advocate with two numbers), Rajasthan date list + batch rows, P&H PDF page (serial+number cell, wrapped name, address dropped), J&K CIS page (JK/number/year items, nearby name), and "every live/roll council has a lookup/source".
- Parsers on the real PDFs: P&H 112,561 / 112,561 number cells parsed; J&K 9,709 / 9,752 (99.6%; misses are odd rows). 18k P&H one-word names are genuine (the roll prints one name).
- Real import into the local DB (migration 0103 applied locally): 92 s, P&H 112,561 + J&K 9,709 rows; 3 random entries per council looked up by number: own name -> verified, wrong name -> name_mismatch. 72 names contain "@" = the roll's alias marker, no phones/emails stored.
- Live: Uttarakhand (359 entries) and Rajasthan (7,048 entries) - own name -> verified, wrong name -> name_mismatch, unknown number -> not_found.

## Bar Council verification, phase 2 (live councils) — 2026-11-11
- `bar-councils.test.ts` 15/15: added 2-digit years (KAR/123/85 = 1985), glued prefixes (MS1234/2019), alphanumeric prefixes with padded numbers, exact match for unparseable numbers, inactive statuses (Death, Retired, Voluntary Suspended, Transfered, Non practice), and parsers for Karnataka JSON, Gujarat {Data}, AP HTML table (fixtures shaped like the real replies, made-up people).
- Live check against the councils (one real roll entry per council held in memory, nothing stored): Karnataka own name -> verified, wrong name -> name_mismatch; Gujarat same; AP own name -> inactive (entry listed "Died"), wrong name -> name_mismatch.
- Found: Kerala's directory returns 405 to any non-browser client and MP's firewall blocks automated POSTs; both left as "no automatic check" (not worked around). UP's reply showed no result table for test numbers, so UP stays "coming soon".

## Bar Council verification, phase 1 (Tamil Nadu) — 2026-11-11 (features/bar-council-verification.md)
- New `bar-councils.test.ts` 8/8: enrolment parsing/equality (prefix, leading zeros, separators, year), name matching (initials, titles, run-together, different person rejected), TN payload reading (list and `{record}`), verify only on number + name, nameless row proves nothing, council list sanity. Passed first run.
- Live page dry run (bctnpy.org, nothing submitted, no OTP sent): every selector the service uses exists; search defaults to "Enrolment Number".
- Not run: a real end-to-end TN check (needs a real enrolment number + the advocate's phone for the council's OTP). The council's result keys (fullName, bcteno, bcteDate, status) come from its page code, not a live response.
- Regression: API unit 882 pass / 1 fail (`anthropic-failover`, pre-existing, see 2026-11-10); web tsc 0.

## Co-Counsel lockdown — 2026-11-10 (features/co-counsel-lockdown.md)
- New `co-counsel.integration.test.ts` (local PG16, throwaway schema): 13/13 — AC1 guest gets no firm-A case/document/client via firm-scoped services, guest view shows shared notes only, other case 404; AC2 forwarded link refused for another verified number (incl. new-account path: no stray account); AC3 existing user accepts onto own firm, single use; AC4 revoke → case page/list/chat gone, firm member unaffected, only requester/head; AC5 leave; AC6 chat from grant date only; AC7 expiry; AC8 cross-firm existingUserId → 400; AC9 teammate handoff unchanged.
- `co-counsel.service.test.ts` 12/12 (incl. `assertClaimant`). Passed first run; no logic fixes needed.
- Regression: API unit 874 pass / 1 fail (`anthropic-failover` xAI case — uncommitted anthropic-client.ts change, not this feature); API integration 62/64 (0042 migration not idempotent; signUp role=group tier 'Firm' vs 'Practice') — both unrelated, see clean-checkout check below; web 79/79 (untracked e2e/landing.spec.ts picked up by vitest).
- Clean checkout of ddad447: API unit 875/875, web 79/79, web tsc 0. The 2 integration failures also fail on parent cf59a82 (pre-existing). Clean tsc caught 2 type errors in the new integration test (destructuring a possibly-undefined row); fixed in the follow-up commit, 13/13 still pass.

## Mobile live web (2.2, versionCode 13) — 2026-11-04, Samsung via adb
- Pass: 2.2 opens the live site; the launch splash plays (Powered by Sirah Digital, courtroom), then the current welcome screen (no landing page).
- Pass: airplane mode → bundled offline.html "Can't reach DifAi / Try again".
- Pass: Play API access: `scripts/play-publish.mjs --status` lists tracks; 2.2 uploaded to internal, then production.
- Found: the phone's Play install was still 2.0.2 (Play-signed); a sideloaded build can't be updated by Play, so testers must uninstall first.
- Not run on device: Google sign-in, app lock, dictation, PDF download (unchanged native code; same web bundle as 2.1-preview.3).

## Dictate in the Android app — 2026-11-03
- User report: Dictate showed "Listening" but no text (WebView has no Web Speech API). Fix: useDictation uses the device recogniser via @capacitor-community/speech-recognition 7.0.1 on native; restarts per phrase until stop; silence keeps listening; mic refused exits; 3 real failures give up. Tests lib/__tests__/dictation-native.test.ts 4/4; web 70/70; tsc clean. 2.1-preview.3 (versionCode 12) installed; on-device speech check pending (user).

## W1 root cause + fixes — 2026-11-03
- Prod API log: `Claude API 400: Your credit balance is too low` on every intake extract → empty extraction → engine "not generated", no missing list → misleading "I need a little more". AI drafting was down for all users. Needs Anthropic credit top-up (user).
- Fix (uncommitted, see below): `isAccountFailure` + `AiUnavailableError` (lib/anthropic-client.ts); intake extract/classify rethrow on account failure; drafting routes → 503 `ai_unavailable`; app shows "AI drafting is temporarily unavailable"; draft error scrolls into view (was under the dock). Test: lib/__tests__/account-failure.test.ts 3/3; API intake/drafting/research/anthropic 200/200; web 66/66.
- W4 fix (uncommitted): `GET /research/status` → `{ ask }`; Research screen hides Ask Lex.AI and opens on Search statutes when false (older API → unchanged).
- Committed: 576b5d0 (mobile app). Backlog committed feature by feature, each verified in a clean checkout of its own commit (api+web tsc, api+web tests; engine pytest for the engine commit): 93d818b engine (1,679 pass), dbc14d2 judgments corpus, c2a62c0 drafting quality, e545c58 platform fixes, 6480f50 AI-unavailable/research/Draft fixes — api 63/63 files, web 9/9 at the top.
- Found while splitting: main had 3 failing tests (code committed without its tests: India-only phone, intake attachments); and intake/compose suites only passed with a real ANTHROPIC_API_KEY in .env (key pool read at import) — fixed with vi.hoisted dummy key.

## Mobile E2E re-run — 2026-11-03, 2.1-preview.2 (versionCode 11), same device
- Fixed + verified on device: N4 notifications sheet (bottom sheet, back/tap-outside close, stays on page); Draft keyboard (no autofocus on touch; dock + FABs hide while keyboard open); M12 (no Upgrade/See plans/plan picker/Dodo copy in the app; free-plan strip hidden); font size change no longer restarts the app (same pid, no relock; new size applies on next open). Web suite 66/66, tsc clean on changed files.
- W2 pass (Cause List PDF → Android share sheet). W3 pass (diary entry added then deleted; nothing left). L4 pass (user signed in with Google on this build).
- W4 fail (live): Ask Lex.AI → 501 "isn't configured on this deployment" — judgments corpus not live on prod (0098 / JUDGMENTS_SEARCH pending approval). Known gap, but the tab is shown to everyone.
- W1 fail (live): complete s.138 notice brief → no draft; generic "I need a little more… Submit again" with no missing-fact list (fallback path DraftBotModal.tsx:515 = engine returned not-generated with no outstanding labels). Message renders below the button, hidden behind the dock, no scroll-into-view; red tinted box. No saved draft left behind; intake session may remain server-side. Needs prod engine log check.
- New minor: diary form opens with matter suggestions already dropped over the label; picking a matter fills CNR with internal "TEMP-…" id; delete icon next to FAB; Court Fee "% of ₹" field shows "5" (too narrow), state defaults to Maharashtra; Mock Arguments says "open in Chrome" inside the app; Client Messages desktop split pane; Leads/Tasks are drag-only boards.
- Still needs the user: L11 (turn app lock off/on — fingerprint) and Dictate speech-to-text (voice). Not opened: Clause Bank (opened, no errors, not inspected), Sanhita, Physical Docs, Closed Matters.

## Mobile E2E on device (MOBILE-E2E-TESTS.md) — 2026-11-03, 2.1-preview, Samsung SM-E075F Android 16, live account
- Pass: L1 L3 L5 (first frame 0.55 s, prompt after splash) L6 L7 L8 L9 L10 · N1 N3 N5 N6 (tablet layout, no reload) · M1–M8 M10 M11 · R1 (recovers when online) R3 (no crash/ANR, 176 MB).
- Fail N4: notifications panel opens clipped under the top bar and can't be closed (back navigates instead; tap-outside/Esc do nothing; stays across screens). Cause: `.topbar` backdrop-filter makes the phone bottom-sheet's `position: fixed` resolve against the 60 px top bar.
- Fail: Draft composer autofocuses → keyboard on entry; bottom dock floats above the keyboard, covering the box and Attach.
- Fail (Play policy) M12: Plan & Billing shows Dodo/UPI checkout copy and a plan picker inside the Play app.
- Issues: changing phone font size reloads the app (fontScale not in configChanges) → state lost + relock; AI usage shows raw "0 / 1000000"; plan called Free / Trial / Solo in different places; duplicate add buttons (FAB + top button) on Cases, Clients, Tasks, Invoices, Documents; FAB covers filter chips; desktop wording on phone (Esc/↑↓ hints in search, "Click a day", "Drop a contract here", "Drag a card"); offline Cause List shows 0/0/0 counts beside the error; splash ceiling fade not visible on device.
- Not run: W1–W4 (live writes, no approval), L4/L11 (need user), Dictate speech-to-text (needs user voice), N2 partly (14 of ~25 menu screens opened).

## Mobile — launch splash (visual; scratchpad shoot-splash.mjs, 390 px frames at 0.25–2.9 s)
- 2026-11-03 - frames reviewed: Di → DifAi slide, dot drop, gavel strike, fans, Powered by Sirah Digital; gone by ~2.7 s. Fixed after review: floating fans (ceiling + long rods), dais box overlapping the advocate (now a step), hairline gap in drawn circles (dash 1.05). Web suite 66/66; tsc clean on changed files.
- Not automated: cold start on a device; lock prompt after the splash.

## Mobile — biometric lock (apps/web/src/lib/__tests__/app-lock.test.ts)
- 2026-11-03 - 10/10 pass (relock at 60 s, cold start signed in/out, PIN screen not counted as leaving, unlock ok/cancel/retry, no-screen-lock phone, turning off needs unlock, lock off, sign-out). Web suite 66/66; tsc clean on changed files.
- Not automated: on-device check (real prompt, back button exits, recents thumbnail blank on Android 13+). Do on the 2.1 APK.


## Drafting quality (suite of 46 briefs; scratchpad suite.mjs)
- 2026-11-08 - r16 (after 8efbbe4) graded 76 Competes / 6 Close / 1 Not yet of 83 - same count as r15 but different formats slip each run (AI extraction/compose variance: SLP impugned date missed, DV fell back to the plain skeleton, indigent schedule dropped, execution employer, specific performance refund, criminal revision 5(a), substituted service affidavit prayer). Every format except indigent_application has reached Competes in at least one round. Test rows cleaned (1,930).
- 2026-11-08 - r14 71/10/2 (run-to-run variance + 4 real bugs) -> fixes 945785b (deterministic place fallback, lettered grounds, payment mode, ejectment schedule, call-for-records case, HRCP classifier) -> r15 graded 76 Competes / 7 Close / 0 Not yet of 83. HRCP own-use clause left uncited on purpose (post-2022 s.21(2) lettering unverified). Last 6 handed to one agent.
- 2026-11-08 - r13 (after wave 3, 4 agents; ea3c9d2) graded 83 formats: 72 Competes / 11 Close / 0 Not yet (r12: 48/32/3). No draft contains a bare "[to be drafted]" (settleGaps + RESTATE after REPAIR). Last 11 (amendment IA, batta, s.256, succession certificate, writ petition, call-for-records, HRCP, consumer (regressed), condone delay, indigent, s.80) handed to one agent. Engine 1,957, API 716 passed.
- 2026-11-07 - r12: suite widened to all 83 drafting formats (46 + 37 deeds/court forms; briefs-all.json). After waves 1-2 (8 parallel agents, merged b215b8c) graded 48 Competes / 32 Close / 3 Not yet. Merge lessons: regenerate engine-doc-contract.json once after merging (separate regenerations merged textually and dropped fields -> r11 type errors); MACT 500 on unset dependants fixed. Wave 3 (4 agents) on the remaining 35.
- 2026-11-07 - r10 (2 repairs, retried splice, dates sweep) graded: 12 Competes / 24 Close / 10 Not yet; 42/46 composed (r9b 39). Not yet 12 -> 10 (contempt, maintenance, summary suit up). Anticipatory bail was dated with the offence-date stand-in (application_date unset): fixed, re-drafted r10b dated today -> Competes again, so 13/23/10. Still flipping run to run: contested divorce (plain draft), amendment IA.
- 2026-11-07 - r9b (date + stated-placeholder fixes) graded: 13 Competes / 21 Close / 12 Not yet (r8: 12/22/12). r9 itself was void: the VS Code extension updated mid-run and ~20 AI calls failed. New Competes: amendment IA, permanent injunction (schedule filled), counter affidavit, written statement; ejectment Not yet -> Close (dates right). Regressions are compose falling back to the plain draft (contempt, DV, contested divorce), not the date change. Remaining: compose fall-backs vary run to run; extractor still misses some given dates (summary suit, consumer).
- 2026-11-06 - r8 (after 9c5cb58) graded: 12 Competes / 22 Close / 12 Not yet (r7: 9/19/18). "[to be drafted]" files 30 -> 9; no doubled "Crime No." or broken "pleased to To". New Competes: anticipatory bail, DV, substituted service, general notice; permanent injunction slipped to Close (schedule left as a gap). Top remaining: cause-of-action/lease dates set to the drafting date (ejectment, plaint, consumer); placeholders for facts the brief gave (district, deponent, court, schedule).
- 2026-11-06 - fixes for the 3 systemic r7 defects: compose restate pass now fills or names every "[to be drafted]" (compose test), shared relief_clause() for free-text prayers (5 cases), bail pipelines strip a "Crime No." prefix (service test). API 694 passed, 4 skipped; engine 1,738 passed in both copies. Live re-run + re-grade pending (dev stack needs a restart).
- 2026-11-06 - r7 graded (4 parallel senior-advocate reviewers, round-6 rubric): 9 Competes / 19 Close / 18 Not yet. Competes: contempt, O.39 R.2A, regular bail, s.138 notice, judicial separation, permanent injunction, RCR, transfer petition, s.106 notice. Top systemic defects: stray "[to be drafted]" in 30/46 drafts; placeholders for facts the brief gave; broken prayer sentences; "Crime No. Crime No." (anticipatory bail does not use bare_crime_no). Regressions vs r6: counter affidavit, contested divorce (Not yet); anticipatory bail, s.138 complaint, succession certificate (Close).
- 2026-11-05 - r7 (6 drafts in flight, worker pool; AI via Claude Code, no API credit): all 46 drafted in ~15 min. 33 engine+composed, 3 plain engine, 10 AI fallback.
  - Root causes of the 10 fallbacks: draft-now never re-sent its own pre-filled gaps (anticipatory bail, maintenance); a missing motion/quit date took the first date on record (mutual first motion, s.106); WS/counter with unanswered paras or no para count; extractor did not derive counts/categories the brief fixes (consumer purpose, MACT employment).
  - After fixes, re-runs r7b-r7e: 7 of the 10 now draft on the engine and compose (anticipatory bail, mutual first, s.106, counter affidavit, maintenance, consumer); WS and contested divorce draft on the engine but compose was rejected (plain draft). Still AI fallback: HRCP (demand-notice service date not extracted), MACT (claimed total != computed total; decision pending).
  - Tests: API 691 passed, 4 skipped (new: motion/quit date fill; first-call refusal re-drafts on the engine - fails without the fix). Engine: tests/service/test_para_reply_gaps.py (2), both copies.
  - 2026-11-06 MACT: claimed total != computed now pleads the computed total with a chat note (user's choice); r7i: engine+composed, para 8 and prayer both Rs. 87,10,000. API 693 passed, 4 skipped. Dev route broke after a VS Code extension update (old claude.exe path): now falls back to the newest installed extension (claude-code-dev test).
  - Regression found by the full engine suite: the blank (empty-format) counter affidavit / WS hung, because the gap-fill wrote 99,999 "not admitted" paragraphs for the blank's int sentinel. Fix: skip the gap-fill for the sentinel; test_blank_and_lawe_library passes.
- 2026-11-03 - r6 (Madras layouts + fixes; judgment search off) graded 44: 6 Competes / 18 Close / 20 Not yet.
  - Competes: anticipatory bail, counter affidavit, contested divorce, permanent injunction, succession certificate, s138 complaint.
  - Top defects: engine-route "[to be drafted]" holes and prayers that miss reliefs; wrong Date line; computable sums left blank; State or co-respondents missing; affidavits only noted.
  - Adjournment and general notice errored twice (transient start-auto failures; under investigation).
  - Fix since: a RESTATE pass (cut sentences are rewritten once without the untraced detail). Compose tests 26/26.
  - Test data cleaned: 199 matters / 747 fact_sheets rows for firm@lexdraft.com. 2 patta-writ matters kept (may be the user's own).
- 2026-11-03 - r4 graded by a senior-advocate reviewer: 6 Competes / 15 Close / 25 Not yet. Engine 1,570 passed (both copies). API 680 passed, 4 skipped.
  - Root causes fixed: the enum placeholder 500; raw enum codes in the plaint; account dates stripped; whole compose lost to a filled gap or a Rs. 0 sentinel; splice refused multi-line paragraphs; mutual divorce mis-classified.
  - Judgment search timed out during r4 because the embedding backfill was hogging the CPU. The backfill is paused for suite runs.
## eFiling (apps/api/e2e/efiling*.e2e.ts)
- 2026-11-03 - Sign In compact + State list fix: login-ui, efiling, multi-advocate 62/62. Repro on the dev site: State list empty only when /portal/states failed once (API restarting); now retried 30x every 2 s, and a final failure says so.
- 2026-11-03 - redesign step 1 (shell, sections, Sign In card): 189 passed, 1 skipped.
  - Failures found: the new section/screen tabs collided with the wizard's own tabs ("Applications" twice); tests now look for tabs inside the screen (`.efiling > section`). Old portal "Case Filing" menu step removed from the Dashboard test.
  - Screenshots light/dark 1440 + phone 360 reviewed: fixed wrapped PillNav clipping corner pills (rounded overflow) and the captcha row breaking at 360.
  - `E2E_SCHEME` / `E2E_WIDTH` added to efiling-login-ui for dark and phone shots.
- 2026-11-03 - portal Sign In + review fixes: 189 passed, 1 skipped (preview, on request only); DB rollback clean.
  - New: a second Sign In leaves a live session alone (multi-advocate); one-step Sign In wrong captcha -> retry, duplicate login -> logged in (portal flow).
- 2026-11-03 - Land Records government template: flow fixtures 11/11 (patta print now keeps a header the site's print CSS hides); mocked-API UI check: result shows the PDF page, not the parsed table.

## Drafting efficiency (features/drafting-efficiency.md) — 2026-11-07
- apps/api/src/middleware/__tests__/rateLimit.test.ts → apiIpLimiter: 3 new tests (polls don't consume the IP budget; polls answer after it is spent; only GET on the exact path is exempt). 7/7 pass.
- Mutation check: with the `skip` removed, 2 of the 3 fail (the third guards the other direction).
- Engine workers: uvicorn with WEB_CONCURRENCY=2 started 2 server processes; 6 concurrent /healthz → 200 ×6; /v1/doc-types → 200. Engine code unchanged, so pytest not re-run.
- Live edits engine-only: intake.service.test.ts +2 (compose:false skips compose; never falls back to the AI draft when blocked), routes/__tests__/drafting-engine-only-edit.test.ts +2 (only compose:false + draftNow:true skips the limiter). 55/55 in the intake suites; mutation check: reverting either service change fails its test. LiveDetailsPanel: typecheck only (web has no DOM test setup).
- Civil-suit review (2026-11-07): engine tests/service/test_civil_suit_review.py +22 (one per defect, drafted from the suite briefs via /v1/draft); goldens updated for plaint, summary_suit, ejectment, specific_performance, consumer_complaint, indigent_application (intended text only); test_plaint interest tests updated (no longer 'statutory'). Engine 1760 passed; API vitest 705 passed; tsc clean.
- 2026-11-07 - r13 fixes: engine tests/service/test_r13_competes.py +12; API intake-compose +3 (labels in order, no estimated delay, account numbers). Updated (decision change, not weakening): hrcp own-occupation tests in test_r12_civil_quality / test_phase3_coverage (no clause (g) / verify note), indigent R1/R2 string (adds parentage gap), s80 bare-ground test (no-notice facts state the ground; unknown ground stays a gap).
- 2026-11-08 - r14 fixes: engine tests/service/test_r14_competes.py +8 (1977 pass; ejectment golden updated for the schedule); API +7 (engine-field-map place/flags, intake-compose lettered grounds, dated gaps, registration, plaint count) - 726 pass, tsc clean.

## Deadline alerts (features/limitation-alerts.md, task-alerts.md) — 2026-11-08
- apps/api/src/services/__tests__/deadline-alerts.test.ts: 10 pass (limitation days 90/30/7/1/0 only; each task priority fires on exactly its days; tones + email flags; IST date at 00:30 IST; owner vs firm-admin recipients; a second run the same day sends nothing).
- Both alert SELECTs run read-only on the local dev DB (PG16): valid on the real schema (1 limitation due locally).
- 2026-11-08 - r16 checklist fixes: engine tests/service/test_r16_checklists.py 15 tests (test_<format>_<item>, one per FAIL item); goldens permanent_injunction, divorce_mutual_first, s138_notice_single_cheque regenerated (intended wording only); 2020 pass. API: test_writ_petition_dated (replaces the r10 "[day to be provided]" assertion, user's r16 decision) - 749 pass, tsc clean.
- 2026-11-08 - r17 checklist fixes: engine tests/service/test_r17_checklists.py 5 tests (test_<format>_<item>); r16 writ asserts updated to the new period wording; goldens s138_complaint, s138_complaint_tn_full regenerated (limitation para only); 2025 pass. API: r17 must-plead block +5 - 753 pass, tsc clean.
- 2026-11-08 - b1 criminal checklist fixes: engine tests/service/test_b1_checklists.py 22 tests (test_<format>_item<N>, one per FAIL; appeal item10 pins Art. 115(b)(i) for the High Court and (b)(ii) for Sessions); asserts that pinned the leftovers (him/her for a Mr. accused, 'the sureties is', 'C.C. / Crime No.', unmarked inferred quash sections) updated; 8 tn goldens regenerated (reviewed: only the b1 changes); 2048 pass incl. template drift. API: withBriefSignals +2, quash must-plead +1 - 756 pass, tsc clean.
- 2026-11-08 - b3 checklist fixes: engine tests/service/test_b3_checklists.py 14 tests (test_<format>_item<N>, one per FAIL item); goldens divorce_contested_cruelty, judicial_separation, restitution_conjugal_rights, maintenance, dv_application, mact_claim_death regenerated (intended wording only). API: b3 must-plead block +7 - 760 pass, tsc clean. Engine 2038-2040 pass; full runs show 1-2 different flaky fails in untouched formats (r17 writ item10, round6 transfer_petition affidavit, criminal_appeal arrays), each passing alone.
- 2026-11-08 - b4 checklist fixes: engine tests/service/test_b4_checklists.py 9 tests (test_<format>_item<N>); r13 batta test updated (unknown side is now a named gap, not Plaintiff - requirement changed); tn_forms copy-application asserts now expect the named rule gap; goldens general_notice, tn_coding_sheet_original/criminal, tn_copy_application, tn_summons_civil regenerated; 2035 pass. API untouched.
- 2026-11-08 - b2 civil checklist fixes: engine tests/service/test_b2_checklists.py 27 tests (test_<format>_item<N>, hrcp 6 skipped by decision); r10 condone-delay affidavit assert moved to first person (it pinned the third-person slip); goldens ejectment, indigent, o39_r2a, slp_civil, slp_criminal, specific_performance, substituted_service, adjournment regenerated (intended wording only). API: b2 block +3 (settleGaps qualified gap, whole-citation strip, must-plead) - 756 pass, tsc clean.
- 2026-11-08 - r15 fixes: engine tests/service/test_r15_competes.py +28 parametrised (every r12-r15 wording; 1996+ pass); API +7 (intake-compose r15 block, engine-field-map affidavit authority) - 733 pass, tsc clean.

## Contract Review provider — 2026-11-08
- apps/api/src/services/__tests__/review-provider.test.ts: 4 pass (default stays on Claude; openai + key calls only OpenAI and logs provider openai; openai without key fails and calls no model; REVIEW_PROVIDER beats a request asking for Anthropic). Mutation check: removing the missing-key guard fails test 3. No live API call (testing rule).
- 2026-11-08 - b1-b4 v2 checklist fixes: engine tests/service/test_b_v2_checklists.py (test_<format>_item<N>, one per FAIL item, plus the writ detenu doubling); updated by changed requirement: test_plaint contractual-without-document (needs facts stating an agreement now), test_civil_suit_review 18% (rate claimed), b2 SLP index (impugned judgment is P-1), bail-forms surety documents (joined with 'and'); goldens regenerated for the supporting affidavits, 18-month line, SLP index, MACT indemnity, s.106 wording, s.138 reply. API: correctLawSlips (s.106 month-end, interest-as-principal), settleGaps stubs, withBriefSignals backfills, must-plead lines.

## Choice fields no longer refuse a draft — 2026-11-08
- `tests/service/test_enum_tolerance.py`: 15 passed. Blank/off-list divorce basis derived from the stated places, gap when none is in the court's town, valid values kept; DV category read from the incident.
- Full engine suite 2133 + 7 passed after a test-only fix (wrong line match). API 803 passed; 1 failure is `anthropic-failover`, caused by another session's uncommitted `anthropic-client.ts`.

## Last checklist re-drafts — 2026-11-08 (Claude Code route)
- Re-drafted: divorce_contested, dv_application, counter_affidavit, s138_complaint, writ_petition. All on the engine, none on the AI fallback.
- Rechecked only the failed items, plus the added facts the reviewer listed: divorce 13, DV 14, counter 4 and 13, s138 11, writ 13 pass. No full re-score by an independent reviewer. Drafts: `benchmark-h2h/difai-v4/`.
- Counter-affidavit `stance` was a third case of the same refusal: `test_enum_tolerance.py` now 18 passed; engine service + pipelines 1405 passed; API 804 passed, 1 failure (`anthropic-failover`, another session's uncommitted edit).

## Attached formats: blanks fit their sentence — 2026-11-08
- `test_attached_format_fit.py` 14 passed, `blank-sentence.test.ts` 4 passed. Engine 2157 passed; API 808 passed, 1 failure (`anthropic-failover`, another session's uncommitted edit).
- Word formats re-run on the Claude Code route (`benchmark-h2h/attached/v2/`): all 5 drafted; figures, ordinals, typed clause numbers, subject line and demand sentence now correct. Left: RTI addressee still repeats "Public Information Officer"; compromise heading "THE DISTRICT MUNSIF COURT". Read by me, no independent re-score.
- PDF/scan NOT tested: the first of 3 permitted API reads was refused by Anthropic (400, credit balance too low on the local key), so the run stopped. Samples ready in `benchmark-h2h/attached/formats-scan/`; runner `attach-scan.mjs`.
- PDF/scan/photo now tested on the Agent SDK route, no API (`benchmark-h2h/attached/scan-v1/`): digital PDF, scanned PDF and JPG photo all drafted; facts, figures, ordinals, typed numbers correct. Not covered: the production API read path (needs key credit).
- Slip fixes re-drafted (`attached/v3/`, suite-fix1): compromise heading, RTI repeat, s138_reply capital and place, hrcp para 12, general_notice para 6 all clean; condone_delay and indigent keep their named gaps. maintenance now asks the advocate to confirm "not living in adultery" (composer's choice, varies by run). Engine 2161 passed; API 812 passed, 1 failing (`anthropic-failover`, another session's uncommitted edit).
- OpenAI backup for the format reader, real run with Anthropic refusing for no credit (`benchmark-h2h/attached/api-read-v1/`): digital PDF, scanned PDF and JPG all read on gpt-5.5, engine check ok, 0 problems. Found: letterhead read as fields; reader prompt now forbids it (not re-run on OpenAI, call limit reached). Anthropic's production read still untested (no credit; count_tokens refused too). API 816 passed, 1 failing (`anthropic-failover`, another session's uncommitted edit).
- Open drafting F1 (picker): real routing check on the Agent SDK route, 83 known briefs + 30 out-of-list briefs: 113/113 (the two recall-warrant labels name the same document and count as one). Older wrong-picks fixed: warrant of arrest, default bail, application for issue of summons. Habeas corpus and promissory-note recovery are built-ins, so test briefs corrected. Unit: `intake-keyword-guess`, `intake.service`. API 830 passed, 1 failing (`anthropic-failover`, another session's edit).
- Open drafting F2 (flow): unit `open-draft.service` 13 tests (blueprint, style model, repair, cut-off continuation, bad JSON, forgery refusal, follow-up, fill-in blanks kept). Real samples on the Agent SDK route: family settlement, partition suit, s.34 petition, NDA, minor executant, IPC-after-2024 complaint all drafted in 100 to 220s. Traps caught: old code moved to BNS with a warning; minor executes through a guardian with a warning. Bug found and fixed: markdown cleanup was removing fill-in blanks.
- Open drafting F3 (law safety): unit tests in `open-draft.service`, 20 passing: memory-recalled judgments removed even with a citation, listed ones kept unmarked, unconfirmed provisions listed with their Act, invented dates and figures sent to repair then reported, misnamed Acts sent to repair. Real-draft check is in F6.
- Open drafting F4 (Word layout): `test_compose_docx` 7 passing: deed laid out as a deed, notice closing not a heading, no kind / pleading / unknown kind keep the court layout.
- Open drafting F5 (screen): real browser run, light and dark: label and notes show after drafting and with the popup closed; preview renders the document. Unit: `open-draft-note` 4, reopen via `load` makes no model call. Web 74 passed (`e2e/landing.spec.ts` is another session's Playwright file picked up by vitest). Known limit: browser reload clears unsaved drafts, as for every format.
- Open drafting F6 (proof), `benchmark-h2h/open-drafting/`: 30 briefs for documents with no format, checklists written before any draft, marked by three reviewer agents from memory of the law. Round 1 blind against a plain one-shot AI on the same model: DifAi 243/264 (92.0%), plain 245/264 (92.8%), invented facts 32 vs 53, wrong law 16 vs 13, reads like an advocate 28 vs 26 of 30. Root causes fixed: today's date written as the document date and allowed by our own check, inferred places, computable figures bracketed, saved limitation pleaded, sub-section slips, wrong notes. Round 2, same 29 briefs, DifAi marked alone (not A/B): 240/253 (94.9%) vs plain 92.9%, invented facts 6 vs 49, invented judgments 0, wrong law 15 (mostly in advocate notes) vs 13, reads like an advocate 28 of 29. Not met: zero invented facts, zero wrong law. Picker: 1 wrong pick in round 2 (declaration suit), fixed; then 30/30 three runs and 83/83 known. declaration_suit re-drafted, not re-marked. API 853 passed, 1 failing (`anthropic-failover`, another session's edit); engine full suite passed.
- Attached formats on Anthropic with the new key, OpenAI backup off (`benchmark-h2h/attached/api-read-anthropic/`): digital PDF, scanned PDF and JPG all read on claude-sonnet-5-5 in 11 to 19s, engine check ok, 0 problems. Letterhead kept as printed text, reference pattern "SA/{{ ref_no }}/20__" kept, typed clause numbers kept. Open point: the compromise memo's terms became a list, so the printed costs clause may not be numbered 4 (the reader flagged this itself). Reads only; no draft built from them.
- Attached formats, full drafts with the latest code on the Agent SDK route (`benchmark-h2h/attached/v4/`, `scan-v2/`): all 8 drafted (5 Word, typed PDF, scanned PDF, photo) in 26 to 49s. Every fact from each brief in the right blank; figures, ordinals and typed numbers right; compromise heading and costs clause right; RTI repeat gone; letterhead kept. Left: blanks are marked three ways ("____", "[DATE TO BE CONFIRMED]", "[... to be provided]").
- Blank styles: a stand-in date now reads "[date to be provided]" (was "[DATE TO BE CONFIRMED]"), the same style as every other gap, so the screen's missing-details check catches it. "____" stays only where the format itself prints a hand-filled line. `intake.service` 54 passed; API suite as before.
- Deploy 2026-11-10: the server engine image runs Python 3.11 and failed to start on a 3.12-only f-string (backslash in an expression) in `adjournment_petition.py` from 6363125; local dev runs 3.14, so tests never saw it. Fixed, and `test_py311_syntax` now fails on any such f-string (checked failing before the fix).

## Questions in the Draft box — 2026-11-10 (Claude Code route)
- Unit: intake 64/64 (question answered, no matter; brief flagged as question still routes; "Can you draft …?" drafts; looksLikeQuestion 7 cases), open-draft 24/24 (answer: judgment removed, unconfirmed provision listed; confirmed one not), web QuestionAnswerNote 2/2.
- Live (local API, Agent SDK): 12/12 questions answered, 0 matters created (before: 0/12, 8 wrong intakes, 4 paid open drafts). Spot-checked law: BNSS s.482, CPC s.148A 90 days, A&C s.34 3 months + 30 days, TN Court-Fees Act s.37 — correct; promissory note answer hedges on the Article number.
- Regression: route-check 113/113 (83 known + 30 open). Full API 865 pass; 1 fail = anthropic-failover, caused by another session's uncommitted anthropic-client.ts. Web 76/76.
- Found during the run: the dev API was serving stale code until the stack was restarted (OneDrive tsx watch).

## Check what's missing — 2026-11-10 (Claude Code route)
- Unit: check-brief 5/5 (label kept to list, ≤6 trimmed items, question → none, no-rewrite + injection rule in prompt, non-JSON safe); BriefCheckNote 3/3.
- Live: 4 briefs (s.138, loan notice, sale deed, a question) → right document, concrete missing facts, none already given; ~12 s each.
- Regression: API 870 pass (1 known anthropic-failover fail from another session's uncommitted anthropic-client.ts); web 79/79.
- 2026-11-11 - Land Records sketch + Tamil fix: flow fixtures 12/12 on Playwright's headless shell AND full Chromium (CHROMIUM_PATH, as prod). New: single-use sketch PDF is kept byte-for-byte, served once.
- 2026-11-11 land-records e2e 13/13 (headless shell + full Chrome); new: blob-embedded sketch window -> exact PDF.
- 2026-11-11 land-records e2e 14/14 both browsers; new: trailing blank page trim (checked on a real Patta print: 2 -> 1 page).
- 2026-11-11 land-records e2e 15/15 full Chrome (14 + 1 skipped on headless shell: embed needs a PDF viewer); fixtures now page-level routes.
- 2026-11-11 ai-cost-efficiency: `intake-effort.test.ts` 7 pass (effort low for classify/phrase on CLI and API; extract and checkBrief send none; switch off sends none; pre-5 models send none; gpt-5.5 priced $5/$30). Quality gate, dev route, 12 briefs b1–b4, default×2 vs tuned: classify 12/12 same, phrase 24/24 questions; extract at medium lost `case_ref` on recall_petition (cc_no took the full ref) → extract kept at default. API 900 passed, 1 failing (`anthropic-failover`, another session's uncommitted anthropic-client edit).

## Pricing v2 phase A — 2026-11-11
- `apps/api/src/services/__tests__/pricing-v2.test.ts`, 17 tests, all pass. They cover AC1 (intake counted once; a new doc counts; gathering/refused don't; DB insert ignores a repeated key), AC2 (Solo #51 refused with reset date), AC3 (free 30), AC5 (seats 5 → add-on qty 3; seats 2 → no add-on; webhook qty 3 → seats 5 + MRR; unknown add-on keeps seats), AC6 (1, 9 and 2.5 → 400; fewer seats than members → 400) and AC8 (API prices/GST/limits; web SIGNUP_PLANS equals billingPlans()).
- `billing.test.ts`: the Practice yearly price assertion was changed from 3999 to 2399. The price changed on purpose; the test was stale.
- Full API suite: 917 pass. 1 failure, `anthropic-failover` "answers from xAI", comes from other uncommitted work in `anthropic-client.ts`, not this change. It was checked in a clean worktree (see CHANGELOG).
- Not automated: AC4 (redraft/review/ask/research never call `countIntakeDraft`; checked by grep), AC7 (the migration only lowers the floor function; the trigger only raises seats), AC9 and AC10 (UI: the meter is on /app/billing, Android shows it without buy buttons).


## Back across tabs — 2026-11-12
- Unit: `apps/web/src/hooks/__tests__/useUrlTab.test.ts` (4) — tab read from ?tab=, default when absent, unknown ignored, custom key (?mode=). Pass.
- Browser (Playwright, mocked API): Settings Account→Letterhead→Privacy, then Back ×3 → Letterhead, Account, previous page; Land Records Services→My applications, Back ×2 → Services, previous page. No page errors.
- Regression: web vitest 14 files / 83 tests pass; tsc clean.

## SEO pages (F1 prerender, F2 technical, F4 CTR rules) — 2026-11-13
- `apps/web/seo/seo.test.mjs` + `claims.test.mjs`: 79 pass. Covers title ≤60 / description 120–155 / answer 40–70 words, canonical + single h1 + JSON-LD per page, sitemap = published pages only, llms.txt, 404 noindex, every App.tsx route prefix still served the app shell, no slug swallowed by an SPA route, landing links every page, Android build skips prerender.
- Failures found: 5 descriptions over 155 chars (Google truncates) → rewritten.
- Real nginx 1.27 in Docker against a real build: 13 SPA routes 200, 8 pages 200, `/nope` and `/wp-login.php` 404, llms.txt text/plain, sitemap text/xml. Found and fixed: `/faq/` was 404 → 301 to `/faq`; the 301 used an absolute http URL (would double-hop behind TLS) → `absolute_redirect off`.
- Landing footer link → `/faq` does a full page load (not swallowed by React Router). Phone 390px: no horizontal scroll.
- Full web suite: 169/169.
- 2026-11-13 guides (F3, drafts): CTR + render tests now run on drafts too; each guide must cite India Code / eCourts sources, show Last checked + Report it, carry Article schema, and link a real DifAi page. Failure found: Section 80 and cheque bounce guides linked no DifAi page → links added. Web suite 204/204.

## Razorpay billing — 2026-11-13 (features/razorpay-billing.md)
- `razorpay-billing.test.ts` 25 tests: AC1/AC4 checkout plan + seats + GST amount, plan reuse, invalid/below-member seats, owner-only; AC5 plan change (start_at, replaces, cancel at cycle end); AC1/AC3 webhook plan/seats/MRR/renewal, first charge not a renewal, later charge renewed, AC2 redelivery no-op, unknown plan skipped; AC7 halted, cancelled keeps paid time, ended Solo back to free, old replaced sub ignored; pay page + callback signature; AC9 test key ignored in prod. All pass.
- `billing.test.ts` (Razorpay webhook signature) 5 + `pricing-v2.test.ts` 8: pass. Dodo-only tests removed with Dodo.
- Full API suite in a clean worktree: all pass (see commit).
- Test-mode run with the owner (2026-11-13), local app + tunnel: Solo ₹1,499 and Chamber 3 × ₹4,599.64 paid with UPI success@razorpay; checkout return worked. Chamber run 3: webhooks 200, firm -> Practice active, 3 seats, renews 13 Dec, MRR 3,898, one `subscription_active` event (first charge not counted as renewal).
  - Found: webhook saved without a secret -> Razorpay sends unsigned events, and its RETRIES of those stay unsigned even after a secret is added (signature fixed at event creation). Fix = set the secret when creating the webhook; stuck test subscriptions cancelled and re-bought. Added a log line saying which signature part is missing.
  - Found: two checkouts paid before the first was confirmed -> two live subscriptions. Fix: the newest wins, the other is cancelled at once (refund in dashboard); a late retry for the older one never switches the firm back. 4 tests added (razorpay-billing.test.ts now 29).
  - Run 2 (2026-11-13): Solo bought for a second practice -> active; upgrade Solo -> Chamber took a ₹5 refundable authorisation, new subscription authenticated to start 13 Dec, firm stayed on Solo until then; cancellation -> access kept to 13 Dec. Razorpay doesn't show the end-of-cycle cancel in the subscription's fields, so a safety net was added: when the new subscription activates, the replaced one is cancelled at once (test added, 30 in razorpay-billing.test.ts).
  - Failed payment could not be produced in test mode (Razorpay approved every UPI Autopay mandate whatever ID was typed); covered by unit tests only.
  - Web: "Payment received" banner tick icon was stretched into a black bar (.cm-notice > span flex:1 hit the icon); fixed.
  - Test subscriptions cancelled in Razorpay; both local test practices reset to Free.

## GST invoices — 2026-11-13 (features/gst-invoices.md)
- `gst-invoices.test.ts` 14 tests: AC3 GSTIN checksum (Sirah's valid), place of supply order, CGST+SGST vs IGST adding to the paisa, FY switch at 1 Apr IST, amount in words; AC1/AC2 numbering DIF/26-27/000007 in one transaction, redelivery no-op, lost race rolls back, out-of-state GSTIN -> IGST; webhook charged -> invoice for payment.amount; AC4 every GST field in the PDF HTML + escaping; AC5 other firm's id not found; AC6 no seller config -> nothing written. All pass.
- Real PDF rendered with Chromium from the template and checked by eye (sample in OneDrive: "DifAi Sample GST Invoice.pdf").

## Pricing v4 catalogue — 2026-11-13 (features/pricing-v4.md)
- `pricing-v4.test.ts` 28 tests: AC1 catalogue = v4 table, web SIGNUP_PLANS mirrors it; AC2 every plan × cycle × advocates (2-8) × munshi (0-3) amount, Razorpay plan created for the exact amount with Munshi seats stored, bad munshi refused; AC3 webhook takes plan/tier/advocates/Munshi from the Razorpay plan only (notes ignored), Solo tier for individual plans, pre-v4 plans skipped; AC4 seat checks (Munshi seat or spare advocate seat; invites; accept not double-counted); AC5 invoice line; AC6 onboarding: Free refused for new accounts, kept for free-launch, Vakalat 30-min window + ₹399 checkout, Associates 3+1 = ₹2,096, payments off -> 503 with no writes.
- Existing tests moved to v4 ids: razorpay-billing (+1: lapsed plan of a new account is cancelled, never free), billing, gst-invoices (webhook fixture), pricing-v2 (plan-card block superseded).
- Migration 0107 applied to the local DB: 40 free firms marked free_launch; seat-check SQL run on the real DB. Found: `invitations.id` is text, the uuid cast failed -> fixed before commit.
- Full API suite in a clean worktree: 978 passed, 0 failed; API + web typecheck clean.

## SEO /pricing page + pricing v4 switch — 2026-11-14
- seo.test.mjs: CTR rules run on both `V4_LIVE` settings; V4 prices/pages/Munshi/seat range match `apps/api/src/lib/plans.ts`; /pricing is a draft exactly while v4 is off; after v4 no page says "Free for solo advocates", "14-day" or "free trial"; pricing page shows every price, says GST-inclusive, and makes no SSO/audit-log/success-manager/SLA claims.
- Failure found: the claims check matched "As-so-ciates" as SSO (test bug, case-insensitive substring) → word boundaries. Web suite 260/260.

## AI credits — 2026-11-14 (features/ai-credits.md)
- `ai-credits.test.ts` 16 unit tests:
    - cost table (drafting ½ steps, revise, contract review), web/API cost tables match (AC9);
    - allowance per plan / free launch / unpaid sign-up / lapsed, monthly cycle on a yearly plan;
    - cutBlocks / cutText / cutRecord;
    - AC3 intake cut: one block + notice, .docx rebuilt cut, companion withheld, no .docx when it can't be rebuilt; untouched when paid;
    - stream sends only the budget, then `locked`;
    - AC4 lock notice → 409 draft_locked, guarded on draft save + eFiling upload;
    - AC1 route scan: every handler behind the AI rate limit charges credits.
- **AC1 scan, first run:** found 5 uncharged routes. Mock-argument upload is now gated on 3; turns / conclude / rerun count as included in the session; contract /extract is OCR only.
- `credits.integration.test.ts` 10 tests on real Postgres (local PG16, throwaway schema):
    - allowance once per cycle, upgrade adds the difference, free launch 25 / unpaid 0;
    - 0 credits → 402 with nothing taken;
    - failed call refunds, same ref_key charged once;
    - AC7 two concurrent ½ charges with ½ left → exactly one;
    - plan spent before a Brief Pack;
    - AC3/AC5: 6-page draft with 3 credits → 1,200 words visible, page 4+ never sent, unlock 402 until credits are added, then the full text, second unlock free;
    - re-meter free / growth charged; other firm 404.
- **Test fixes:** document-ask / draft-review tests expected the service itself to check the old quota. The check moved to the route by design, so the expectation was updated, not removed.
- Integration test data bug (identical paragraphs) fixed in the test.
- Clean worktree: API 994 passed / 0 failed, credits integration 10/10, web 260/260, API + web typecheck clean.
- 2026-11-14 diary briefing charged: `diary-briefing-credits.test.ts` 3 tests (½ once, same-day re-open free with no model call, out of credits → counts only, failed model refunded). All pass.

## Brief Packs — 2026-11-14 (features/brief-packs.md)
- `brief-packs.test.ts` 14 tests:
    - AC1: each pack's order is created for its exact paise; non-owner 403; unknown pack 400; no keys 503; the pay page uses `order_id`; HMAC(order|payment) return → pack-done, a forged one → cancelled.
    - AC2: pack_60 paid → 60 credits, 365 days, one invoice for ₹999 `one-time`, `pack_bought` logged; a redelivery adds nothing.
    - AC3: a wrong paid amount, a changed order amount, an unknown pack, or a subscription payment → no grant, no invoice.
    - AC5: the pack list.
- AC4 (plan credits before pack credits) is covered by credits.integration.test.ts.
- Migration 0109 applied to the local DB.

## Munshi role + interim sign-up + landing — 2026-11-14
- pricing-v4.test.ts 32 tests:
    - seat tests moved to the Munshi role (Paralegal now needs an advocate seat);
    - Munshi fallback has no AI;
    - an AI charge by a Munshi → 403 before credits move;
    - interim: no payment keys → a new sign-up gets the free launch (free_plan, free_launch, till 1 Jun 2027), no checkout.
  The old 503 test encoded the previous behaviour, so it was changed to the owner's new rule.
- munshi.integration.test.ts (real Postgres, migration 0110): the Munshi has matter/client/documents, no drafting.ai / mock arguments / matter intelligence / research; an advocate in the same firm keeps AI; a Munshi AI charge is refused, an advocate's is taken.
- Web seo.test.mjs with V4_LIVE = true.

## legal-pages (2026-11-14)
- legal-pages.test.tsx, 9 tests mapped to AC1–6:
    - Parts A–E present;
    - no `[placeholder]` brackets;
    - no "free" offer on /terms;
    - operator, GSTIN, address, email and Grievance Officer shown;
    - both AI providers named;
    - mic/camera disclosed;
    - /terms and /legal/terms routed, plus the nginx regex;
    - links from the landing, sign-up and settings.
- Regression: all web tests (18 files, 270 tests) and `tsc --noEmit` pass. seo.test checks the /terms SPA prefix.
- No failures found.

- 2026-11-14 refund + contact pages: `policy-pages.test.tsx` 4 tests (seller details and links; approved refund rules; Terms Part E matches with no old conflicting rule; public route + nginx + landing footer). Web suite 276/276.

- 2026-11-14 found in the first live sign-up: a paid onboarding never opened Razorpay. Saving the onboarded session routed away from /onboarding before the view's per-call onSuccess ran. Fix: the redirect moved into useCompleteOnboarding's onSuccess, before setSession. Also: the sidebar showed the retired 'AI documents' count (now AI credits); the banner called an unpaid sign-up a 'trial' (now 'payment not finished'); an empty credit box showed for unpaid accounts (now a note). `onboarding-checkout.test.ts` 2 tests; web 278/278.

## Pay per period (no Autopay) — 2026-11-14 (features/manual-renewal.md)
- `manual-renewal.test.ts` 10 tests:
    - AC2: nothing active starts now (+1 month); the same plan extends from the current end; a different plan starts today with no carry-over; a redelivered payment changes nothing; a wrong paid amount, a changed order amount or an unknown plan apply nothing; addPeriod month-end and year.
    - AC3/4: past paid-until → plan_expired (no grace); a free-launch account falls back to free.
- Existing tests moved from subscriptions to orders: razorpay-billing (an Associates order, a yearly order, buying the same plan again allowed), pricing-v4 (order amount and notes; onboarding opens the order), brief-packs (return → `paid`). policy-pages: no "renew automatically" / Autopay / mandate.
- Test-data bug: a fake order id shorter than Razorpay's format was ignored by the id check, so the test id was fixed (the code was right).

- 2026-11-14 first live ₹199 payment (Sanad, UPI): webhook 200, plan active and paid until 14 Dec, invoice DIF/26-27/000001 (CGST + SGST). Found: the November free-launch plan credits stayed alive next to the new Sanad credits (balance 50, not 25). Fix: starting a new plan period ends earlier plan grants (packs and admin grants stay). credits.integration 12/12.

- 2026-11-14 ₹1 test code: `test-coupon.test.ts` 7 tests (allow-listed account → ₹1 plan or pack order; the same code on another account / a wrong code / a code not configured → 400 with no Razorpay call; no code → normal price; a ₹1 test order activates the plan with MRR 0 and a ₹1 invoice; ₹1 on a normal order applies nothing).

## terms-consent (2026-11-14)
- **api `routes/__tests__/auth-terms.test.ts` (6 tests):**
    - AC1: the 3 sign-up endpoints refuse a missing or false `acceptTerms` with a 400 that gives the reason. A control with `true` passes the schema.
    - AC6: the API and web versions match.
    - Fixed during the run: the per-IP sign-up limiter (5/h) answered 429. The test now stubs the limiter (it isn't the subject).
- **api `terms-consent.integration.test.ts` (2 tests, local PG, throwaway schema):**
    - AC2: sign-up writes a granted row with version, IP and user agent.
    - AC3: no row → asked; an old version doesn't count; agree clears it; a later disagree asks again.
- **web `components/__tests__/terms-consent.test.tsx` (4 tests):**
    - AC4: the box is unticked and required.
    - AC4: all 4 sign-up calls send `acceptTerms` and the buttons wait for the box.
    - AC5: the gate runs before onboarding, never for superadmin or act-as.
    - Part C wording.
- **legal-pages.test AC6:** updated, because the sign-up notice line was intentionally replaced by `<TermsAgree>`.
- **Regression:**
    - api unit: 1037 passed. web: 289 passed. tsc clean for both.
    - api auth.integration: 5/6. "role=group → Practice" fails on origin/main too (pricing v4 maps group to a different tier); it predates this feature and is untouched.

## sign-in page tidy (2026-11-14)
- auth-art.test.tsx (2 tests): the card renders the faked system date and time (NOV 14, 5:05 PM, Saturday) with no fixed hearing; the plans line is gone. Web suite 291 passed, tsc clean.

## page-loader (2026-11-14)
- page-loader.test.tsx (3 tests):
    - accessible status with the wordmark;
    - every App Suspense uses the loader;
    - index.html boot loader is added by script (the SEO copy stays readable without JS) and uses the real wordmark paths.
- Web 297 passed, tsc clean. vite build + prerender OK; the boot loader is only in dist/index.html, not in the SEO pages.

## topbar-signout (2026-11-14)
- topbar-signout.test.ts (2 tests): the labelled button sits after the bell, and it confirms before calling the shared useSignOut. Web 299 passed, tsc clean.

## efiling-fit (2026-11-14)
- efiling-login-width.test.ts (2 tests): no width cap or centring on the sign-in card; eFiling wrappers uncapped. Web 303 passed, tsc clean.

## pricing-v5 (2026-11-16)
- **API unit, `pricing-v5.test.ts`** (replaces pricing-v4.test), 50 tests:
    - AC1 catalogue + web mirror + packs;
    - AC2 every plan × cycle × Munshi 0–4 = ex-GST × 118 paise;
    - AC3 the webhook applies plan / tier / fixed seats from our own order; a wrong amount applies nothing;
    - AC4 invoice taxable = the price, CGST+SGST (TN) / IGST, pack ₹429; splitTax refuses a mismatch;
    - AC6 credits 150/350/750 for any seat count;
    - AC7 invite caps 1/3/8;
    - AC8 smaller plan refused;
    - AC11 v4 order or pack paid after the switch is honoured; a v4 order at a v5 amount is refused;
    - AC12 old names and the invoice label;
    - AC16 Enterprise override;
    - AC17 analytics fallback + migration grants;
    - onboarding (Advocate / Chambers / Firm tier, Managing Partner, payment window, interim free).
- **API integration, `pricing-v5.integration.test.ts`** (local PG16), 12 tests:
    - AC9 the 0113 mapping for every v4 plan / seat count: paid-until, cycle, Munshi and MRR ex-GST kept; the grant is raised, not doubled; idempotent; v5, free and pre-v4 rows untouched;
    - AC10 a paying Brief firm aborts with no change;
    - AC17 the Solo owner and Chambers owner have analytics, a Munshi doesn't;
    - AC16 credit_allowance.
- **Failure found:** the seat-floor trigger set Firm-tier firms to 9999 seats (Firm plan unlimited). Fixed in 0113 (Firm floor 8). Re-ran: green.
- **Updated, because they encoded superseded owner decisions:**
    - the Solo-no-analytics assertions in permissions.test, rbac-routes.test and associates-dashboard.integration;
    - v4 prices and ids in razorpay-billing, test-coupon (₹1 invoice now asserts ₹0.85 + ₹0.15), brief-packs, manual-renewal, billing, ai-credits and credits.integration;
    - the web policy-pages refund wording;
    - the seo.test pricing block (AC13: no "GST included" / v4 names).
- **Results:**
    - API unit 1089 passed, 4 skipped; only share-links.test fails (known: needs apps/api/.env);
    - API integration 97 passed; only the known migrations 0042 idempotency and auth "role=group Practice-tier" fail;
    - web 331 passed (incl. 174 SEO);
    - tsc clean for API and web.
- 0113 applied to the local dev DB (no v4 rows there).

## android-new-logo (2026-11-17)
- Built signed AAB + APK 2.3 (code 14). aapt2: package in.sirahdigital.difai, 14/2.3; apksigner/keytool: upload key SHA-1 40:69:AF:...:92:0C. Extracted AAB res: new D paths in ic_launcher_mark, old wordmark path absent, legacy PNGs viewed at 48-192 px; adaptive icon previewed at 48/96/192 in circle + squircle masks. Play internal upload OK. Not device-tested.

## google-signup-prefill (2026-11-18)
- e2e/google-signup.public.e2e.ts (fake Google script + mocked API, no accounts): AC1-AC4, AC5 — 2/2 pass. First run failed on the test's own selector ('Password' also matched 'Show password'); fixed with exact match.
- terms-consent.test.tsx updated: AuthView now has 1 consent box for 2 sign-up calls; asserts START waits for the box. 4/4 pass.
- Regression: web vitest 413/415; the 2 failures (password-rule, share-link) fail identically without this change. Public e2e: 7 failures (landing CTA, /, /auth?signup=1, /portal/login, signup intent flow, sign-up validation) also fail identically without this change — pre-existing, not fixed here.

## forgot-password-whatsapp (2026-11-18)
- api password-reset.integration.test.ts (local PG, WhatsApp stubbed): AC1-AC5 5/5 pass.
- web e2e forgot-password.public.e2e.ts (API mocked): AC6 + wrong-code message 2/2 pass.
- Regression: signup-flow integration 19/19 + reset 5/5; api unit 1130/1131 (anthropic-failover fails identically without this change); web unit 413/415 (same 2 pre-existing); google-signup e2e 2/2.

## auth-card-flicker (2026-11-18)
- Found with a live-page layout recorder: card 634->670px and y 30->24 when the Google iframe went 44->80px.
- e2e auth-card-stable.public.e2e.ts (fake GSI button toggling 80/40px): sign-in and create-account cards keep one bounding box — 2/2 pass (create-account failed until the component itself got the fixed slot). google-signup + forgot-password e2e 4/4; web unit 413/415 (same 2 pre-existing).

## team-join (2026-11-18)
- api team-join.integration.test.ts (local PG): AC1-AC4 4/4 pass. First run failures were test setup (cases seed columns; pending invites hold seats), not app logic.
- web e2e team-join.public.e2e.ts (API mocked): AC6a-d 4/4 pass.
- Regression: api integration 189/190 (migrations idempotency fails on old 0042_case_kind, unrelated); api unit 1130/1131 (anthropic-failover, pre-existing); web unit 413/415 (same 2 pre-existing); public e2e for google-signup, forgot-password, auth-card-stable, team-join 10/10.

## onboarding-fields (2026-11-18)
- e2e onboarding-fields.public.e2e.ts (API mocked): no logo upload; Aadhaar -> "Enrolment number (optional)", not blocking — 1/1. Regression: web unit 413/415 (same 2 pre-existing); public e2e 11/11.

## engine-court-heading (2026-11-18)
- s.138 complaint + cause title printed "IN THE COURT OF THE THE ..." when the court name began with "The" / "Court of the" (seen in a live draft). New tests: 5 designation variants + blank + rendered heading (s138), 2 variants (cause title) — all pass.
- Regression: full engine suite 2187/2187 pass.

## pay-before-app (2026-11-18)
- signup-flow.integration: 2 tests encoded the old 30-minute window (owner reversed it); updated to the new rule (403 onboarding_required, sign-in -> onboarding, pay again, late payment activates). 19/19.
- e2e pay-before-app.public.e2e.ts: dismiss URL + dashboard -> Finish payment, Pay opens checkout, return -> Confirming. 3/3.
- Regression: api integration 189/190 (0042 idempotency, pre-existing); api unit 1130/1131 (pre-existing); web unit 413/415 (pre-existing); public e2e 14/14.

## onboarding test code (2026-11-18)
- signup-flow.integration: allow-listed owner pays ₹1 via onboarding (order 100 paise, plan active); code on another account -> 400 invalid_coupon, nothing saved. 21/21.
- e2e pay-before-app: code box sends coupon with checkout. 5/5 incl. onboarding-fields (run on port 5174 from a temp checkout).
- test-coupon unit 7/7. web unit 414/415 (password-rule pre-existing). api unit: share-links needs a local .env (absent in the temp checkout).

## test-payment (2026-11-18)
- test-coupon.test.ts AC1–AC3 + existing: 9/9 pass; billing.test.ts 5/5.
- signup-flow.integration AC4 (+ regression of the whole file): 21/21 pass (local PG).
- tsc --noEmit (api): clean.

## formats-page (2026-11-18)
- formats-nav.test.ts AC1: 2/2. formats-page.public.e2e.ts AC1–AC5: 4/4 (API mocked, port 5174).
- Web unit regression: 416/417; the 1 failure is the known pre-existing password-rule.test.ts.
- tsc (web): clean. Prod engine: 54/54 LAWE forms render blank.

## solo-wording (2026-11-18)
- solo-wording.test.ts AC1–AC3: 5/5. Web unit regression 420/421 (only known password-rule failure).
- Browser regression: formats-page (×2), pay-before-app, team-join: all pass. formats-page test now marks the first-run tour seen (it covered the sidebar).

## coming-soon (2026-11-18)
- coming-soon.test.ts AC1–AC2: 4/4. coming-soon.public.e2e AC3: 5/5; formats-page regression 4/4.
- Web unit regression 424/425 (known password-rule failure only). tsc clean.

## team-work (2026-11-18)
- team-work.integration AC1–AC6: 6/6 (local PG). The throwaway test schema keeps 0001's colour task priorities (0007 checks pg_type database-wide); the test renames them in its own schema.
- signup-flow test-payment AC4 fixed (test bug): it fired the first 10 s timer it found; it now picks the test-payment timer and waits up to 5 s. 21/21; team-join 4/4.
- team-work.public.e2e AC7–AC8: 2/2; regression formats/coming-soon/pay-before-app/team-join: all pass (19/19).
- Web unit 424/425 (known password-rule), API unit 1118 pass (known share-links needs .env). tsc api + web clean.

## hearing-reminders (2026-11-18)
- team-work.integration AC9–AC10: pass (8/8 file). API unit 1118 pass (share-links needs .env, known).

## web-push (2026-11-19)
- web-push.integration AC1–AC5: 5/5 (web-push stubbed); team-work 8/8. web-push.public.e2e AC6–AC7: 2/2; browser regression 21/21.
- API unit 1118 pass (share-links needs .env, known); web unit 424/425 (password-rule, known). tsc api + web clean.

## Draft loader + composer footer — 2026-11-20
- Browser (Playwright, mocked API, draft request held open): overlay with LogoLoader and the stage label inside the prompt box at 1440 light/dark and 390; no "Draft in BNS" switch; credits meter beside Language, Draft document on the same row at 1440; no page errors.
- web tsc clean; vitest 427/428 — the one failure (password-rule web/API mirror) fails identically on unchanged origin/main (CRLF checkout), unrelated.

## Activation funnel — 2026-11-20
- `activation-funnel.integration.test.ts` 6/6 on local Postgres :5433 (own schema per file): AC1 8 weeks newest-first + empty weeks 0; signed up → paid → first draft → active week 2 (days 7–14 only; day 6/15 don't count) → paid again; this week's payers not in week2Due; edge: superadmin / test-coupon / free-launch firms excluded; multi-seat firm counts once.
- Regression: `firm360.integration.test.ts` 6/6; API route unit tests 31/31; tsc api + web clean (after `pnpm install --frozen-lockfile` brought in web-push).
- First run: 1 failure was the test's own cleanup (deleting a firm with users, FK) — not needed (throwaway schema), removed. No logic change.
- Owner-only: covered by the shared `/admin` mount (`requireAuth, requireSuperadmin`, routes/index.ts); no HTTP route tests exist in the repo.

## Reminders + Android push — 2026-11-20
- Unit (api `reminders.test.ts`, 11): remindAt future/grace/2-year/invalid; diary day maths (month/year ends, 0 days); FCM assertion claims; dead-token detection vs passing failures. Pass.
- Integration (api `reminders.integration.test.ts`, 5, local PG :5433 ephemeral schema): AC1 due reminder sent once with case link, not before time; AC2 diary reminder on its day; AC3 evening "Hearing tomorrow" only for tomorrow; AC4 owner-only list/delete, other firm can't attach. Pass.
- Unit (web `reminders-push.test.ts`, 3): local time → ISO instant; notification taps open only /app/ paths. Pass.
- Browser (mocked API): case page Reminders card + Set a reminder dialog, hearing dialog Remind me (also-at-time), notify banner (hidden when the browser blocks notifications) at 1440 light and 390 dark; no page errors.
- Android: debug build succeeds with the plugin (google-services.json absent → plugin dormant).
- Regression: web 430/431, api 1138 pass; the 2 failures (password-rule CRLF mirror, share-links needs apps/api/.env) fail identically on unchanged origin/main.

## brief-pack-pricing (2026-11-24)
- New brief-pack-margin.test.ts (every pack 42–45% at ₹2.5/credit + Razorpay fee; no pack below the cheapest plan rate; bigger packs never dearer per credit) 6/6; brief-packs, pricing-v5, admin-credit-price updated to the new prices — 71/71.
- Regression: api unit 1179 pass, 1 suite fails to load without apps/api/.env (share-links, environment); web unit 436/437 — password-rule fails identically on origin/main without this change (pre-existing).

## brief-pack-pricing band C (2026-11-24)
- brief-pack-margin.test.ts: band 53–63% per pack; new "moving advocate→chambers / chambers→law_firm costs less than topping up to the same credits" (cheapest pack mix, packs repeat) — fails on the 42–45% prices (Chambers→Firm ₹3,652 < ₹3,699), passes now.
- brief-packs.test.ts: new edge cases — pack_60 order at ₹285 and ₹849 (earlier v5 prices) paid after the change is granted and invoiced at that price; a v5 order at a price never charged grants nothing. Prices/paise updated in brief-packs, pricing-v5, admin-credit-price, plan-whatsapp (integration, needs a DB; not run).
- Pack + billing suites 85/85. Regression: api tsc clean; api unit 1184 pass, 4 skipped; share-links suite fails to load without apps/api/.env (pre-existing, same on origin/main).

## missing-details (2026-11-24)
- detail-edits.test.ts AC1–AC6 (typing only stores; one request on Update with all details; none when nothing typed; kept across popup close; per-draft and cleared after update; panel has no timer and one server call) 6/6. tsc clean.
- Regression: web unit 442/443 — password-rule fails identically on origin/main (pre-existing). Not checked in a browser yet.
