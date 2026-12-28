# Feature: WhatsApp nurture for new sign-ups (1 week)

Status: **REPLACED 2026-12-28 by sales-pipeline.md** (migration 0135 drops its tables; it never sent a message). Was: built 2026-12-16 on branch feat/whatsapp-nurture. Migration 0132 (0131 is taken by deploy/came-from-20261216).

## Purpose
- Owner 2026-12-16: "to follow up the organic leads, we need to do the WhatsApp nurturing ... set that flow in my super admin dashboard ... nurture them for 1 week for each client."
- Owner choices (same day): auto + manual both work, any time; auto through Wasi once a template is approved, manual until then; **all new sign-ups** (unpaid → "finish your plan", paid → first-draft onboarding); students get their own messages.

## How it works
- **Who joins:** the firm's first user (account owner) with an OTP-verified WhatsApp number; never a superadmin firm, demo firm or billing test account. Automatic for sign-ups of the last 24 h (setting "Add new sign-ups on their own"); anyone from the last 60 days can be started by hand from Leads → "Sign-ups not in the flow".
- **Profile** (from onboarding): advocate → Solo, firm + chambers plan → Chambers, firm + law_firm → Law firm, student → Student, nothing picked yet → "Not set up yet".
- **Track** (worked out at send time, so it changes the moment they pay): Student → `student`; paid (`firms.plan_status = 'active'`) → `paid`; else `unpaid`.
- **Messages:** `nurture_messages` (track, segment, day 0-7). Segment `all` is the default; a `solo` / `chambers` / `firm` row replaces it for that day. Placeholders `{name}` (first name), `{firm}`, `{link}` (`/onboarding` if unpaid, `/app` if paid). Default copy in the migration: unpaid days 0/1/3/5/7 (+ Chambers and Firm day 0), paid 0/1/3/5/7 (+ Chambers and Firm day 1), student 0/2/5/7.
- **Due step:** the latest day that has come and is after the last day sent or skipped, so a late start or missed run gives one message, never a burst. The round closes after its last step, or 10 days after it started.
- **Sending a step:**
  - *Auto* (job `nurture.run`, every 15 min, sends only 10:00-19:00 IST): when auto-send is on, the step has a Wasi template name, and (setting on by default) the lead opted in. Wasi params: `name`, `firm`, `link`. A failure is kept and the step moves to the by-hand list (no auto retry).
  - *By hand*: "Open WhatsApp" records the step, then opens `wa.me/<number>?text=...` from the admin's own WhatsApp. Works for any lead, any day, any time; a step already sent opens again without a second record.
  - A step is claimed (`nurture_sends`, unique per enrolment + round + day) before it goes out, so it is sent once whichever way.
- **Opt-in:** new optional, unticked box at sign-up (all three sign-up paths): "Send me setup tips on WhatsApp during my first week". A tick is saved in `consent_log` as `whatsapp_updates` v1. Admin can record a yes ("They said yes") or a STOP ("They said STOP": consent `granted=false`, flow stops). No inbound webhook from Wasi yet, so a STOP reply is marked by hand.
- **Conversion:** first time the run sees a lead paid who was unpaid at the start → `converted_at` ("Paid while in flow" tile).

## Owner gate: test first, then approve (2026-12-17)
- Nothing goes to clients until the owner has sent a test to their own number and switched on **Approved for clients**. Until then the job does nothing (no joins, no sends), and Start, Start again from day 0, Open WhatsApp and Send via Wasi for a lead are refused (409 "Not live for clients yet...").
- **Test:** Messages → "Test on your own number": type the number once (kept in settings as `testPhone`), then "Send test" on any message opens WhatsApp to that number with the text filled in, using the name "Test" and firm "Your Chambers"; "Test via Wasi" sends the real template (only when a template name is set). Each test sets `lastTestAt` and is audited `nurture.test`. Tests work before and after approval.
- **Approve:** Settings → "Approved for clients" can only be switched on after a test (400 otherwise); saves `approvedAt` / `approvedBy`, audited `nurture.approve`. Switching it off stops everything again at once.
- The banner at the top of the page shows the two steps until approval.

## Screen `/admin/nurture` (Clients & users → WhatsApp nurture)
- **Send today:** tiles (in flow, waiting for you, sent today/7 days, paid while in flow/opted out); "Send today" list with message, reason it is not automatic, Open WhatsApp, Skip; "Going out on their own" list.
- **Leads:** filter (in flow / paused / ended / all), day chips (D0 D1 …: filled = sent or skipped, bold = due); "Sign-ups not in the flow" with Start / Start again.
- **Lead window:** details, Pause / Resume / Stop / Start again from day 0 / They said yes / They said STOP, every step with Open WhatsApp or Send via Wasi, note, history.
- **Messages:** "Test on your own number" (Send test / Test via Wasi on each message); edit text and Wasi template name, turn on/off, delete, add (stage, who, day), "Copy for Meta" ({name} → {{name}}).
- **Settings:** approved for clients (LIVE / NOT LIVE, needs a test first); add new sign-ups on their own; send steps with a template on their own; only send on their own to people who opted in (turning it off asks first: Meta can block the number, and sign-up OTPs share it).

## API (superadmin, audited)
`/admin/nurture`: `GET overview`, `GET|PATCH settings`, `POST test {messageId, phone, channel}`, `GET leads?status=`, `GET candidates`, `POST leads {userId}`, `GET leads/:id`, `PATCH leads/:id {action?, note?}`, `POST leads/:id/send {day, channel, resend?}`, `POST leads/:id/skip {day}`, `GET|POST messages`, `PATCH|DELETE messages/:id`. Audit actions `nurture.*`.

## Privacy policy
- The live policy said WhatsApp is only for one-time codes and "We do not send marketing messages". Changed (LegalView): first-week WhatsApp messages about set-up, automatic tips only with the opt-in or a yes, STOP any time; "no other marketing messages". The WhatsApp provider line now covers service messages and setup tips.
- LEGAL_VERSION not bumped (that would make every user agree again). **Owner decides** whether this change needs a new version.

## Templates for automatic sending (owner, in Wasi → Meta)
- One template per step, language English, named variables `{{name}}`, `{{firm}}`, `{{link}}` only. Use "Copy for Meta" on the Messages tab for the body. Meta will likely class these as **MARKETING** (higher price than utility, needs opt-in).
- Suggested names: `difai_nurture_unpaid_d0`, `..._d1`, `..._d3`, `..._d5`, `..._d7`, `difai_nurture_paid_d0` …, `difai_nurture_student_d0` … After approval, type the name into the step on the Messages tab. Until then every step is sent by hand.

## Impact map
- New: migration 0132, lib/nurture.ts, services/nurture.service.ts, routes/admin-nurture.routes.ts, job `nurture.run`, web admin/nurture-queries.ts + views/NurtureView.tsx, nav + route.
- Changed: auth sign-up routes + `recordTermsAcceptance` (optional `whatsappUpdates`), AuthView + SignupView (new box), TermsConsent (WhatsAppUpdatesOptIn), LegalView (privacy text), types.
- Unchanged: OTP, invoice, renewal WhatsApp; sales leads board plan (admin-v3-sales-leads.md, not built).

## Edge cases
- Old Android builds don't send `whatsappUpdates` → treated as not ticked.
- Invited team members, demo firms, superadmin firms never join. A deleted user cascades.
- Restart keeps old sends (round number). Message deleted → its sends keep the text.
- Paused leads get nothing and are not in the list; resumed, they get the latest due step only.

## Acceptance criteria
- Before approval nobody joins and nothing is sent to a client; after a test to the owner's number and approval, the flow runs as below.
- A new owner with a verified number appears in "In the flow" within 15 minutes of signing up; day 0 is in "Send today" (no template) or sent by Wasi (template + opt-in, 10:00-19:00 IST).
- Open WhatsApp opens the chat with the text filled in and the step shows as sent; it is never sent twice by the job.
- Paying moves the lead to the paid messages and counts in "Paid while in flow".
- They said STOP saves a consent record and stops the flow.
- No colour beyond black and white on the screen.
