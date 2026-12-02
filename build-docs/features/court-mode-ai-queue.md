# court-mode-ai-queue

**Status:** BUILT 2026-12-02 on feat/court-mode (not deployed). Changed with the owner before building (2026-12-02): requests are never sent to the AI by themselves and pre-drafting is a one-tap suggestion — drafting asks questions and shows a credit estimate, so unattended runs would spend credits and leave blanks.

## Purpose
AI needs internet. In court the advocate can still type the request; it is sent when the signal returns. Morning pre-drafting prepares likely papers before court.

## Architecture
- Offline AI actions (draft, Redraft, Check what's missing) → outbox op with the same request body; on send, the normal credit estimate/stop rules apply; result → existing push / WhatsApp "Draft ready".
- Pre-drafting (opt-in per advocate, credit estimate shown first; never silent): after prepare, for today's saved cases, draft the chosen paper type (e.g. adjournment memo) and save it with the case.

## Impact map
- Drafting routes (unchanged), credits (estimate before run), notifications, outbox, prepare.

## Edge cases
- Not enough credits when sent → normal low-credit flow; item marked failed with the reason.
- Pre-drafting off by default.

## Acceptance criteria
- Offline AI request is sent once on reconnect and notifies when ready.
- Pre-drafting never runs without the advocate turning it on; credits shown first.
