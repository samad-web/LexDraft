# Feature: SEO + AEO + click-through rate

Status: **F1, F2, F4 rules built 2026-11-13** (not deployed). F3: 6 feature pages + FAQ + About built; /pricing built 2026-11-14 with v4 prices, unpublished until v4 goes live (`V4_LIVE` in seo/pages.mjs); 5 guides (legal notice, s.80 CPC, s.138 NI, CNR status, money-suit limitation) approved and published 2026-11-13; linked from the landing static block. Decisions in MEMORY.md.. Earlier work: [seo-setup memory] GSC + Bing verified, sitemap submitted, `#seo-static` block on `/` (aa19242).

## Purpose
- Rank on Google/Bing for what Indian advocates search ("legal notice drafting software", "ecourts case status app", "limitation period calculator India"), not only for "DifAi".
- AEO: get DifAi named and quoted by ChatGPT search, Perplexity, Google AI Overviews, Claude and Gemini when advocates ask "best AI drafting tool for Indian lawyers".
- High CTR: when we show up, the snippet earns the click.

## What we have today (checked live 2026-11-13)
- Public site = **one page** (`/`). Everything else is a client-rendered SPA.
- Crawlers that don't run JavaScript (GPTBot, OAI-SearchBot, PerplexityBot, ClaudeBot, most AI engines) see only the `#seo-static` block on `/`, and nothing on any other path.
- Every unknown URL returns **200 + index.html** (e.g. `/llms.txt` → 200 text/html). Google files these as soft 404s.
- Title, description, OG image and JSON-LD (Organization, WebSite, SoftwareApplication) exist on `/` only.

## Push-back (needs your decision)
1. **CTR can't be promised, only engineered and measured.** It depends on rank position first: position 1 gets roughly 10x the clicks of position 8. Plan: write snippets built for clicks, then read CTR per query in Search Console after 4–6 weeks and rewrite the weakest.
2. **Landing claims that AI engines will repeat word for word. Please confirm or correct each:**
   - "200+ Indian-format templates". Memory says 84 built-in formats.
   - "Where APIs exist, we file directly". eFiling is a manual hand-off today.
   - "Hindi templates ship with the Practice plan". Practice is being renamed Chamber.
   - "Marathi, Tamil, Kannada, Bengali on the 2026 roadmap". 2026 ends in 7 weeks.
   - "On Indian servers", "on-premise for Firm tier". Need to confirm where the Hostinger VPS is located.
   - Tribunal list (NCLT, ITAT, …).
   Wrong facts in an AI answer are worse than no answer. Fix these before scaling content.
3. **Pricing page waits for the deploy.** A pricing page must show only live prices. 2026-11-14: the user held the v4 deploy (prod had no Razorpay keys or invoice seller details, so v4's paid-only sign-up would lock new users out; ai-credits not built). /pricing is built with v4 prices from a `V4` mirror of `apps/api/src/lib/plans.ts` (test-enforced), behind `V4_LIVE`.
   - **Go-live checklist (same release as pricing v4 + ai-credits):** Razorpay live keys + webhook secret in prod `.env.docker` and the webhook URL set in the Razorpay dashboard; `INVOICE_SELLER_*` (legal name, GSTIN, address, email, phone); migrations 0104-0107 (+ ai-credits') applied with approval; server back on `main`; set `V4_LIVE = true`; add `/pricing` to index.html "Learn more" (test enforces); landing pricing section updated to v4; confirm "page = 400 words" and prices are final.
4. **What we will NOT do:** fake star ratings or `aggregateRating` without real reviews (Google penalty); bulk AI-written legal articles (Google's "scaled content abuse" policy, plus legal accuracy risk); keyword stuffing. Every guide gets an advocate review before it goes live.
5. **FAQ schema** no longer gives rich results for commercial sites on Google (since 2023). We still add it, because AI engines and Bing read Q&A, but it won't change how the Google listing looks.

## Architecture
### F1 Prerendered public pages (the foundation)
- No SSR server. A build step `scripts/prerender.mjs` runs after `vite build`. From one content file `src/seo/pages.ts` (title, description, h1, body sections, FAQ, schema), it writes `dist/<slug>/index.html` with real HTML in `#root`, so crawlers read the full content without JS.
- React mounts over it as it does today (the same pattern as `#seo-static`, removed on mount). Users see the same page.
- The nginx web container already serves `$uri/` before falling back to `/index.html`, so `dist/<slug>/index.html` is served with no nginx change.
- The `#seo-static` block moves into this system, so there is one source of truth.

### F2 Technical fixes
- Real 404: add an nginx `location` that returns 404 + `index.html` body for paths not in the known route list. Generated from the router's top-level prefixes; the SPA still renders its NotFound page.
- `robots.txt`: explicitly allow AI *search* bots (OAI-SearchBot, ChatGPT-User, PerplexityBot, Claude-SearchBot, Claude-User, Bingbot). Training bots (GPTBot, ClaudeBot, Google-Extended, CCBot) are **your call** (see questions).
- `/llms.txt`: a plain-text summary of DifAi plus links to every public page (an emerging AEO convention, cheap to add).
- Per-page `<link rel=canonical>`, OG and Twitter tags, `BreadcrumbList`.
- Sitemap generated from `pages.ts` with real `lastmod`. Drop `/signup`; a sign-up form isn't a search landing page.

### F3 Content pages (AEO + keyword SEO)
Each page leads with a 40–60 word direct answer (the part AI engines quote), then steps or a table, then FAQ, then CTA.
- **Feature pages (6):** `/legal-notice-drafting`, `/plaint-drafting`, `/ecourts-case-status`, `/contract-review`, `/limitation-calculator`, `/advocate-diary`.
- **Hubs:** `/pricing` (after the v2 deploy), `/faq` (FAQPage), `/about` (who builds it; E-E-A-T, Organization `sameAs`).
- **Answer guides, first batch of 5, all advocate-reviewed:** e.g. "How to send a legal notice in India (with format)", "Section 80 CPC notice format", "How to check case status by CNR number", "Limitation period for a money recovery suit", "Vakalatnama format for Madras High Court". Each cites its sections and carries `Article` schema with author, reviewer and dateModified.
- **Comparison (optional):** "DifAi vs ChatGPT for legal drafting". Only verifiable statements; no DraftBotPro page until we have scored its real drafts.

### F4 CTR work
- Titles ≤ 60 chars: keyword first, benefit second, brand last. Example: "Legal Notice Drafting in Indian Format – Free | DifAi". Descriptions ≤ 155 chars, ending in a concrete hook ("Free for solo advocates till June 2027").
- The one-line answer sits in the first paragraph, which is what Google often pulls into the snippet.
- Breadcrumbs instead of a raw URL in the listing; SoftwareApplication `offers` (price ₹0).
- Measure: a GSC baseline export now, a re-check at week 4 and week 8, and rewrite titles where CTR is below the expected CTR for that position.

### F5 Off-site signals (you do these; I prepare the text)
- Google Business Profile, LinkedIn page, Play Store listing; then I add `sameAs`.
- AI engines lean heavily on third-party mentions: Reddit r/LegalAdviceIndia answers, LinkedIn posts by advocates, listings on legal-tech directories, bar association newsletters. I can draft the copy.

## Impact map
- `apps/web/index.html`: the default head stays; `#seo-static` moves to the prerender. Risk: the Capacitor build must not ship prerendered pages (the `mobile` mode skips prerender).
- `apps/web/package.json`: the `build` script adds the prerender step. Risk: the Dockerfile build must run it too; checked in the docker build.
- `apps/web/nginx.conf`: the 404 rule. Risk: a missed SPA route would 404 on hard refresh. Mitigation: a test reads the route prefixes from App.tsx.
- `LandingView.tsx`: claim fixes only after your answers. Landing design untouched.
- `public/robots.txt`, `sitemap.xml`, `llms.txt`.
- No API or DB change. No migration.

## Edge cases and failure modes
- A JS-disabled visitor or crawler on `/app/*`: still disallowed, nothing private is prerendered.
- A user visits `/pricing` while signed in: React renders the normal page; prerendered HTML is replaced on mount.
- Hydration flash: the prerendered HTML uses the same fonts and colours (black and white) and is removed in the first effect, the same as `#seo-static` today.
- A legal guide goes stale (law changes, e.g. BNS replacing IPC): every guide shows its "Reviewed on" date, and old section numbers carry their BNS/BNSS equivalents.
- Title rewrites during a CTR test: change one page at a time so the effect can be read.

## Acceptance criteria
- `curl` of each public URL (no JS) returns its unique title, description, canonical, h1 and full body text.
- Unknown path → HTTP 404; every real SPA route → 200 on hard refresh (test covers all route prefixes).
- `robots.txt`, `sitemap.xml`, `llms.txt` serve with the right content types; sitemap lists exactly the public pages.
- JSON-LD on every page passes schema validation (parsed in a test; Rich Results Test spot-check after deploy).
- Titles ≤ 60 chars and descriptions ≤ 155 chars, enforced by a test over `pages.ts`.
- Android build contains no prerendered pages.
- After deploy: all pages submitted in GSC + Bing; CTR baseline recorded in TESTING.md.

---

# Phase 2 (2026-11-30, APPROVED "go"; P2-A, P2-I, P2-B built; P2-F copy ready): get named for "all-in-one" queries

## Purpose
- Owner asked ChatGPT "best application for handling drafting and case section in one platform". It named Lawgger first; DifAi was absent. A web search for "DifAi legal drafting app India" returns nothing.
- Why Lawgger shows (checked 2026-11-30): title "Legal Software for Advocates in India, All-in-One"; 91 public pages vs our 15; buyer pages (`/case-management-software-for-advocates/`, `/law-firm-software-india/`, `/for-solo-advocates/`); `/compare/` whose H1 is "The best software for advocates in India" + "X alternative" pages; 25 High Court pages; 12 city pages; listed on Freedom251 and macmyths (where ChatGPT's "Listed price ₹1,999/month" comes from). No independent reviews found.
- Goal: DifAi named in ChatGPT / Perplexity / Google AI answers for these queries. **No one can guarantee position 1**; answers vary per user and wording. We measure it (below).

## What we have that we can say truthfully
- 84 court-ready formats + any document on request; missing facts left blank, never invented.
- eCourts tracking (District + High Courts) twice a day, diary, reminders, limitation alerts, team work, review copy, 11 Indian languages for drafts, billing + GST invoices.
- Price: Advocate ₹699 + GST vs Lawgger ₹1,999 (their public page).
- NOT claimable yet: judgment research / citator (corpus not on prod), Supreme Court or tribunal tracking, eFiling (coming soon).

## Features (priority order)
1. **P2-A Homepage + llms.txt wording.** Title (owner chose 2026-11-30): "DifAi: AI Drafting + eCourts Case Tracking for Advocates" (56 chars). llms.txt opening line says DifAi does drafting and case tracking in one platform. SoftwareApplication JSON-LD `offers` at ₹699.
2. **P2-B 4 buyer pages (BUILT 2026-11-30, kind `solution`):** `/ai-for-advocates-india`, `/legal-drafting-software-india`, `/case-management-software-for-advocates`, `/law-firm-software-india`. Slugs follow Google India autocomplete ("ai for advocates india", "legal drafting software india"); the solo-advocate and "all-in-one" pages were dropped (low search, and "all-in-one" is the competitor's wording). Each opens with a 40–70 word answer that names DifAi and the drafting + case-tracking combination.
3. **P2-C Comparison — TAKEN DOWN by owner 2026-12-07 (all 4 pages back to draft; 404 after the next web deploy).** (BUILT as drafts 2026-11-30; flat slugs /compare, /difai-vs-lawgger, /difai-vs-provakil, /chatgpt-for-legal-drafting — no nginx/prerender change needed):** `/compare` hub ("Best legal software for advocates in India: how the options compare") + `/compare/difai-vs-lawgger`, `/compare/difai-vs-provakil`, `/compare/chatgpt-for-legal-drafting`. Rules: competitor facts only from their own public pages, each with source link + "checked on" date; feature/price table, no quality claims; a fair "when to pick them instead" section (engines trust balanced pages); no disparagement (Trade Marks Act s.30 honest practice). DraftBotPro still excluded until its real drafts are scored (earlier rule).
4. **P2-D High Court case-status pages (UNBLOCKED 2026-12-01: HC fetch verified read-only on prod with public CNRs for Madras, Karnataka, Kerala, AP; 4 pages built as drafts. Delhi + Bombay are on eCourts but not yet verified with a real case, so no page yet):** first batch of 6 (Madras, Karnataka, Kerala, Bombay, Delhi, Andhra Pradesh) — only courts where our eCourts sync is verified on prod. Unique content each: CNR prefix, benches, how to find status, what DifAi syncs. Owner skims each before publish. More courts later, one by one.
5. **P2-E IndexNow ping on deploy (BUILT 2026-11-30: `node apps/web/seo/indexnow.mjs` after every web deploy; key file public/<key>.txt)** (Bing → ChatGPT search picks up new pages in days, not weeks).
6. **P2-G Legal answer-guide library (owner chose 10 a week, 2026-11-30).** Questions advocates actually search (notices, limitation, bail, CNR/eCourts, deeds, procedure under BNSS/BSA/CPC). Same rules as the first 5 guides: bare-act section quoted + linked, "Last checked" date, "Report an error" link, ends with the matching DifAi draft; owner skims each before publish. Topic list drawn from GSC/Bing queries + "People also ask"; no two guides on the same question.
7. **P2-H Activity keyword map (owner, 2026-11-30: "any search related to this activity").** One table in this doc: every search phrase for what DifAi does (each document type it drafts, case status / CNR / cause list / next hearing, limitation, advocate diary, contract review, legal billing/GST invoice, team/munshi, regional-language drafting, review copy) → exactly one page that answers it. Phrases from Google/Bing autocomplete + GSC queries. Missing pages get built in priority order; no two pages chase the same phrase. Re-check rank per phrase monthly in GSC.
8. **P2-F Off-site listings — APPROVED by owner 2026-11-30 ("yes"; business profiles / social sameAs still no).** Paste-ready copy: LEXDRAFT/sales/directory-listings.md (outside the repo). Free software-directory listings (Techjockey, Capterra India, SaaSworthy, SourceForge/Slashdot, Freedom251, Stanford Legal Tech Index); owner signs up, I write the copy. Not business profiles or social sameAs.

## Out of scope
- Copying competitor wording: every title, H1 and answer is our own text (owner, 2026-11-30). Generic search-term slugs are fine.
- "Top for any legal question": not achievable (owner told 2026-11-30); goal is the guide library above.
- City pages (near-duplicate doorway pages risk a site-wide Google penalty).
- Fake reviews / aggregateRating, bulk AI articles, any research/citator claim before it is live.

## Impact map
- `apps/web/seo/pages.mjs` (new entries; `kind: 'compare' | 'court'` may need render support in `render.mjs`), `seo.test.mjs` (length rules, routes), `claims.test.mjs` (add: no "judgment research", no "Supreme Court tracking", competitor price must carry a checked-on date).
- `apps/web/index.html` title/description/JSON-LD — risk: brand query "DifAi" must still rank; keep "DifAi" first in title.
- `apps/web/nginx.conf` 404 prefix list — new slugs are prerendered files, served before the 404 rule; test covers it.
- Deploy script (IndexNow): needs a key file in `public/`; failure must never fail the deploy.
- No API, DB or migration change.

## Edge cases
- Competitor changes price/features → page shows "checked on" date; recheck monthly (reminder in TESTING.md).
- A court's eCourts sync breaks → its court page says what works today; claims test reads a single list of verified courts.
- Engines quote a stale price → prices come from the `V5` mirror (test-enforced), never typed by hand.

## Acceptance criteria
- All new pages curl-readable without JS, unique title/description/h1, in sitemap + llms.txt; seo + claims tests pass.
- Homepage title ≤ 60 chars and still starts with "DifAi".
- IndexNow returns 200/202 after deploy; deploy succeeds if it doesn't.
- Measurement: 10 fixed prompts (incl. the owner's) asked in ChatGPT search + Perplexity on deploy day, week 2, week 4, week 8; results in TESTING.md. Success = DifAi named in ≥ 3 of 10 by week 8.

## P2-I What is / Why DifAi (owner, 2026-11-30)
- `WHY` in seo/render.mjs: one source; bordered box right under the answer on every public page + `/why-difai` hub page. Claims limited to live features (test-enforced).

## P2-H Keyword map (Google India autocomplete, collected 2026-11-30)
Owner: "add many hooks how advocates search" + every page must tell advocates what DifAi is. Each page: 40–70 word answer → the format/answer itself → a "What is DifAi" box (one line: drafts this with your facts in Indian court format, tracks your eCourts cases; plans ₹699 + GST) → CTA.

| Search family (real autocomplete phrases) | Page type | DifAi basis |
|---|---|---|
| "<document> format" + pdf / word / in tamil / in hindi / district court / madras high court / under bnss — legal notice, reply to legal notice, bail application, anticipatory bail, plaint, written statement, writ petition, vakalatnama, affidavit, divorce petition (mutual / by wife / by husband), rent agreement, sale deed, power of attorney, cheque bounce notice | `/formats/<doc>` — one page per document, modifiers answered as sections (Word download after drafting; regional-language drafting; court-specific heading) | 84 engine formats (engine-doc-contract.json); 11 languages for district-level drafts, HC/SC English only |
| "case status by cnr number" + tamil nadu / district court / high court / kerala / up / bihar / telangana; "ecourts <district>"; "next hearing date" | `/case-status/<state>` (only states verified on prod) + existing CNR guide | eCourts sync |
| "cause list" + madras high court / madurai bench / city civil court | `/cause-list/<court>` — ONLY if DifAi shows cause lists today (to verify; else skip) | verify first |
| "limitation period for" + appeal in civil cases / recovery of money / execution of decree / partition suit / consumer complaint / sale agreement / cancellation of sale deed | `/limitation/<topic>` guides (Limitation Act article quoted + linked) | limitation calculator |
| "ai for advocates india", "best ai for lawyers india", "ai tools for advocates india", "legal drafting software india", "advocate diary app", "lawyer diary app", "lawyer app india", "legal software for lawyers in india" | P2-B buyer pages + existing feature pages | whole product |

Batch 1 (15 format pages) drafted 2026-11-30 and PUBLISHED the same day (owner: "publish all"); publish = owner OK per page, drop `draft`, add the link to index.html "Learn more" (test enforces).
Build order inside P2-H: top 15 format pages → limitation guides → case-status state pages → rest of the 84 formats, in batches of 10 a week (same review rule as guides).

## P2-J Layout and libraries (owner, 2026-11-30)
- Desktop: 1180px wrap; >=1000px two columns (article + 280px sticky rail: On this page, CTA). Phones: single column, rail hidden, tables in .tw scroll boxes, smaller type.
- Libraries: kind `library` with `lists: 'format'|'guide'`; renderer adds a card per published page. Formats/guides reach users via libraries; footer no longer lists them all.
- Related: next 6 pages of the same kind (spreads links evenly) + libraries + /why-difai + /pricing.
- Tests: seo.test.mjs P2-J.

# Phase 3 (2026-12-07, APPROVED owner "ok proceed": D1 yes, D3 pause, D4 yes, D5 keep excluded, D6 yes; D2 waits for an advocate's name): get DifAi known and quoted outside our own site

## Purpose
- Baseline 2026-12-07. Technical audit clean: all 1,275 sitemap URLs 200 for Googlebot/bingbot/GPTBot/PerplexityBot/ClaudeBot; canonical + `index, follow` + unique title/H1 + JSON-LD on every page checked; old domain 301s; IndexNow key served.
- Web-search proxy (US index, not Google/Bing): DifAi absent from 8/8 test queries; `site:` = 0 pages; brand query "DifAi legal drafting" = "no such product". **This proxy is not Google** — server logs (below) show Google indexing works.
- Server logs 23 Nov–7 Dec (P3-2, counts only): Googlebot 2,673 requests / 1,189 distinct pages; Google sent 355 visitors (peak 194 on 4 Dec; top landings = format pages); OAI-SearchBot 607 pages, GPTBot 1,328, ChatGPT-User 44 live fetches (/, /pricing, buyer pages); chatgpt.com 2 + gemini 1 referrals. Weak: bingbot 25 pages, PerplexityBot 32, ClaudeBot 7. So the gaps are Bing, Perplexity, and being named for buyer questions — not Google indexing.
- Cause: AI engines repeat names found on other sites (iPleaders/LawSikho lists, Capterra/Slashdot/SourceForge, press, reviews). DifAi has no mentions, no backlinks, new domain.
- **Brand rule (owner, 2026-12-07): DifAi is marketed as its own product for Indian advocates.** Sirah Digital is the maker, shown only in small print ("built by Sirah Digital" line, About, schema, press boilerplate). The DifAi site already follows this.
- Sirah Digital has sirahdigital.in (Org `@id` https://sirahdigital.in/#organization) + LinkedIn/YouTube/Instagram/Facebook; DifAi has no profiles of its own. Neither name is known to engines yet ("Sirah Digital Chennai" search also empty).
- Gaps found: (a) DifAi's schema `parentOrganization` "Sirah Digital" has no url/@id, so engines can't confirm who makes it; (b) sirahdigital.in/products/difai is a 5,168-word page titled "AI Legal Drafting Software India | DifAi" that competes with the DifAi site for the same searches.
- Phase 2 measurement (10 prompts at weeks 0/2/4/8) was never recorded. Phase 3 does it.
- Goal: indexed in Google + Bing; brand query answered correctly; DifAi named in ≥ 3 of 10 buyer prompts. Not guaranteeable; measured.

## Decisions needed (items marked "after Dn" wait for them)
- **D1 DifAi's own profiles** (reverses 2026-11-14 "no profiles / no sameAs"): LinkedIn Showcase Page "DifAi" (sits under the Sirah Digital company page: separate brand, maker still visible) + YouTube channel "DifAi"; listed as `sameAs` on DifAi's schema. Recommend YES: a separate product needs its own profiles to be recognised as one.
- **D6 sirahdigital.in/products/difai** (owner's company site): cut it to a short product card (what DifAi is, for whom, "Visit DifAi" link) so it stops competing with the DifAi site. Recommend YES.
- **D2 Named advocate reviewer** (reverses 2026-11-13 "no named reviewer"): a real enrolled advocate who actually reviews legal pages; byline + bio. Recommend YES only if that person exists and will review; never a name alone.
- **D3 Pause statute pages** toward 6,000 until GSC shows BNS pages indexed; then add unique notes, not more raw sections. Recommend YES: ~50% of each section page is shared template and the bare text exists on India Code, devgan.in etc.
- **D4 Read server logs**: crawler and AI-referral counts only (no IPs, no user paths). Read-only.
- **D5 DraftBotPro comparison page**: earlier rule excludes it until its real drafts are scored. Keep excluded (recommend) or lift.

## Work items (in order)
| # | Who | What | Done when |
|---|---|---|---|
| P3-0 | Me | Schema only (nothing visible changes): DifAi stays its own Organization + SoftwareApplication; `parentOrganization` gets Sirah Digital's `@id` + url; DifAi `sameAs` added after D1. Existing "built by Sirah Digital" line stays as is | seo tests pass; web deploy + IndexNow |
| P3-1 | Owner | Bing Webmaster: submit `https://difai.sirahdigital.in/sitemap.xml`. GSC: Indexing > Pages screenshot | Bing sitemap "Success"; indexed counts in TESTING.md |
| P3-2 | Me, after D4 | Read-only crawler + AI-referral report from nginx logs (Googlebot, bingbot, GPTBot, OAI-SearchBot, PerplexityBot, ClaudeBot; referrals from chatgpt.com, perplexity.ai, gemini, copilot) | Weekly table in TESTING.md |
| P3-3 | Me prepares, owner runs | AEO measurement kit: 20 fixed prompts (Phase 2's 10 + "What is DifAi?", "Who makes DifAi?" + format/section), checked in ChatGPT, Perplexity, Gemini, Google AI Mode; ~20 min | Week 0/2/4/8 results in TESTING.md |
| P3-4 | Owner signs up (copy ready) | Directory listings: Capterra India, G2, Techjockey, SaaSworthy, SourceForge, Slashdot, AlternativeTo, Product Hunt, Stanford TechIndex | Live URLs sent; I check each matches live claims |
| P3-5 | Me writes, owner sends | Review request (WhatsApp/email) to paying advocates: honest review on Capterra/G2, no reward | ≥ 5 genuine reviews |
| P3-6 | Me drafts, owner sends | DifAi pitch to list/news sites (iPleaders/LawSikho, Bar & Bench, LiveLaw, Legally India): facts + demo access | Sent; replies tracked |
| P3-7 | Me drafts, owner approves | DifAi launch press note; Sirah Digital only in the "About the company" boilerplate (verifiable claims only) | Approved text in sales/ |
| P3-8 | After D1: owner creates, I write | DifAi LinkedIn Showcase Page + YouTube channel: profile text, launch + luxe film descriptions linking difai.sirahdigital.in. After D6: short product-card text for sirahdigital.in/products/difai | Profiles live; `sameAs` deployed |
| P3-9 | — | DROPPED by owner 2026-12-07 (comparison content is not the AEO ask; not fair for this) | — |
| P3-10 | — | DROPPED by owner 2026-12-07 (same reason) | — |
| P3-11 | After D2 | Reviewer byline + bio + `reviewedBy` (Person) only on pages that advocate reviewed | Published, tests pass |
| P3-12 | After D3 | Practitioner notes on top 50 BNS/BNSS sections by demand; no new Acts until indexing improves | Published, tests pass |

| P3-13 | Me, owner skims (owner "proceed" 2026-12-07) | Niche answer pages, one narrow question each where DifAi is one of the only answers (no competitors named): /legal-drafting-in-tamil, /munshi-login-for-advocate-clerks, /legal-ai-that-does-not-invent-facts, /daily-hearing-brief-for-advocates, /edit-your-own-legal-document, /mark-up-drafts-with-apple-pencil. Claims only from live features (checked in the live branch). Drafts first | Owner OK; published + landing links; deploy + IndexNow |

## Out of scope
- Bought links, fake/incentivised reviews, paid "top 10" placements, city pages, bulk AI articles, aggregateRating without real reviews.
- Instagram/Facebook/X for DifAi (LinkedIn + YouTube are enough to start). Google Business Profile = owner's call, not in this plan. Wikipedia/Wikidata until independent press coverage exists.

## Impact map
- `apps/web/index.html` JSON-LD (`parentOrganization` @id, `sameAs`): risk of breaking brand schema or the "DifAi" brand query → seo.test checks the graph and that the title still starts with DifAi. No visible change.
- sirahdigital.in (separate site, owner edits): /products/difai shortened after D6; must keep its link to difai.sirahdigital.in.
- `apps/web/seo/pages.mjs` (new pages), `render.mjs` (reviewer Person), `seo.test.mjs`, `claims.test.mjs` (competitor facts need source + checked-on date); sitemap + llms.txt regenerate automatically.
- Log report: read-only on the server; no prod change.
- `LEXDRAFT/sales/` (outside repo): pitch, press note, review request, profile text.
- No API, DB or migration change. Web-only deploys + IndexNow per batch.

## Edge cases
- Listing text drifts from the site → one facts list in sales/directory-listings.md, rechecked monthly.
- Competitor changes price/features → checked-on dates; recheck 2026-12-30 (P2-C rule).
- Reviewer leaves → byline removed from all pages in one change.
- Log report must aggregate only: no IPs, query strings or signed URLs.
- A press piece or listing states something wrong → ask the site to correct it; never repeat it on our pages.

## Acceptance criteria (week 0 = 2026-12-07; week 8 = 2027-02-01)
- Bing + GSC sitemaps "Success"; ≥ 80% of non-statute pages indexed in GSC by week 4.
- ≥ 6 directory listings live; ≥ 5 genuine reviews.
- "What is DifAi?" and "Who makes DifAi?" answered correctly (DifAi = legal product for Indian advocates, made by Sirah Digital) by ChatGPT, Perplexity and Gemini by week 6.
- DifAi named in ≥ 3 of 10 buyer prompts by week 8.
- Every measurement recorded in TESTING.md at weeks 0/2/4/8.
