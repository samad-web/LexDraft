# Statute section pages (S1-S5) — APPROVED 2026-12-01; S1 pilot (50 BNS sections) built as drafts

## Purpose
Answer the high-volume "section N BNS / BNSS / BSA" and "article N limitation act" searches with accurate, structured pages, at a scale Google accepts because every page carries distinct official data, not rewritten prose.

## Architecture
- **Data build (one-off script, `apps/web/seo/statutes/build.mjs`):** parse the Gazette texts (BNS, BNSS, BSA; Limitation Act Schedule) into JSON: `{act, section, heading, text, old: {act, section}, schedule?: {offence, punishment, cognizable, bailable, triable}}`. Output committed as `apps/web/seo/statutes/*.json` (source of truth; no runtime parsing).
- **Pages:** `pages.mjs` maps each JSON record to a page (kind `section`), slug `section-318-bns`, `section-187-bnss`, `section-63-bsa`, `article-65-limitation-act`. Render reuses render.mjs (Article schema, sources, Last checked) with a section template: answer (generated from fields), the section text quoted, a facts table, old-law mapping, prev/next section links, related DifAi guide/format links.
- **Libraries:** one index page per Act (`/bns-sections` etc.) listing every section; added to nav "Guides" area and llms.txt.
- **Sitemap / IndexNow:** unchanged pipeline; batches released by a `released` set (slugs) in the JSON so publishing stays a reviewable diff.

## Impact map
- `apps/web/seo/pages.mjs`, `render.mjs` (new kind), `prerender.mjs` (page count up ~10x; build time), `seo.test.mjs` (new rules), sitemap/llms.txt size, `apps/web/index.html` (links only to the Act index pages, not 1,200 links), nginx `try_files` (unchanged). Web image size grows (~1,200 small HTML files). No API, DB or engine change.

## Edge cases and failure modes
- PDF-extraction errors (merged columns, split lines): every record must pass validators — section numbers contiguous 1..N, heading non-empty, schedule values in the allowed set, old-law mapping matches the published comparison table; anything failing is held back, not published.
- Repealed/omitted or definitional sections: page shows text + mapping only (no schedule table).
- Sections with sub-section-specific classification (e.g. 318(2) vs 318(4)): table has one row per sub-section from the First Schedule.
- Thin pages: a section with < 30 words of text gets no standalone page; it is covered on its Act index.
- Amendments after 1 July 2024: "Last checked" date + India Code link on every page.

## Acceptance criteria
- 100% of published records pass validators; a random 5% sample (and every First Schedule row on the pilot) hand-checked against the Gazette PDF and logged in TESTING.md.
- Every page: title ≤ 60 with DifAi, description 120-155, answer 40-70 words, India Code source, unique title/description across the site.
- Build + tests pass; page count and sitemap match the released set; Search Console shows indexing before the next Act is started.

## Build notes (S1, 2026-12-01)
- Sources: BNS Gazette PDF (egazette 2023/250883, sha256 in bns.json), BNSS Gazette First Schedule Part I. The official BNS-IPC correspondence table uses the BILL's numbering (s.63 = abetment there, rape in the Act) — not used.
- `statutes/extract_bns.py` (PyMuPDF): Act text line by line (sections can start mid-block), headings from margin notes; Schedule by word x-position against fixed column edges, sub-rows by paragraph gap (>11pt) and page-top rows that repeat cognizable+bailable. Tried PDF lines and gap-split segments: both merge cells.
- Validators: contiguous 1..358, heading present, allowed cognizable/bailable values, no repeated value, no number missing in punishment ("for years"). Act errors fail the build; a bad Schedule row holds back only its section.
- `schedule_overrides.json`: ss.85, 259, 264, 356, 357 typed from the Gazette page images.
- IPC map: checked sources (our IPC-to-BNS table, apps/api sanhita-map.json) as they are; handbook numbers only when the BPR&D correspondence table (it IS Act numbering; earlier 'Bill numbering' note was wrong) agrees, plus correspondence rows whose subject matches the Act heading. The handbook alone is NOT trusted (s.80 -> 354D copy error). 257/358 sections have one.
- Release control: `statutes/released.json` (preview = draft, published = live). 404 page and footer skip section pages.
