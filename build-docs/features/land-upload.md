# Feature: Upload a land record got elsewhere

Status: **planned 2026-12-02, awaiting approval.**

## Purpose
- When eservices is down, advocates still get Patta/FMB/EC from the client, an e-Sevai centre or the taluk office. Let them add it so it works like a fetched record (saved copy, case, title report, English summary).

## Architecture
- "Upload a record" on the Land Records screen: PDF / photo, type (Patta, FMB, EC, A-Register, other), land (district/taluk/village/survey — prefilled if a search was open), optional case.
- Stored as a document (encrypted like all documents) + `land_records` row with `source = 'uploaded'` (fetched ones `source = 'fetched'`); shown with "Uploaded by <name> on <date> — not fetched from the government site".
- Optional: "Verify on eservices" uses the existing Verify Patta service (OTP) with the reference no. printed on the Patta.

## Impact map
- land-saved-copies (`source` column), documents upload path (existing size/type limits), LandRecordsView, English summary (works on uploads too).

## Edge cases
- Not a PDF/image, too large, encrypted PDF → existing upload errors.
- Photo sideways/blurred → stored as is; summary may refuse ("couldn't read reliably").
- Uploaded copies never become shared copies (only government-fetched ones could).

## Acceptance criteria
1. Upload → document + saved copy marked "Uploaded", found by the same land search.
2. Bad file → clear error, nothing stored.
3. Upload never shown as fetched from the government (label test).
4. Other firm can't see it.
