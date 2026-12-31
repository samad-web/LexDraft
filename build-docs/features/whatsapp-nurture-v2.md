# WhatsApp nurture v2

Status: built on branches `feat/nurture-v2-*` (from `feat/nurture-v2` 630f43d), merged on `feat/nurture-v2` with the review
fixes of 2026-12-29, **not deployed**.
Everything is seeded switched OFF, and the reply router is `off`: on deploy nothing a customer sees changes until the owner
switches something on. All 28 v2 templates were already submitted to Meta through Wasi under their `wasiName`
(`difai_<key>`; 24 approved, 4 utility pending on 2026-12-29): they are linked by name, never submitted again.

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
| `v2_demo_done` | v2 Demo done | 3 | `STAGE_CHANGED` stage = DEMO_DONE | 1 h `demo_done_day0` (evening: an admin's stage change, not the lead's action); 2 d `demo_done_day2`; 3 d `demo_done_day5` + reply (5 reasons, 3 d) → notify + task. |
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
- "Stop promotions" / STOP: no more marketing (`marketing_opt_out_at`); demo and payment messages still go. STOP ALL: nothing
  more from DifAi (`message_opt_in = false`). Both are recorded in DifAi only: **DifAi never calls Wasi `contacts/consent
  opted_out`** (not for STOP ALL, not for a wrong number), because the number is shared and Wasi's opt-out is final and would
  block the other product too.
- START only undoes an earlier stop (`message_opt_in = false` or `marketing_opt_out_at` set): messages come back, and marketing
  only if the lead had consent before (STOP keeps `whatsapp_consent_at`). START never creates consent and never calls Wasi.
  A START from a lead who never stopped is an ordinary message (`other`): "start" is a common bot keyword on a shared number.
- Wasi `consent_required` and `contact_opted_out` are refusals; `contact_opted_out` also sets `message_opt_in = false`.

### The old (v1) flows without consent

The 4 old flows are unchanged, but the consent gate applies to them too, and their message steps have no `onSendFail`, so the
default `stop` applies: for a lead without consent the run **stops at its first MARKETING step** (`signup_day0`, `paid_day0`,
`student_day0`...) with "Message not sent: No WhatsApp consent recorded for marketing messages", sends nothing and alerts
nobody. UTILITY steps (`whatsapp_*`, demo messages) still go. In production almost no lead has consent, so switching an old
marketing flow on now reaches almost nobody. Test: `sales.integration.test.ts` "an old flow without onSendFail...".

### Rules (automations)

A rule's SEND_MESSAGE swallows only DifAi's own MARKETING skips (no consent, "Stop promotions", over the caps): logged as an
activity, not an error. A Wasi refusal (`consent_required`, `template_not_approved`, `contact_opted_out`, send_failed...), a
template Meta has not approved, and any UTILITY failure throw as before v2, so `automation_runs` shows ERROR. The live rules
(demo confirmation, both demo reminders) are UTILITY: a failure there is visible as before.
- The sign-up WhatsApp box was removed by the owner on 2026-12-25 and is **not** re-added. Consent comes from Settings, a
  WhatsApp reply ("Yes, send tips"), START, or the demo form.

## Caps and windows (engine branch)

- Marketing caps: at most 1 a day (IST), 3 in 7 days, 40 h apart within the nurture group. Over the cap the step is deferred
  (up to 3 days), then skipped.
- Windows (IST): `instant` 07:30-21:00 every day (one 21:00 end for marketing and utility: no marketing late at night),
  `evening` 19:00-20:45 Monday to Saturday (never on a skip date), `utility` 09:00-21:00.

## How v2 templates are sent

A v2 template (`seed_key = 'v2'`) is always sent as its approved Wasi template, inside the 24-hour window too, so its buttons
(links, "Stop promotions", answer buttons) and footer are kept; it is never sent as free text. When it is not approved
(`wasi_status` not `approved`, no `wasi_template`, or not in Wasi's approved list) the send is a skip
(`template_not_approved`), in simulated mode as well. Older templates keep today's behaviour: free text inside the window,
the approved Wasi template outside it.

## Video versions (live since 2026-12-31)

16 v2 messages go with a video (Marketing/difai-whatsapp-videos-v2-2026-12-29, GUIDE.html = message to video). Each video version is its own Meta template, `<wasi_template>_video`, created through Wasi `POST /api/v1/templates` as multipart (`data` = the same body, footer, buttons and examples as the approved text template, `header: {type: VIDEO}`; `file` = the mp4). Meta approved all 16 on 2026-12-31 within an hour (Marketing).

Once approved, Wasi attaches the submitted video to every send of that template, so DifAi sends it like any template (no `headerMediaUrl`, no code change). On live the 16 `crm_message_templates` rows point at the video copy: `wasi_template = difai_<key>_video`, `header_type = VIDEO`, `header_media_key = wa-video-NN`. The text templates stay approved as a fallback: to go back, set `wasi_template` to the name without `_video` and `header_type` to NONE.

Seeds never overwrite live rows, so `templates-v2.ts` still lists the text names. Tested on the owner's test number: one send straight through Wasi and one through `sendToLead` (as flows send), both delivered with the video. Videos 5, 6 and 10 show prices: a price change means a new video and a new approval.

## The shared number

The WhatsApp number is shared with the owner's other product (Wasi CRM). An inbound message creates a lead or fires a
trigger only when the text mentions DifAi (`/\bdifai\b/i`, the "Hi DifAi" prefill) or the phone is known:

- a user (account) or a demo request with that phone, or
- a lead that is not a bare WhatsApp lead. A lead with source `WHATSAPP`, no `user_id` and no `demo_request_id`, none of whose
  inbound messages ever mentioned DifAi, is **not** known: the old webhook made such a lead for every number that wrote since
  2026-12-28, Wasi CRM customers included.

Anything else is stored unrouted (`crm_messages.lead_id` null, `unrouted_reason 'unknown_number_shared_inbox'`) with only the
phone, the time, the reason and the media type: **never the text** (`body` is empty) and never the media id. The wamid is kept
so a redelivery is recognised. No reply, no task, no STOP processing.

## The reply router (sales setting `replyRouter`)

`PATCH /api/admin/sales/settings {"replyRouter": "off" | "tasks" | "replies"}`; read back in `GET /settings`. Default `off`
(also for any unknown value).

Always on for a known lead, whatever the setting: STOP / STOP ALL / START (with their one-line confirmations), the consent
buttons "Yes, send tips" / "No thanks", the "Tell me first" student button (sets `crm_leads.student_waitlist_at` and replies
"Noted. We will message you once when a student plan opens."), and a waiting flow step's options (wait_reply).

| replyRouter | What else happens with a reply |
|---|---|
| `off` (default) | As before v2: a run waiting for a reply takes it (its options or its 'any' output), MESSAGE_RECEIVED fires. No intent answers, no acknowledgement, no router tasks. A pausing (v2) flow still holds for a person, but v2 flows are off until the owner switches them on. |
| `tasks` | The router makes a task for a person (price, who is this, data question, call me, voice note, other; wrong number: "Wrong number: check this lead"). Nothing is sent to the customer. |
| `replies` | Tasks plus the automatic answers: the price list, "who is this", the 12-hour acknowledgement ("Someone from the DifAi team will reply here by..."), and for a wrong number: sorry + DifAi stops messaging the number (DifAi only, never Wasi). |

Intents are deliberately narrow (`lib/sales/reply-intents.ts`): wrong number is the whole message only ("wrong number",
"galat number hai", "thavaru number"...; "not me, my junior booked it" is not); price needs a price word ("how much", price,
kitna/kitne, evlo/evvalavu, fees, cost, ₹ + a number, plan price; not "charge sheet", "Rs 50000", "rate of interest", "court
fee"); data safety needs "train on" / "training data", "is it safe" / "data safe" (not "on the train"); who is this needs "aap
kaun", "kaun ho", "kaun hai" (not "kaun sa document") or "what is this" as the whole message. Anything unclear is `other`.

The acknowledgement and the consent question are claimed once (an activity row inserted under a per-lead
`pg_advisory_xact_lock`), so two messages handled at the same moment send one.

## Submitting templates to Meta

Templates are created on Wasi with `POST /api/v1/templates` (`services/sales/wasi-templates.service.ts`): category Marketing or
Utility, language `en`, the body with named variables, `bodyParamExamples` from the template's samples, footer and buttons. A
header is sent only when `header_type` is not NONE, with `headerMediaUrl` from `platform_settings.sales_media[header_media_key]`
(refused when that file is missing). Before anything is sent, `validateForMeta` checks what Meta would refuse: name
`^[a-z0-9_]{1,512}$`, body ≤ 1024, only known variables, none first or last, a sample for each, footer ≤ 60, button text ≤ 25,
≤ 10 buttons, ≤ 2 link buttons (https only, no wa.me), unique quick replies.

Admin API (superadmin, audited):

- `POST /api/admin/sales/templates/:id/submit-approval` body `{ "force"?: boolean }`: refuses with 409 while the template is
  `pending` or `approved` unless `force`. It first checks Wasi's list for a template with that name: if there is one, it
  **links** it (id, status, category, reason, time; `linked: true` and a warning "linked, not submitted again") and never POSTs,
  even with `force`. A list error is a 400, never a blind POST. Otherwise it validates (400 with `details.problems`),
  submits, and stores `wasi_template` (the Wasi
  name, `difai_<key>` for v2), `wasi_template_id`, `wasi_status`, `wasi_category` (what Meta gave; when it differs, the warning
  is kept in `wasi_reason`), `wasi_submitted_at`. Audit `sales.template.submit`. A Wasi error leaves the status as it was.
- `GET /api/admin/sales/templates/:id/approval-status`: reads the template back from Wasi (by id, else the newest with its name)
  and stores `wasi_status`, `wasi_category`, `wasi_reason`, `wasi_status_at`.
- Every template the admin API returns has `category, footer, buttons, samples, headerType, headerMediaKey, wasiStatus,
  wasiCategory, wasiReason, wasiSubmittedAt, wasiStatusAt` and `approvalStatus` (`wasiStatus` or `not_submitted`). Create and
  update accept `category, footer, buttons, samples`.
- Without Wasi (console provider or no key): 503 "Wasi is not configured".

The sales job (every 5 min), at most every 15 minutes (claim `platform_settings.sales_wasi_status_sync`) and with one Wasi list
call, refreshes `pending`, `paused` and `approved` templates (Meta can pause or disable an approved one after a quality drop)
and links the rows that name a Wasi template but were never linked (`wasi_template` set, `wasi_status` null: the 21 live v1
templates and the v2 seed): it stores `wasi_template_id`, status, category and `wasi_status_at`. It alerts the admins once when
a template becomes rejected, paused or disabled.

The v2 seed sets `wasi_template = wasiName` on the rows it inserts. The seed has never run in production, so on the first
start after deploy it inserts the 28 rows with their names, and the next sync links them.

Switching a flow on (`PATCH /flows/:id {active: true}`, create with `active`) runs `flowProblems` with Meta's status per
template: a template that is not approved is a problem, and so is a v2 template with no status yet ("not linked yet"). An
older template with no status is sent as before and is not a problem. The flow-settings route uses the engine's
`flowSettingsSchema` bounds (`pauseOnReplyHours` ≥ 1, `exclusiveGroup` not empty, ≤ 10 `stopOnTriggers`): a bad value is a 400.

CLI, in the api container (needs only its env):

```
node dist/scripts/nurture-v2-submit.js --dry-run            # the exact JSON bodies, nothing sent
node dist/scripts/nurture-v2-submit.js                      # every v2 template not yet submitted, 400 ms apart
node dist/scripts/nurture-v2-submit.js --keys a,b [--force] # only these
node dist/scripts/nurture-v2-submit.js --status             # refresh and print every v2 template's status
```

One line per template: `key | wasi name | status | category | warnings | error`. Exit 1 when any template failed. The CLI uses the
same submit function, so a template already on Wasi is linked ("linked, not submitted again" in the warnings column).

After approval: check each template's Meta category in Wasi (Meta may move a Utility template to Marketing).

## Testing a flow on your own phone

Admin: Sales → Wireflow → open a flow → **Test on my phone** (POST /admin/sales/flows/:id/test-run).
Script: `docker exec lexdraft-api-1 node dist/scripts/flow-test.js --flow v2_signup [--account chambers --channel paid_social ...]`.
Both use services/sales/flow-test.ts:

- the whole flow runs now on the number's lead (phones are unique; a new number becomes a "Flow test" lead without the new-lead automations);
- waits are skipped and messages go as if replying (no send windows, quiet hours or caps), 5 s apart;
- a wait-for-reply step waits up to 90 s (0-300) for a real tap from the phone, then takes "no reply";
- the branch facts (office, came from, topic, demo, drafts) override the lead's own;
- the admin ticks "this is my own number": the yes to tips is recorded (source admin_test);
- the test run's next_run_at stays 30 days ahead, so the jobs worker never moves it; it refuses a lead that is in the flow for real, has sent STOP ALL, or is at a stop stage.

Meta still applies its per-person limits: a burst of marketing templates to one number is refused with error 131049
(first test 2026-12-29: 1 of 19 delivered). Test one flow at a time, a day apart, or read the copy in the bubble page.
DifAi gets no delivery receipts for sales messages yet (all show "sent"): Wasi's per-message status
(GET /api/v1/messages/:id/status) has the truth.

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
7. Which flows to switch on, in the rollout order above, and when to set `replyRouter` to `tasks` and then `replies`. (The
   templates are already submitted through Wasi; the sync links them.)
8. Whether the 5 people who ticked the old sign-up box (consent_log `whatsapp_updates`) should be copied to their leads: not
   done (no backfill).
