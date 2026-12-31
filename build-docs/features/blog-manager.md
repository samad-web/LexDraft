# DifAi Blogs: reader engagement, branded PDF and the blog manager app

Owner 2026-12-31: readers should be able to download a guide (with what they chose and their own notes) as a DifAi-branded PDF to
share internally; every interaction, answer, comment and response should be collected on the server and shown in one separate
"blogs manage app" with its own login; it should also show how many blogs go out in the morning and in the evening.
Contract: `packages/types/src/blog-manager.ts`. Phase 1 of the interactive parts: [interactive-guides.md](interactive-guides.md).

## Rules

- A page must stay complete and fast without JavaScript and when the API is down: every call from a page fails silently.
- Anonymous by default: events carry the random visitor id the page views already use (`difai-vid` / `difai-sid`), no IP and no user agent stored.
  Nothing is sent under Global Privacy Control / Do Not Track, as in `apps/web/seo/track.mjs`.
- The reader's notes for the PDF never leave the browser: the PDF is made there. Only the fact of a download is counted.
- A comment is public only after a manager approves it. A response ("tell us what you need") is private, never shown on the site.
  Both forms ask people not to write client names or case details.
- Text from readers is data: escaped everywhere, plain text only, links not clickable, never put in an email subject or a log line.
- A comment or private note never carries the visitor id, so a name cannot be joined to a reader's answers (the privacy page says so).
  From an opted-out browser a private note is stored without what was pressed before it.
- Retention: 13 months, by the daily job `blog.purge.daily` (events, private notes, comments not on the site). A manager can delete any comment, note or reply for good.

## Reactions (owner 2026-12-31: "like button or a smiley button ... collected in the blocks management space")

Four buttons with an emoji and a word (Loved it, Helpful, Still confused, Not helpful) under the test and at the end of the blog. One per place,
can be changed, the last one counts. "Still confused" and "Not helpful" open a private message box ("What was missing?"), stored as a response.
Event kind `reaction`, `q` = place, `choice` = reaction; other values are dropped by the server. Shown in the manager app per blog and over all blogs.

## Data: migration 0178_blog_manager.sql (additive, idempotent; 0173-0176 are used by other branches)

- `blog_staff`: id, email (unique, lower case), name, password_hash, invite_token_hash, invite_expires_at, password_set_at, failed_count,
  locked_until, session_version, last_sign_in_at, removed_at, created_at.
- `blog_sign_in_codes`: id, staff_id, code_hash, expires_at (10 min), attempts (max 5), used_at.
- `guide_events`: id bigserial, sid, vid, slug, kind, q, choice, ok, at. Indexes on (slug, at) and (at).
- `guide_comments`: id, slug, name, body, status, created_at, decided_at, decided_by.
- `guide_comment_replies`: id, comment_id, body, staff_id, created_at.
- `guide_responses`: id, slug, choice, body, done_at, done_by, created_at.

## Public API: /api/guides (no sign-in)

`POST /events` (beacon, 204 always, bots dropped), `GET /:slug/comments`, `POST /:slug/comments`, `POST /:slug/responses`.
Slug `^[a-z0-9-]{3,120}$`, ids `^[A-Za-z0-9+_-]{1,40}$`. Name 2 to 60, body 5 to 1,500 characters. Trap field filled: answer 201 and store nothing.
Comments and responses are taken only for a guide in /guide-index.json (404 otherwise), at most 10 an hour per IP, both forms together.

## Manager API: /api/blog-manager

Its own accounts, not `users`: a blog manager can reach nothing else in DifAi, and no DifAi account token opens it.

- `POST /set-password` (invite token, 12+ characters), `POST /sign-in` (email + password, then a code by email), `POST /sign-in/verify`, `POST /sign-out`, `GET /me`.
- Session: httpOnly, Secure, SameSite=Strict cookie, path `/api/blog-manager`, 12 hours, signed with a key derived for this purpose only and checked against
  `session_version` and `removed_at` on every request. Five wrong passwords lock the account for 15 minutes; answers never say whether an email exists.
- Everything else needs the session: `GET /overview`, `GET /guides/:slug`, `GET /inbox`, `POST /comments/:id/decision` { status }, `POST /comments/:id/reply` { body },
  `POST /responses/:id/done` { done }, `POST /comments/:id/delete`, `POST /responses/:id/delete`, `POST /replies/:id/delete`.
- Accounts are made only by a script on the server, which prints an invite link (the token stands after `#`, so no web log sees it): `apps/api/src/scripts/blog-staff.ts` (invite, list, remove).

## Manager app: /blogs (React, one lazy chunk, like /sales)

`/blogs/login`, `/blogs/set-password`, then: Overview, Blogs (one row per guide, open one for its answers), Comments, Notes (the private responses), Posting (a day per row:
morning and evening counts against the target, from /guide-index.json). Phone first, light and dark, DifAi's black and white. Not indexed.
