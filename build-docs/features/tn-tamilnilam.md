# Feature: Patta transfer history (tamilnilam.tn.gov.in)

Status: **planned 2026-12-02, awaiting approval.**

## Purpose
- Shows online Patta transfers on a survey number since 2016 (who it moved from/to, when) — a quick ownership-chain check before the full title search.

## Step 0 — one read-only probe
- Is "Patta Transfer History Details" public or behind a citizen login/OTP; inputs; result format. Written here before building.

## Architecture
- Third TN adapter in the land worker: service `transfer-history`; inputs district → taluk → village → survey/sub-division (same picker); gate per probe (advocate types any OTP/captcha).
- Result: government page as PDF → saved copy, case/title report ("revenue" search).
- Application status for a transfer stays on eservices (already live, `app-status`).

## Edge cases
- Transfers before 2016 / offline transfers → note "online transfers from 2016 only".
- No transfers → kept as a result (evidence).

## Acceptance criteria
1. Fixture flow test from saved pages.
2. Result carries the "2016 onward" note.
3. Live read-only smoke passes before switch-on.
