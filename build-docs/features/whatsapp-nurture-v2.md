# WhatsApp nurture v2

Status: built on branches `feat/nurture-v2-*` (from `feat/nurture-v2` 630f43d), **not deployed**.
Everything is seeded switched OFF. Nothing goes to Meta or to a lead until the owner submits the templates and switches a flow on.

## What v2 is

The second version of the sales WhatsApp follow-up (v1: [sales-pipeline.md](sales-pipeline.md), the 7-day plan of 2026-12-20).
It replaces the v1 sign-up, paid and student flows with five flows built from the 39-message plan the owner approved on 2026-12-29,
after eight simulated reviews (six lead personas, a Meta/WhatsApp compliance review and an engine review).

- Plan and review page (messages, sequences, review findings): https://claude.ai/artifact/DQh4Wp7PzPAUB7sVFrbw5X
- Template catalogue: `apps/api/src/services/sales/templates-v2.ts` (`V2_TEMPLATES`, 28 templates; `NOTPAID_REASONS`, `DEMO_DONE_REASONS`, `STOP_PROMOTIONS`).
- Contract: `packages/types/src/sales.ts` (triggers, template fields, flow settings), migration `0146_nurture_v2.sql`.

What changed from v1, in short:

- **Consent first.** Marketing templates go only to leads with a recorded WhatsApp consent. v1 used `message_opt_in`, which defaults to true and only means "has not sent STOP ALL".
- **Day 0 by where they came from**: Meta ad, the Section 138 guide, or anything else (`channel`, `topic` on the lead, fixed at sign-up).
- **Links in buttons, never in the body**; named variables only; every marketing template has the footer "Reply STOP to opt out" and a "Stop promotions" quick reply.
- **One nurture flow at a time per lead** (exclusive group with priorities), a reply pauses the flow for 72 h instead of ending it, and booking a demo stops the not-paid flow.
- **A message that can't go is skipped, not fatal** (`onSendFail: 'skip'`): over the cap, no consent, template not approved yet.
- **Meta review from the app**: submit a template for approval and read Meta's verdict back (below).
- New triggers: `SIGNED_UP` (account owner, after a 30-minute settle), `CHECKOUT_STARTED`, `DEMO_MISSED`.

## The five flows

Seeded by `services/sales/defaults-v2.ts` (`ensureDefaultsV2`, called wherever `ensureDefaults` is: the sales job and the
admin Sales pages). Each has a `seed_key`; an existing row is never overwritten, so the owner's edits survive. All start inactive.
The old v1 flows stay as they are (inactive); nothing is deleted.

Common settings: `exclusiveGroup: 'nurture'`, `stopStages: WON, LOST, DISQUALIFIED`, `pauseOnReplyHours: 72`, every message step
`onSendFail: 'skip'`. Windows: `instant` for the first message after the lead's own action, `evening` for scheduled marketing,
`utility` for utility templates.

| seed_key | Name | Priority | Start | Steps |
|---|---|---|---|---|
| `v2_signup` | v2 Sign-up: first 9 weeks | 6 | `SIGNED_UP` | 30 min; student → `student_day0_v2`, end; demo booked → end; `paid_social` → `open_meta_v2`, topic s138 → `open_s138_v2`, else `signup_day0_v2` (instant); 2 d `notpaid_day2`; 2 d `notpaid_day4_chambers` / `_firm` / `_solo`; 3 d `notpaid_day7` + wait for reply (5 reasons, 3 d) → notify + task each; timeout → `notpaid_day10`; 11 d `tip_s138_dates`; 28 d `tip_cnr`; 14 d `tip_week_ahead`. Stops on `APPOINTMENT_BOOKED`. |
| `v2_checkout` | v2 Checkout not finished | - (not in the group) | `CHECKOUT_STARTED` | 2 h, `payment_pending` (utility). |
| `v2_demo_missed` | v2 Demo missed | 5 | `DEMO_MISSED` | `demo_missed` (utility); 2 d `demo_missed_short`; 5 d `demo_keep_open` (utility) + reply: Keep it open → task "Call to rebook the demo" (4 h), Close it → task "Close the demo request (lead said close it)". Stops on `APPOINTMENT_BOOKED`. |
| `v2_demo_done` | v2 Demo done | 3 | `STAGE_CHANGED` stage = DEMO_DONE | 1 h `demo_done_day0`; 2 d `demo_done_day2`; 3 d `demo_done_day5` + reply (5 reasons, 3 d) → notify + task. |
| `v2_paid` | v2 Paid: first week | 1 | `STAGE_CHANGED` stage = WON, not a student | 3 h; drafts ≥ 1 → `paid_first_draft` else `paid_day0_v2`; 1 d `paid_day1_chambers_v2` / `_firm_v2` / `paid_day1_v2`; 2 d drafts since paid ≥ 1 → `paid_day3_v2`, else `paid_no_draft` + task "Call paid user with no draft yet"; 4 d `paid_day7` (the approved v1 template) + any reply → "Feedback from a paying customer". Stop stages LOST, DISQUALIFIED. |

Reply tasks are HIGH, due in 4 h (the "Close it" task: NORMAL, 24 h). The not-paid reasons reuse the v1 day-5 task texts plus
"Client data safety" → "Answer the data question (owner-approved facts only)" and "Payment problem" → "Help finish the payment".
`v2_checkout` has no `pauseOnReplyHours`: a reply ends it, so the payment reminder never arrives days late.

Every graph passes `flowProblems` (one start, everything connected, no loop without a wait) and every template key is a v2
template or `paid_day7` (unit test `defaults-v2.test.ts`; the full `graphSchema` check runs once the engine's new triggers and
condition fields are merged).

## Consent

- Consent = `crm_leads.whatsapp_consent_at` (source in `whatsapp_consent_source`), copied from `consent_log`
  `consent_type 'whatsapp_updates'`, version `v1`. `message_opt_in` is not consent.
- MARKETING template: needs consent, no `marketing_opt_out_at`, and `message_opt_in`. UTILITY: `message_opt_in` only.
- "Stop promotions" / STOP: no more marketing (`marketing_opt_out_at`); demo and payment messages still go. STOP ALL: nothing.
- Wasi `consent_required` and `contact_opted_out` are permanent and update the flags.
- The sign-up WhatsApp box was removed by the owner on 2026-12-25 and is **not** re-added. Consent comes from Settings, a
  WhatsApp reply ("Yes, send tips"), START, or the demo form.

## Caps and windows (engine branch)

- Marketing caps: at most 1 a day (IST), 3 in 7 days, 40 h apart within the nurture group. Over the cap the step is deferred
  (up to 3 days), then skipped.
- Windows (IST): `instant` 07:30-23:30, `evening` 19:00-20:45 Monday to Saturday, `utility` 09:00-21:00.

## The shared number

The WhatsApp number is shared with the owner's other product (Wasi CRM). An inbound message creates a lead or fires a
trigger only when the phone is already known (lead, user, demo request) or the text mentions DifAi ("Hi DifAi" prefill).
Anything else is stored unrouted (`crm_messages.lead_id` null, `unrouted_reason`), with no reply and no STOP applied.

## Submitting templates to Meta

Templates are created on Wasi with `POST /api/v1/templates` (`services/sales/wasi-templates.service.ts`): category Marketing or
Utility, language `en`, the body with named variables, `bodyParamExamples` from the template's samples, footer and buttons. A
header is sent only when `header_type` is not NONE, with `headerMediaUrl` from `platform_settings.sales_media[header_media_key]`
(refused when that file is missing). Before anything is sent, `validateForMeta` checks what Meta would refuse: name
`^[a-z0-9_]{1,512}$`, body ≤ 1024, only known variables, none first or last, a sample for each, footer ≤ 60, button text ≤ 25,
≤ 10 buttons, ≤ 2 link buttons (https only, no wa.me), unique quick replies.

Admin API (superadmin, audited):

- `POST /api/admin/sales/templates/:id/submit-approval` body `{ "force"?: boolean }`: validates (400 with `details.problems`),
  refuses with 409 while the template is `pending` or `approved` unless `force`, submits, and stores `wasi_template` (the Wasi
  name, `difai_<key>` for v2), `wasi_template_id`, `wasi_status`, `wasi_category` (what Meta gave; when it differs, the warning
  is kept in `wasi_reason`), `wasi_submitted_at`. Audit `sales.template.submit`. A Wasi error leaves the status as it was.
- `GET /api/admin/sales/templates/:id/approval-status`: reads the template back from Wasi (by id, else the newest with its name)
  and stores `wasi_status`, `wasi_category`, `wasi_reason`, `wasi_status_at`.
- Every template the admin API returns has `category, footer, buttons, samples, headerType, headerMediaKey, wasiStatus,
  wasiCategory, wasiReason, wasiSubmittedAt, wasiStatusAt` and `approvalStatus` (`wasiStatus` or `not_submitted`). Create and
  update accept `category, footer, buttons, samples`.
- Without Wasi (console provider or no key): 503 "Wasi is not configured".

The sales job (every 5 min) refreshes `pending` and `paused` templates at most every 15 minutes (claim
`platform_settings.sales_wasi_status_sync`) and alerts the admins once when one becomes rejected, paused or disabled.

CLI, in the api container (needs only its env):

```
node dist/scripts/nurture-v2-submit.js --dry-run            # the exact JSON bodies, nothing sent
node dist/scripts/nurture-v2-submit.js                      # every v2 template not yet submitted, 400 ms apart
node dist/scripts/nurture-v2-submit.js --keys a,b [--force] # only these
node dist/scripts/nurture-v2-submit.js --status             # refresh and print every v2 template's status
```

One line per template: `key | wasi name | status | category | warnings | error`. Exit 1 when any template failed.

After approval: check each template's Meta category in Wasi (Meta may move a Utility template to Marketing).

## Launch gates (from the review; the owner decides)

Before any v2 **marketing** flow:

- G1 DifAi's own WhatsApp number, display name "DifAi", business verification done.
- G2 Consent recorded on every path we keep, privacy text updated, Wasi consent calls working.
- G3 Reply router, split STOP, the "Stop promotions" tap and the shared-number filter deployed and tested.
- G4 A named person answering replies, with alerts reaching them.
- G5 A /security page and the FAQ fixed; data-safety text signed off.
- G6 Caps, exclusivity and windows pass their tests.
- G7 Every template the flow uses is approved with the expected category; `flowProblems` is empty.
- G8 The old v1 Sign-up, Paid and Student flows off when their v2 version goes on; "Re-engage silent leads" off.
- G9 Delivery and read status stored (`message.status` webhook).

Rollout order: utility first (checkout, demo missed; allowed on the shared number with the filter on), then v2 Paid, then v2
Sign-up (first 50 consented sign-ups, then everyone after 7 clean days), then v2 Demo done.

## Not built yet

- Videos (V1-V15): every template is text-first; a VIDEO-header copy (`<wasi name>_video`, `header_media_key`) comes later.
- A dedicated WhatsApp number for DifAi.
- Tamil (and other language) templates.
- The enterprise path (9 or more advocates).
- `reply_ready`, `callback_missed`, `plan_active_v2` and the monthly update templates.
- The /security page.

## Owner decisions open

1. Dedicated number for DifAi (default: yes; no marketing until it exists).
2. Data-safety facts for the /security page and FAQ (until then data questions get a person, not a template).
3. Who answers replies and when (default: owner plus one named person, Monday to Saturday 10:00-19:00, 2 h).
4. Trial or a first free draft (default: no).
5. Student access (default: no student plan; one honest message with a waitlist button).
6. Enterprise quotes: who sends them and how fast.
7. When to submit the templates (the CLI or the endpoint) and which flows to switch on, in the rollout order above.
