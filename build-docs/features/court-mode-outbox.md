# court-mode-outbox

## Purpose
What the advocate writes in court (outcome, next date, notes, tasks, reminders, photos, voice notes, pen marks, team ticks) is kept on the phone and sent once the signal returns, without overwriting anyone.

## Architecture
- Store kind `outbox`: `{id (client UUID), op, payload, baseVersion?, createdAt, attempts, state}`. Sent in order, oldest first, on reconnect and every 30 s while online.
- Each op calls the existing API route. Creates carry the client UUID as an idempotency key so a retry never makes a duplicate (server: accept `clientId`, unique per firm). Updates carry the version/updated_at they started from; the server answers 409 if it changed → item marked "clash", both versions shown for the advocate to choose.
- Screens read saved data + pending outbox items, so a note written offline shows at once ("waiting to send").
- Banner counter "N changes waiting"; "Back online · N sent ✓".

## Impact map
- Server: idempotency (`client_id` column on the written tables, or a small `client_ops` table) → **migration, needs owner approval before it runs on prod**; 409 on stale updates for hearings/next date, tasks, reminders.
- Routes: hearings/next date, case-notes, tasks, reminders, expenses, diary, documents upload (photos/voice), reviews (pen marks), team send.
- Sign-out with unsent items → warning first.

## Edge cases
- Item rejected (400/403) → kept as "failed" with the reason, never silently dropped.
- Upload too large on mobile data → waits for a steady connection.
- App killed mid-send → resent; idempotency prevents duplicates.

## Acceptance criteria
- Offline note appears immediately, sends on reconnect, exactly once (retry test).
- A next date changed online meanwhile → clash shown, nothing overwritten.
- Failed items visible with reason.
