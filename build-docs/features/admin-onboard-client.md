# Feature: Onboard a client from the superadmin console (paid or free custom plan)

Status: **PLAN — awaiting owner approval (2026-12-03).** Builds on admin-custom-plan.md (LIVE 7c889c2).

## Purpose
- DifAi's team sets a client up completely from /admin: login, plan (paid or free), seats, AI credits and limits. The client signs in with the credentials we give and gets the full app at once.
- Today's gaps (review 2026-12-03, main 33588e6):
    - A firm created in the console has an owner who is not onboarded. On first sign-in the client sees the self-serve plan cards and a "Continue to payment · ₹…" button.
    - The invoice buyer query matches only `Solo Advocate` / `Managing Partner`. A console-created owner is `Firm Admin`, so the invoice says "Bill to: Customer", with no GSTIN or address and the place of supply defaulting to TN.
    - Creating the firm and recording the plan are two separate screens, and nothing stops you applying them in the wrong order.
    - Nothing warns us before a free or custom plan ends. When one does, the client is locked out.

## Owner rules (2026-12-03)
- Two kinds of custom plan: **Paid** (offline payment, GST invoice) and **Free**. Both are set up and credentialed by us.
- Any size: solo advocate, chambers, firm or enterprise. Not only 9+ advocates.
- Free accounts get **every service**; we never charge them for the plan. When their credits run out they recharge themselves with Brief Packs (owner 2026-12-03). Paid custom accounts are the same, apart from their invoice.
    - All console clients go on the **Firm** level, whatever their size, because the Solo / Practice levels switch some features and AI limits off (plan_features, plan_ai_caps, 0013).
    - Owner = `Managing Partner` with Firm Admin rights for every size, so Team and Munshi management work. A one-person client sees the Team page, capped by seats.
    - "Coming soon" features (eFiling, Clause Bank, Matter Intel, Title Reports, Mock Arguments) stay parked for everyone. Land Records follows its TN switch and the per-firm override, as today.
- AI credits and limits come only from us:
    - credits a month;
    - optional per-person monthly limit;
    - extra credits through the existing grant form (free or paid).

## Scope
- In:
    - "Onboard client" wizard on /admin → Firms.
    - Paid / Free switch on the existing Custom plan card.
    - First-sign-in welcome for console-made accounts.
    - "Plans ending soon" list.
- Out:
    - Online (Razorpay) payment for these clients.
    - Creating team members from the console (the owner invites them in-app; seats are enforced).
    - Email delivery (prod has no SMTP).

## Architecture
### 1. Onboard client wizard (/admin → Firms → "Onboard client")
- **Client:**
    - firm name, owner name, owner email, owner WhatsApp number (required);
    - password: generated (default) or typed (strong rule).
- **Plan:**
    - type **Paid** or **Free**;
    - plan name;
    - advocate seats and Munshi seats;
    - AI credits a month;
    - optional AI limit per person a month (`users.credit_cap_month`, existing);
    - period: month, year or custom end date (≤ 3 years);
    - start date.
- **Paid only:**
    - billing details: legal name on invoice, GSTIN (checked with the existing checksum), address, pincode, state;
    - price ex-GST, with GST and total shown live;
    - payment mode, reference and date received.
- **Done screen:** login URL, email and password, shown once, with Copy and "Send on WhatsApp" (a wa.me link that opens our own WhatsApp; the password never goes through Wasi or our server logs). For paid clients it also offers "Download invoice".
- **Server `POST /admin/clients`, one transaction, idempotent on a form key:**
    - firm + branding + flags;
    - owner `role='Managing Partner'` with the Firm Admin role_id (same as self-serve);
    - `onboarded_at=now()`;
    - `must_change_password=true`;
    - phone stored, unverified;
    - billing details on the owner (`gstin`, `address_line`, `pincode`, `state`);
    - then the same plan code as `customPlanService.apply` (refactored to take a transaction).
- **After the commit:** the invoice is issued (paid only) and the action goes to the audit log.

### 2. Custom plan card (existing firms)
- Adds:
    - a Paid / Free switch (Free hides price and payment);
    - billing details for Paid, saved to the owner before the invoice.
- Applying a plan sets `onboarded_at` for the firm's not-yet-onboarded users, like a Razorpay payment does (billing.service.ts).
- Invoice buyer query also matches the Firm Admin `role_id`, so older console-made firms invoice correctly.

### 3. First sign-in welcome (console-made accounts only)
- Shown while `must_change_password` is true, or the phone is unverified for an account flagged `created_by_admin`. Three short steps:
    1. Agree to the Terms (the existing consent gate; we can't accept on the client's behalf).
    2. Set your own password (the old one stops working).
    3. Confirm WhatsApp with a 6-digit code (existing Wasi OTP), which turns on forgot-password, reminders and the daily brief.
- **Skip WhatsApp:** "Later" is allowed and asked again after 7 days. Password + Terms can't be skipped.
- **New authenticated routes:** `POST /me/password/first` and `POST /me/phone/otp/send|verify`, rate-limited like the sign-up OTP.

### 4. Plan managed by us, credits recharged by the client
- **Owner 2026-12-03:** after the credits we give run out, the client recharges credits themselves. Brief Packs via Razorpay stay ON for custom and free accounts.
    - This works today: `/billing/packs/checkout` checks only owner role + payments on; any plan type qualifies.
    - Credits are spent earliest-expiry first: the monthly allowance, then packs (365 days).
    - Packs are hidden in the Android app (`!native`), so the client buys on the website.
- Only the **plan** is managed by us. For a firm on a custom plan (`selected_plan='enterprise'`):
    - **Plan & Billing:** shows the plan name, seats, credits and end date, with "Plan managed by DifAi — contact us to change". No plan cards, Pay or Upgrade buttons for the plan. **Brief Packs stay.**
    - **Low-credit banner, bell and WhatsApp:** keep "Buy credits" (unchanged).
    - **7-day renewal reminder:** "Your plan ends on <date>; DifAi will renew it" (no pay link).
    - **Plan ended:** sign-in shows "Your DifAi plan has ended. Contact DifAi" instead of the plan cards and renew checkout.
    - **Feature-upgrade prompts** (`upgrade: planTier !== 'Firm'`): never shown, since these firms are on the Firm level.

### 5. Plans ending soon
- Admin Overview tile + Firms filter: custom and free plans ending within 14 days, with Extend / Renew buttons.
- An admin bell notice 7 days before.

### Data (next free migration number, additive only)
- `users.must_change_password boolean not null default false`
- `users.created_by_admin boolean not null default false`
- `firms.complimentary boolean not null default false`: so Free plans show as "Free" in the console, separate from a ₹0 mistake. MRR stays 0 and the firm doesn't count as paying (existing `PAID_NOW`).

## Impact map
- `admin.service.createFirm`: the old "New firm" stays for internal or demo firms. The wizard is the client path.
- `custom-plan.service`: refactored to run inside the caller's transaction; existing tests must still pass.
- `subscription-invoice.service`: buyer query widened. Risk: a firm with several Firm Admins picks the earliest-created; acceptable (same rule as today).
- `auth.service` / sign-in response: adds the `mustChangePassword` / `phoneUnverified` flags. Web router: welcome screen before /app.
- `requireActivePlan`: the Terms gate is unchanged. The new password route must be allowed before the Terms gate (welcome order: Terms first, so no change needed).
- `onboarding.service`: untouched. Console clients never reach /onboarding.
- `plan-status` / `permissions` caches: invalidated after save (existing calls).
- Reminders, daily brief and invoice WhatsApp: need `phone_verified_at`, so they start after step 3.
- Admin BillingView / Business: complimentary firms are labelled Free; MRR is unchanged.
- Web BillingView (plan section only), renewal banner, sign-in 402 renew screen: managed-plan branch (section 4). Pack checkout and low-credit prompts unchanged. Risk: a self-serve firm is wrongly treated as managed. The test asserts self-serve firms still see checkout.
- `custom-plan.service` today always sets the Firm level + `enterprise`, which already gives every feature; for a 1-seat client the seat-floor trigger must keep seats=1 (it does: separate update, 0113). Test it.

## Edge cases and failure modes
- Email already exists → 409 before anything is written; the wizard says "attach the existing user instead".
- Double submit → one firm, one plan, one invoice (form key).
- Invoice seller env missing → the client is created and the plan is active; "invoice NOT issued" is shown, with retry.
- Invalid GSTIN → blocked in the form (paid clients need a correct one or none).
- Wrong WhatsApp number typed by us → the OTP never arrives; the client can change the number on the welcome step. Nothing is sent before verification.
- Client loses the password before first sign-in → existing admin "Reset password" (sets `must_change_password` again).
- Period already ended / end before start → 400 (existing).
- Plan ends → existing 402 lock; the ending-soon list prevents surprises.
- Security:
    - the temporary password is shown once and stored only as a bcrypt hash;
    - superadmin only;
    - every step is audited;
    - the "Send on WhatsApp" link keeps the password out of our server.

## Acceptance criteria
1. Wizard (Free) → the client signs in → Terms → new password → WhatsApp code → dashboard. No plan cards, no payment button, and the seats and credits match.
2. Wizard (Paid) → the invoice shows our legal name, GSTIN, address and state, with IGST for an out-of-state GSTIN and CGST+SGST inside TN; MRR = price ÷ months.
3. The old password fails after the client sets their own.
4. Per-person AI limit set in the wizard is enforced on the owner.
5. Custom plan card on an existing unonboarded firm → the client skips /onboarding.
6. A plan ending within 14 days appears in "Ending soon"; Extend moves it out.
6a. A 1-seat Free client: seats stay 1; drafting, research, diary assistant, eCourts, documents, team docs and reminders all open with no upgrade prompt; no plan Pay or Upgrade button; Brief Packs can be bought on the website and the credits arrive; pack invoice shows the client's GSTIN.
6b. A self-serve (Razorpay) firm still sees its plan cards, packs and renew checkout (regression).
7. Double submit creates one of everything; every action is in the audit log.
8. The existing custom-plan, onboarding and sign-up tests still pass.

## Build order
1. Migration 0128 + server wizard route (with the custom-plan refactor and buyer-query fix) + tests.
2. Custom plan card Paid / Free + billing details + `onboarded_at`.
3. First sign-in welcome (password, Terms, WhatsApp OTP).
4. Plan managed by us, packs self-serve (section 4).
5. Ending-soon list.
6. One deploy at the end (asks before the live migration).
