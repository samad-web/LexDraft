# Feature: Sales pipeline, automations and WhatsApp flows

Status: built 2026-12-28 on branch feat/pipeline-automations. Migration 0135. Replaces the 7-day WhatsApp nurture (whatsapp-nurture.md, migration 0132), which was live but never approved: 0 enrolments, 0 sends.
Source: the owner's PIPELINE-AUTOMATION-BUILD-GUIDE.md (sections 1–9), adapted to DifAi. Section 10 (delivery pipeline) is skipped because DifAi has no delivery stage. The guide's orgId scoping is dropped because DifAi sells as one company.

## Purpose
- One board for every person who might pay: sign-ups, demo bookings, WhatsApp enquiries and leads added by hand, each moved through stages up to Paid.
- Rules (WHEN, IF, THEN) do routine work: confirm and remind demos, alert the team, create call tasks, send WhatsApp messages.
- WhatsApp flows (a visual builder) run multi-day conversations with waits, buttons and branches. The owner-approved 7-day copy from the 12-20 wireflow (not paid / paid / student) is now four flows.

## Rules the code keeps (the guide's "Must" list)
1. `moveStage` (services/sales/pipeline.service.ts) is the only code that writes `crm_leads.stage`. Each move takes an optimistic `where stage = old`, so two movers can't both win (409). It writes the activity in the same transaction, then stops flows that end at that stage and fires STAGE_CHANGED.
2. Every rule run claims a unique `(rule_id, ref_key)` row in `automation_runs` before it does anything. Every flow run claims `(flow_id, ref_key)` in `wa_flow_runs`. A lead can have only one live run per flow (partial unique index). Repeated webhooks, job retries and double clicks therefore do nothing.
3. An automation failure never fails the user's action. Sign-up, payment, demo booking and the webhook call `salesHooks` without waiting for them, and errors are only logged. `fireTrigger` never throws, and a failed action is recorded on the run as ERROR.
4. Messages respect opt-out (STOP / START from WhatsApp, or the switch on the lead). `renderTemplate` refuses to send when any `{{variable}}` has no value. The run fails and the assignee is told.
5. Automations can trigger other automations to a depth of 3 at most. A flow loop must contain a wait, or the flow can't be switched on.

## Data (migration 0135)
- Drops nurture_sends, nurture_enrollments and nurture_messages, and the `nurture` platform setting.
- `crm_leads`: code LD-00001…, E.164 phone (unique), source SIGNUP/DEMO/WHATSAPP/WEBSITE/REFERRAL/MANUAL/OTHER, account_type advocate/chambers/firm/student, stage, temperature, value / deal_value, lost_reason, won_at, message_opt_in, assigned_to_id, user_id (unique), firm_id, demo_request_id, next_follow_up_at, last_contact_at, last_inbound_at, note.
- `crm_activities`, `crm_tasks`, `crm_notifications`, `crm_message_templates` (key `^[a-z0-9_]{1,60}$`, body ≤ 1024, optional Wasi template name), `automation_rules`, `automation_runs`, `wa_flows` (graph and settings as jsonb, off by default), `wa_flow_runs` (status, current node, next_run_at, locked_until), `wa_flow_steps`, `crm_messages` (IN/OUT, status QUEUED → SENT → DELIVERED → READ, FAILED, SIMULATED, RECEIVED; wamid unique).
- Backfill without firing anything: account owners with a valid phone (not superadmin, not the demo firm) become leads. Paying ones go to Paid, those with a chosen plan to Plan chosen, the rest to New. Demo requests become leads too, at Demo booked, Demo done, Lost or Paid as their status says, and are linked when the phone matches an owner.

## Stages
New → Contacted → Qualified → Demo booked → Demo done → Plan chosen → Paid (won) | Lost (needs a reason). Disqualified is hidden from the board. The board shows every open lead and closed leads from the last 30 days, top 50 per column, with counts and value totals.

## Where leads come from (salesHooks)
- Sign-up (`auth.service` insertUserWithNewFirm, `billing.recordSignup`): the owner becomes a SIGNUP lead (LEAD_CREATED, once). If the number was already a lead (for example a demo booking), that lead is linked to the account and gets an activity.
- Plan chosen → PLAN_CHOSEN. Real payment or subscription activation (`billing.service`) → Paid. These moves only go forward.
- Demo booked (`demo-booking.service`) → DEMO lead at Demo booked, APPOINTMENT_BOOKED with date and time. Admin marks a demo done or contacted (`demo-requests.service`) → Demo done / Contacted.
- WhatsApp message from an unknown number (Wasi webhook) → WHATSAPP lead.
- Added by hand on the board.
- Backstop: the `sales.run` job re-syncs accounts from the last 2 days in case a hook was lost.

## Automations (rules)
- Triggers: LEAD_CREATED, STAGE_CHANGED, TEMPERATURE_CHANGED, MESSAGE_RECEIVED, APPOINTMENT_BOOKED (events); APPOINTMENT_REMINDER (N minutes before a booked demo) and NO_RESPONSE (no contact for N minutes, at least 5) (scheduled).
- Conditions on stage, previousStage, temperature, source, accountType and value (eq, neq, in, gte, lte), all of which must pass.
- Actions: SEND_MESSAGE (template), CREATE_TASK, NOTIFY (assignee or managers: in-app bell and email), ASSIGN, SET_TEMPERATURE, MOVE_STAGE (forward only), ADD_NOTE.
- When a flow starts on the same event, the rule's SEND_MESSAGE yields so the person doesn't get two messages.
- Eight default rules are seeded switched off: confirm demo, 24 h and 2 h reminders, call a new sign-up, hot lead alert, re-engage after 3 silent days, new paying customer, customer wrote. NO_RESPONSE shows how many leads it would reach before you switch it on.

## WhatsApp flows
- Steps: start (trigger, or keyword for MESSAGE_RECEIVED, plus conditions), message (template or text, up to 3 buttons of ≤ 20 characters), wait (minutes, hours or days), wait for reply (options, any reply, timeout), condition (yes / no), action (task, notify, temperature, stage, note), end.
- Settings: the stages that stop a run (default Paid, Lost, Disqualified).
- Switching a flow on runs `flowProblems`: one start, no dangling or duplicate exits, missing templates, unreachable steps, a loop without a wait, a wait for reply with no exits. Problems come back as a list and the flow stays off.
- Engine (services/sales/flows.engine.ts): each run is locked for 2 minutes while it advances, at most 25 steps per pass. Messages hold for quiet hours (21:00–09:00 IST) unless the person just wrote to us. A failed send marks the run FAILED and notifies. Any other error retries in 10 minutes. Replies are matched by button title, number, or the longest option contained in the text. An unexpected reply stops the run and notifies the team.
- Four default flows, seeded off: "Sign-up: first week (not paid yet)" (chambers and firm branches; day 5 asks what is holding them back and each answer creates a task), "Paid: first week", "Law student: first week", "WhatsApp enquiry: menu" (Book a demo / See plans / Talk to us).

## Sending (Wasi)
- Settings: Simulated (default; messages are stored as SIMULATED and nothing leaves) or Live. Going live needs a test message sent to a saved test number first.
- Live: inside the 24-hour window, text or buttons. Outside it, only a template with a Meta-approved Wasi template name, with parameters mapped from our variables (approved templates are cached for 10 minutes). Without one, the send fails with a clear reason.
- Inbound: `POST /api/webhooks/wasi`, signed with `x-wasi-signature-256` (HMAC-SHA256 of the raw body using `WASI_WEBHOOK_SECRET`). It answers 503 when no secret is set and 401 on a bad signature. It answers 200 first, then processes. message.received is deduplicated on wamid; message.status never moves a status backwards.

## API (superadmin, audited as sales.*) — /api/admin/sales
meta (now also `channels` and `callOutcomes`), settings, board (?mine=1), lead-list, leads CRUD, leads/:id/stage|contact|notes|messages|preview|sent-by-hand|flows, tasks, notifications (+ read), runs (+ steps, stop), automations CRUD (+ reach), templates CRUD (+ test, wasi-templates), flows CRUD (+ problems, start for selected leads, up to 500).

## Jobs
`sales.run` every 5 minutes: seed defaults once, re-sync recent accounts, scheduled rules (reminders always; NO_RESPONSE not in quiet hours), due flow runs and timeouts, clean-up of runs older than 365 days. `nurture.run` is retired.

## Web
/admin/sales (board with a lead drawer, ?lead=<id>), /admin/sales/leads (list), automations, flows list and the Wireflow node editor (/admin/sales/wireflow, loaded lazily), templates and settings, tasks and notifications. The Nurture screen is removed.

## Wireflow (/admin/sales/wireflow): the node editor
2026-12-29 v1 was one read-only map of the whole system; the owner's team found it unreadable ("build it like nodes ... so next time we can add new nodes for WhatsApp nurturing without Claude"). v2 (same day) is an n8n-style editor, one flow or rule at a time:
- Left: every WhatsApp flow and automation rule (trigger in words, ON/OFF), with New flow / New rule. `?flow=<id>`, `?rule=<id>` or `?rule=new` says which is open. /admin/sales/flows/:id now redirects here; the Automations and Flows lists still work.
- Nodes (`admin/sales/wf-nodes.tsx`): a square tile with a big icon, its name and summary under it, a dot on the left to connect into and one per output on the right (Yes / No, each reply answer, Any other reply, No reply). Triggers have a rounded left side and a bolt; a red ! marks a node that must be fixed (no template, missing keyword). Tiles grow taller with many outputs. Black and white like the rest of the admin.
- Flows (`FlowCanvas.tsx`): + on a free output opens "What happens next?" (Send WhatsApp, Wait, Wait for reply, Check, Do something, End) and adds the node one column right, already connected. Add node adds one on its own; drag dot to dot to connect (one line per output); click a node to edit it in the side drawer (same fields as the old editor); bin or Delete removes. Tidy up lays it out left to right (longest path from Start, `workflow-layout.ts`, unit-tested); flows drawn top to bottom by the old editor are tidied on open. Opens at a readable zoom (start node) when the whole flow would be too small. Save, Check, on/off and "When it stops" as before; the server's flowProblems still decides whether it can go on.
- Rules (`RuleCanvas.tsx`): a straight line, Trigger → Only if → each action in order (that is how the engine runs them), + after the last action, Move earlier/later, delete. New rules are saved switched off. The no-contact rule still shows its reach before switching on.
- Unsaved changes: asked before opening another flow/rule, and the browser warns on closing the tab.

## Leads list (/admin/sales/leads), added 2026-12-29
The owner found the board alone hard to work from, so the leads also show as a list. Board and List are two buttons at the top of both pages.
- Default order is "what to do next": follow-ups that are overdue (oldest first), then due today, then hot leads, then new leads nobody has contacted, then everyone else, newest first. Lost and disqualified leads go to the end. Other sorts: newest, oldest, name, value, follow-up date.
- Quick buttons: All open, Overdue (count), Due today (count), Hot, New, Mine. Search looks at name, phone, email, city and code.
- Filters: stage (open, all, or one stage), source, came from (the channel from the person's first visit: Instagram ads, organic search, WhatsApp, referral and so on, or "not recorded"), temperature, assigned (me, nobody, a person), follow-up (overdue, today, any due, none), WhatsApp (opted in or said STOP). Filters live in the address, so a filtered list can be bookmarked or shared.
- On phones each row is a card. Clicking a lead opens the lead page on top (`?lead=<id>`).
- API: `GET /lead-list?q&stage&source&channel&temperature&assigned&followUp&optIn&sort&page&pageSize`. The order is worked out in one function (`lib/sales/follow-up.ts`, `compareLeads`) so the list and the tests agree. It reads up to 5000 leads, then pages them (up to 200 a page). The answer also carries the Overdue / Today / Hot / New counts.

Stages always show in pipeline order: New, Contacted, Qualified, Demo booked, Demo done, Plan chosen, Paid, then Lost. Board columns show how many leads and their total value, and say "No leads here" when empty.

## Lead page and manual follow-up
The lead page (the panel that opens from the board or the list) was rebuilt so a person can follow up by hand, not only through automations.
- Top: name, phone (tap to call), email, account link, temperature, where they came from and a STOP mark if they opted out. Under it a stage stepper (tap a stage to move there) and Mark lost.
- Facts: came from, campaign and first page (from the account's first visit), source, next follow-up, last contact, last message from them, assigned, value.
- Next step: one line saying what to do now (send the flow's WhatsApp message, follow up now, make the first contact, and so on).
- Actions, each written to the lead's history:
  - Send WhatsApp: pick a template or write your own words, see the message filled in first. If it can't be sent the button stays off and says why in words: they said STOP, a detail is missing, own words only work within 24 hours of their last message, or the template is not approved by Meta yet. Sends through the normal Wasi service.
  - Open in WhatsApp: opens WhatsApp on the phone or computer with the message typed in. After sending, tap "Mark as sent" so it is recorded (counts as contact).
  - Log a call: pick what happened (spoke, call back later, not interested, no answer, busy, wrong number) plus a note and, if you like, the next follow-up. Only spoke, call back and not interested count as contact and move a New lead to Contacted.
  - Next follow-up: quick choices (later today, tomorrow morning, in 2 days, next week) or a date and time. Changing it is written to the history.
  - Add a note.
- History (timeline): messages, calls, notes, stage moves and flow runs together, newest first. 15 shown, "Show all" for the rest.
- API: `POST /leads/:id/preview` (fills the message and says whether it can be sent), `POST /leads/:id/sent-by-hand` (records a message sent from a phone), `POST /leads/:id/contact` now takes `outcome` and `nextFollowUpAt`.

## Manual step in WhatsApp flows (migration 0148)
A flow can now hand a message to a person instead of sending it itself, for example when the number is shared, a template is not approved yet, or the message needs a personal touch.
- In the Wireflow editor: "Manual step" in What happens next. Fields: task title, the message (a template or own words) and "If not done, carry on after" (1 hour to 30 days, default 1 day). It has two outputs: Done and Not done in time. If Not done in time is not connected, the flow carries on through Done.
- When a lead reaches it, a high-priority task is made for the lead's owner with the message already filled in, and they get a notification. The Tasks page lists these first under "Send by hand", with Open in WhatsApp and Mark as sent. The lead page shows the same task.
- Marking it done records the message in the lead's history, counts as contact and moves the flow on straight away. If nobody marks it done in time, the flow goes down Not done in time.
- A loop counts a Manual step as a wait, like Wait and Wait for reply.
- Migration 0148 adds to `crm_tasks`: `kind` (TASK or MANUAL_MESSAGE), `message`, `flow_run_id`, `flow_node_id`, `flow_resumed_at` (so a loop never reuses an old done task). Code: `services/sales/manual-step.ts`, one added case in `flows.engine.ts`.

## Templates: Meta approval
The Message templates page shows each template's Meta approval: approved, waiting, rejected, not submitted, or unknown (when Wasi can't be reached). It is read from the Wasi template list. "Submit for approval" and "Refresh status" call `POST /templates/:id/submit-approval` and `GET /templates/:id/approval-status`, which come with the nurture v2 work; until that is live the page says approval from here is not switched on yet.

## Turning it on (owner, after deploy)
1. Set `WASI_WEBHOOK_SECRET` in the server env and register `https://difai.in/api/webhooks/wasi` in Wasi (message.received and message.status).
2. Get the Wasi templates approved by Meta for messages outside the 24-hour window, and put each name on its DifAi template.
3. Send a test message, then switch Simulated → Live.
4. Switch on rules and flows one at a time. Check the reach count before switching on the no-contact rule.

## Edge cases
- Same number from a demo and a sign-up → one lead, linked to the account.
- Invited team members never become leads (owners only).
- STOP from WhatsApp → opted out, all runs stop, nothing is sent until START.
- A step that live runs are on can't be deleted. A template used by a rule or flow can't be deleted, or switched off while an active rule uses it.
- Two simultaneous moves of the same lead → one wins, the other gets 409.
