# Feature: Terms of Service + Privacy Policy PDF by email

Status: **built 2026-12-29 (branch feat/legal-pack-email), not deployed.** Migration 0149.

## Purpose
- Owner, 2026-12-29: everyone who signs up and pays, the first time, should automatically get the Terms and Privacy conditions as one PDF by email, at the email address they signed in with.
- Free (complimentary) accounts given from the admin never pay, so they get it when the account is given.

## When it is sent
| Reason | Trigger | Where it is queued |
|---|---|---|
| `first_payment` | the firm's **first** paid invoice (plan, brief pack, custom plan or admin credit sale) | `subscriptionInvoiceService.issueForPayment`, beside the invoice email (`apps/api/src/services/subscription-invoice.service.ts`) |
| `complimentary` | a free account is given (new or existing account) | `complimentaryService.grant`, after the transaction (`apps/api/src/services/complimentary.service.ts`) |
| `manual_resend` | "Send again" on the admin firm page | `POST /admin/legal-pack/resend` |

- Every trigger queues the `legal.pack_email` job (`jobs.service.ts`), so a payment or a grant never waits on, or fails because of, the email. The queue call itself never throws.
- **First payment only.** The job sends for an invoice only when the firm has no earlier invoice and no paid billing event (`subscription_active` / `renewed` / `plan_changed` / `pack_bought`, not provider `test`, amount > 0) more than a day before it. That leaves out renewals, later packs, and customers who paid before invoices were issued. The day of slack keeps the same first payment's own events (Razorpay sends `activated` beside `charged`) from counting as "earlier".
- **Never automatically to** superadmins, test accounts (`BILLING_TEST_EMAILS`, `SIGNUP_TEST_EMAILS`), demo firms (`is_demo`) or simulated payments (a `billing_events` row with provider `test` for the payment: these issue no invoice anyway). These are recorded as `skipped` with the reason.
- **Once per version.** An automatic send of a document version reaches a user once (a unique index on `(user_id, legal_version)` where `status = 'sent'` and the reason is not `manual_resend`, plus an advisory lock per user + version). A free account that later pays does not get it a second time. A manual resend is outside that rule on purpose, and also ignores the superadmin / test skips (a deliberate admin action, useful for testing).
- **To whom**: the firm owner's sign-in email (`users.email`): the earliest active Solo Advocate / Managing Partner of the firm, else its earliest active user (the same person the invoice is billed to). For a free account, the account's owner.

## The email
- From the usual sender (Google SMTP as support@sirahdigital.in, email-smtp). Replies go back to that address.
- Subject: **Your DifAi Terms of Service and Privacy Policy**.
- Body (plain English): Hello <name>, thank you for joining DifAi; attached is one PDF with the Terms of Service and Privacy Policy (version X, effective Y); "These are the terms you agreed to when you signed up." (a free account: "These are the terms that apply to your DifAi account.", because an admin-made account did not sign up itself); also at https://difai.in/legal; reply with questions; signed **Team DifAi, Sirah Digital**. No personal names of the proprietor.
- Attachment: `DifAi-Terms-and-Privacy-v{version}.pdf`.

## The document
- `apps/api/assets/legal/DifAi-Terms-and-Privacy.pdf` + `apps/api/assets/legal/legal-pdf.json` (`{ version, effective, sourceHash, generatedAt }`), generated separately (feat/legal-pack-web, `apps/web/scripts/build-legal-pdf.mjs`).
- Read at runtime from `dist/services/../../assets/legal`, i.e. `/app/assets/legal` in the API image (the same way `migrations/` is resolved). The API Dockerfile copies `apps/api/assets` into the runner image (`COPY --from=build ... /workspace/apps/api/assets ./assets`); before this change only `dist`, `node_modules`, `package.json` and `migrations` were in the image.
- **Never outdated**: if `legal-pdf.json` or the PDF is missing, unreadable, not a PDF, or its `version` is not `TERMS_VERSION` (`apps/api/src/lib/legal.ts`), nothing is sent: the attempt is recorded `failed` with a clear error, logged at error level and written to the error log (`/admin/errors`, method `JOB`, path `legal.pack_email`). The job does not retry (it would not help). Regenerate the PDF whenever `TERMS_VERSION` changes.
- SMTP not configured: recorded `skipped` ("SMTP is not configured") and logged; nothing thrown.
- The mail server refuses it: recorded `failed` and the job throws, so pg-boss retries (3 times, backoff from 2 minutes); each attempt is its own row.

## Data (migration 0149)
`legal_pack_emails`: `id`, `user_id`, `firm_id` (both `on delete set null`, so the record of what was sent stays), `email`, `legal_version`, `reason` (`first_payment` | `complimentary` | `manual_resend`), `status` (`sent` | `failed` | `skipped`), `error`, `created_at`, `sent_at`. Unique `(user_id, legal_version) where status = 'sent' and reason <> 'manual_resend'`. Additive and idempotent.

## Admin
- `GET /admin/legal-pack/sends[?firmId=]` (superadmin): the latest 200 sends (email, firm, version, reason, status, error, time), whether the PDF on the server is ready (version / error), and with `firmId` the person it goes to.
- `POST /admin/legal-pack/resend { userId }` (superadmin, zod strict): sends now (reason `manual_resend`), audited `legal_pack.resend` (target the user; payload status, error, version, firm, email, send id), returns `{ status, error, send }`.
- Mounted in `routes/index.ts` with `requireAuth, requireSuperadmin`; the router checks superadmin again itself.
- Firm page (`/admin/firms/:id`): small card **Terms & Privacy emails** — to whom, the last attempt (status, version, why, when, error), a warning when the PDF is not ready, and **Send again**.

## Existing customers (backfill)
Owner decision: existing customers are **not** emailed automatically. `apps/api/src/scripts/legal-pack-backfill.ts` lists active paid (`PAID_NOW`) and current free firms whose owner has no `sent` row for the current version (superadmins, test accounts and demo firms left out). Dry run by default; `--send` sends through the same rules (once per version, nothing outdated), one a second, recorded as `first_payment` (paid) or `complimentary` (free).

In the API container (compiled):

```
docker exec <api container> node dist/scripts/legal-pack-backfill.js          # list only
docker exec <api container> node dist/scripts/legal-pack-backfill.js --send   # send
```

## Tests
- `apps/api/src/services/__tests__/legal-pack-email.test.ts` — first payment sends (subject, body, file name, real one-page PDF fixture made with pdf-lib in `src/__tests__/fixtures/legal-pdf-fixture.ts`); renewal / earlier paid event / simulated payment / superadmin / test emails / demo firm send nothing; complimentary; once per version; manual resend outside it; version mismatch, missing PDF, missing json → failed + error log; SMTP off → skipped; mail refused → failed + retry; queueing never throws.
- `apps/api/src/services/__tests__/legal-pack-hooks.test.ts` — the invoice queues `legal.pack_email` (and a redelivered payment does not); the queue being down never fails the invoice; a free account grant queues it (a duplicate grant does not).
- `apps/api/src/routes/__tests__/admin-legal-pack.test.ts` — superadmin only; list shape; resend audited; strict body.
- `apps/web/src/admin/views/__tests__/legal-pack-email-card.test.tsx` — the card.
- `signup-flow.integration.test.ts` — the first payment queues one `legal.pack_email` job (needs TEST_DATABASE_URL).
