# Feature: Forgot password by email link (replaces the WhatsApp code)

Status: **BUILT 2026-12-03 (branch feat/forgot-password-email), not deployed.** Owner go-ahead 2026-12-03 ("my go is for google account only"). Prod needs the Gmail app password before deploy.

## Owner decisions (2026-12-03)
- Reset = a one-time **link to the account's email**. **No WhatsApp code** for password reset (reverses forgot-password-whatsapp.md, 2026-11-18).
- Sender = a **Gmail / Google account** over SMTP with an app password (the owner chose this over a transactional service or Microsoft 365).

## Purpose
- Console-created clients have no verified WhatsApp, so the WhatsApp code can't reach them. Everyone has an email.

## Architecture
- **`POST /auth/password/forgot {email}`:**
    - Always answers the same "If <email> has a DifAi account, we sent a link" (no account probing).
    - For an active user with that email: create a token (32 random bytes, stored as sha256, valid **30 min**, single use; older unused tokens for the user are voided).
    - Email the link `https://difai.sirahdigital.in/auth/reset?token=…`.
- **`POST /auth/password/reset {token, password}`:**
    - Token valid, unused and unexpired → set the bcrypt hash (strong-password rule), mark the token used, clear `must_change_password`.
    - Every other open link for the account is voided too.
    - **Not in this feature:** signing out other devices. Sign-ins are 7-day tokens the server doesn't track, so it needs a per-request check app-wide; that's a separate decision (same known limit as 2026-11-18).
    - Audit `auth.password.reset`.
- **Web:**
    - The reset card shows email only: "We sent a link to <email>", plus Resend after 60 s.
    - `/auth/reset?token=` (AuthView): one new-password field with show/hide + the rule → "Password changed, sign in" → sign-in card.
    - Expired or used link → "This link has expired. Send a new one."
- **Email:** plain text + simple HTML in black and white: DifAi name, button, "valid 30 minutes", and "Didn't ask? Ignore this email."
- **Migration 0128_password_reset_tokens (additive):** `password_reset_tokens (id, user_id fk cascade, token_hash unique, expires_at, used_at, created_at, ip)`.
- **WhatsApp code path removed** from the UI and routes. `phone_otp_challenges` rows are kept (no data loss); the 'password_reset' purpose is simply no longer used.

## Email switch (important side effect)
- Today prod has no SMTP, so every email in the code is only logged.
- Setting Gmail SMTP would suddenly start emails from dormant paths:
    - deadline alerts (`deadline-alerts.service`);
    - invitations;
    - notifications;
    - team chat;
    - eSign;
    - AI-spend alerts.
- That conflicts with the owner's "no email reminders" rule, and Gmail's daily send limit (~500 for a personal account, ~2,000 for Workspace) could starve the reset emails.
- **Rule:** `emailService.send` gets `purpose`. Only purposes listed in `EMAIL_PURPOSES` (default `password_reset`) are sent; the rest keep today's log-only behaviour. Turning more on later is an env change, with no code.

## Impact map
- `phone-otp.service.ts`: password-reset code path removed (`start` is sign-up only; `verifyReset` gone).
- `auth.routes.ts` / `auth.service.ts` (`startPasswordReset`, `completePasswordReset`): replaced; token = 32 random bytes base64url, body schema accepts any string ≤200 so a cut-off link gets the clear message. Risk: the old web client calls the old body shape → 400 with a clear message; web and API ship together.
- `email.service.ts`: purpose allow-list. Risk: a caller is wrongly blocked; tests cover allowed and blocked.
- `admin` "Reset password": unchanged (temporary password shown to us), still the fallback when the email is wrong.
- `/admin` superadmin login (`Advocate@sirah123` is not an email): can't use email reset; unchanged (reset by DB/admin).
- Env on prod: `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_SECURE=true`, `SMTP_USER`, `SMTP_PASSWORD` (app password), `EMAIL_FROM` (= that Google account's address), `EMAIL_PURPOSES=password_reset`. Secrets only in the server env, never in git.

## Edge cases and failure modes
- Unknown, suspended or deactivated email → same generic answer, nothing sent.
- Many requests → existing `otpSendLimiter` (10 per IP per hour) + max 3 links per account per hour (4th answers the same and sends nothing).
- Gmail rejects or limit reached → logged; user sees the generic answer; the "No email? Write to support@" line stays.
- Link opened twice / after reset / after 30 min → refused.
- Mail client prefetches the link (Outlook safe-links) → the GET page only shows the form; the token is used only on POST.
- Typo in a console-made client's email → the link goes nowhere useful; use admin Reset password.
- Security:
    - the token is never stored in plain form and never logged (the URL is redacted in the logger);
    - HTTPS only;
    - the email doesn't reveal whether the account has a password or Google sign-in.

## Acceptance criteria
1. Forgot password → email arrives with a link → new password → sign in with it; the old password fails.
2. Unknown email gives the same message and sends nothing.
3. Link reuse, expired link and a tampered token are each refused with a clear message.
4. With SMTP set, a deadline alert, invitation or notification is NOT emailed unless its purpose is in `EMAIL_PURPOSES`.
5. Reset page works on phone and desktop; keyboard and screen-reader labels present.
6. Existing auth / sign-in / sign-up tests still pass.

## Needs from the owner before deploy
- The Google account to send from, with 2-Step Verification on and an **app password** created (Google Account → Security → App passwords). The owner pastes it into root LexDraft/.env as `GMAIL_APP_PASSWORD`; I move it to the server env.
- If it's a plain @gmail.com account, emails come from that Gmail address (they can't say sirahdigital.in). A Google Workspace account on sirahdigital.in can send as no-reply@sirahdigital.in (SPF already includes Google).
