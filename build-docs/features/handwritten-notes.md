# Handwritten notes read by AI (handwritten-notes)

**Status:** BUILT 2026-12-29 on feat/court-offline-notes-20261229 (not deployed). Owner asked the same day ("take notes using iPads … our AI can answer and draft it"), for the Ganesh onboarding on 2026-12-30. Reverses part of the 2026-11-25 review-copy decision ("pen marks are a picture: no handwriting recognition"): pen marks on review copies stay pictures; this is a separate pen pad whose pages are read into text on request.

## Purpose
Advocates write notes by hand on an iPad (Apple Pencil), a phone or paper. DifAi turns that writing into text the advocate checks, then uses it for drafting: in the Draft box, or saved as a case note (AI drafting already reads a case's notes).

## What the advocate sees
- **Write by hand** next to Dictate / Voice note in: the Draft box (both composers in DraftBotModal), a case note being written (CaseNotesPanel), and Court Mode → a saved case → Write in court.
- The pad: a white ruled sheet; Black / Blue pen, Eraser, Undo, Delete page, up to 6 pages (the photo picker keeps the cap), **Photo of notes** (photos of paper notes become pages too).
- **Read my writing** (½ credit a page): the text comes back in an editable box. Words DifAi could not read are marked `[unclear]` (an ordinary word may show `[unclear: likely word]`; a name, date, amount, number, case or section number never gets a guess), with a line saying how many. Blank pages are not charged. **Use this text** adds it to the Draft box / note; in Court Mode, **Save as case note**.
- Court Mode, no signal: **Save as picture** keeps the pages on the phone (outbox `file` items, named "Handwritten note 29-12-2026 10.42.png") and files them in the case documents when the signal is back. Reading needs internet; the button says so.

## Architecture
- API `POST /api/handwriting/read` (routes/handwriting.routes.ts; requireAuth + requireActivePlan + drafting.ai; 40 reads an hour per user). Body `{ pages: [{ mime: png|jpeg|webp, dataBase64 }] (1–6, base64 ≤ 5 MB each: Claude's limit is on the base64 text), hint? }`. `hint` = case title, only to recognise a name written clearly; never put into the text.
- services/handwriting.service.ts: one Messages call on `env.ANTHROPIC_MODEL` (Claude only, owner 2026-11-19), images as base64 blocks, server-side refusal fallback (`fallbacks: "default"`, as format-reader), key rotation via withKeys. Prompt: transcribe only; keep language (English/Tamil/mixed), abbreviations and layout; column notes → `| a | b |` rows (evidence-tables form); never guess names, dates, amounts, case or section numbers → `[unclear]`. Dev: Claude Code route (not metered).
- Credits: `handwriting_read` 0.5 per page (api + web credit-costs, mirrored). withCredits refunds a failed or empty read, or one the advocate left before it arrived. No migration (credit_ledger.action is text).
- Web: components/HandwritingPad.tsx (pad + HandwritingButton), lib/handwriting.ts (sheet → 1240 px PNG; photo → ≤ 2000 px JPEG, made smaller until it fits 3.6 MB a page and all pages fit the 16 MB request; pages exported one at a time; base64; POST). Palm rejection from lib/review-ink (`shouldDraw`: once the Pencil touches, finger touches don't draw; Safari stylus touches don't scroll); each stroke follows one pointer only (a palm or second finger never joins it; the Pencil arriving replaces a palm's line). Pictures are saved all-or-nothing (never queued twice), photos named .jpg.

## Cost
Roughly 1,600 input + 300–800 output tokens a page on Sonnet 5.5: about ₹0.5–1 a page. ½ credit (₹1.25 at the credit floor) covers it. **Owner to confirm the price.**

## Edge cases
- Blank pages: not sent. A read with no text found: refunded, "No writing was found".
- Photo still too large at 1100 px and quality 0.55: "take it again a little further away".
- Refusal or provider failure: friendly message, credits refunded.
- iPhone app (iPhone-only build): the pad works; on iPad use the website from the Home Screen for a full-size sheet.

## Not built
- Reading the pen marks of an existing review copy or a "New handwritten page" in Documents (could reuse the same endpoint later).
- Reading the pictures saved offline once back online (open the case document and use Photo of notes in the pad).

## Acceptance criteria
1. Write by hand appears beside Dictate in the Draft box, case notes and Court Mode.
2. Apple Pencil writes; a resting palm does not; fingers write until a Pencil is used.
3. Read my writing returns editable text; unreadable parts are `[unclear]`, never guessed.
4. Offline in Court Mode, Save as picture keeps the pages and they reach the case documents when back online.
5. ½ credit a page; a failed or empty read costs nothing.
