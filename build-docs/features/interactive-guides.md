# Interactive guides

Status: phase 1 on the five guides of 2026-12-31, branch deploy/interactive-guides-20261231 (owner 2026-12-31: "yes" to putting it live that evening).

Owner 2026-12-31: guides should ask the reader something, show what they need, and be followed up, not only be posted and indexed.

- `apps/web/seo/interactive.mjs`: per slug a `check` (three questions from a trial), a `path` (yes / no steps on the reader's own matter) and a `need` (what takes most of your time). `withInteractive` puts each block before a named h2; a wrong heading fails the build.
- Everything is in the HTML and readable without JavaScript; the inline script only makes it tap-and-see.
- Phase 1 sends and stores nothing (`interactive.test.mjs` checks the script for it). Phase 2 (not built, needs the owner's yes): anonymous counts of the chosen option, and follow-up messages only to people who ask for them.
- Legal statements in a block must already be in the guide itself.
