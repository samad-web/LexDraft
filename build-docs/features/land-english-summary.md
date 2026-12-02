# Feature: English summary of a land record

Status: **planned 2026-12-02, awaiting approval.**

## Purpose
- Most records are in the state language (Tamil Patta, Marathi 7/12, Kannada RTC, Hindi Khatauni). Advocates and clients elsewhere need an English reading.

## Architecture
- On request ("English summary" button on a result or saved copy), not automatic (costs credits).
- Claude (claude-sonnet-5-5, env.claudeOnly) reads the government PDF directly (vision), returns a fixed shape: state, district, sub-district, village, survey/khata/sub-division, owners (as written + English transliteration), extent + unit, land class (wet/dry/natham/poramboke…), remarks/encumbrance notes on the record, record date.
- Card is headed "Summary — check the original". Original PDF always shown first and never altered.
- Stored in `land_records.summary` (saved copy) so it isn't paid twice.
- Credits: estimate shown before running (credits-not-pages rules); suggested ½ credit.

## Impact map
- AI usage recording + spend guard (admin console), credits service, `land_records.summary`, `LandResultPanel.tsx`.

## Edge cases
- Unreadable scan / handwriting → "Couldn't read this record reliably", no partial guesses, credit not charged.
- Field missing on the record → shown as "not on the record", never invented.
- Numbers (survey no., extent) → copied exactly as printed + flagged if the model is unsure.
- AI paused for the firm/platform → button disabled with the reason.

## Acceptance criteria
1. Fixture PDFs (Tamil Patta + one other language) → fields match the hand-checked answers.
2. Missing fields come back empty, not invented.
3. Second request on the same record reuses the stored summary (no charge).
4. Unreadable input → no charge, clear message.
5. Original PDF unchanged (hash before/after).
