# Feature: Admin v3 — shell, colours, audit hardening (A1)

Status: **BUILT 2026-12-04 (branch feat/admin-v3), not deployed.** Built scope vs plan: menu groups hold only screens that exist (each later feature adds its item to `admin/nav.ts`); the shared AdminState/stat-dialog pieces and the superadmin alerts are built with the first feature that needs them (B1 / C1), not ahead of use; the red-button class is already shared in globals.css (no move needed); the phone drawer already existed. Also added: `redactSecrets` in audit.service.write. The default `withAudit` payload copies whole request/response bodies; current admin routes already pass explicit payloads without passwords (firm.create logs only passwordSource, password_reset logs null), so this guards future routes. Part of the Admin v3 plan (PLAN.md top section). Source: owner's `NUSI Super Admin - build spec.md` Part 1, mapped to DifAi.

## Purpose
- Give every new admin screen one frame: grouped menu, page header, loading/error/empty states, mobile drawer.
- Make the audit log trustworthy (append-only) before adding more admin write actions.

## Architecture
### Menu (AdminSidebar.tsx, static array → groups)
- **Insights:** Overview, AI usage.
- **Clients & users:** Onboarding, Firms, Users, Subscriptions, Billing.
- **Sales:** Leads, Call script.
- **Comms:** Announcements, Reminders.
- **Operations:** Platform health, Integrations, Compliance, Verifications, Retention, Error log, Audit log.
- **Configuration:** Platform config, Policies, Team, Templates.
- "Free launch" moves into Platform config (free launch superseded 2026-11-16). "Back to app" stays.
- Phones: the existing sidebar drawer (`sidebar-scrim`, `is-open`) already works — keep it; check every new page at 360 px.

### DifAi colours (replaces the spec's teal/amber/rose/sky/violet)
| Spec | DifAi (Chambers, tokens.css) |
|---|---|
| Teal header band (`AdminHeader`) | Existing `PageHeader`: Source Serif title on the canvas, eyebrow "Group · Page", actions on the right. No coloured band. |
| Teal "good" pill, sky "paying", violet "internal" | Neutral outline `badge` with the word ("Paying", "Free", "Internal"). |
| Amber "due soon / ≥80 %" | Bold text + outline pill ("3 days left", "82 %"). |
| Rose error/destructive | **Red only as a button that names a mandatory issue** ("2 erasure requests overdue", "Approve 3 clients"). Everything else ink. |
| Charts | Ink/grey bars; no hue. |
| Primary / secondary buttons | `btn btn-primary` (inverse) / `btn`. |
- Light + dark through tokens only; no hex in components.
- Red button class: reuse `.adv-alert-btn`; if it is dashboard-scoped, move it to a shared stylesheet (no copy).

### Shared page pieces
- `AdminPage` = PageHeader + body; `AdminState` = spinner · "Couldn't load … [Try again]" · empty (icon + one sentence).
- Stat tile that opens a dialog with the breakdown (existing `Modal.tsx`, focus trap + Escape).
- Query keys `['admin', <section>, …]`; mutations invalidate their section.
- Money `en-IN`, ₹ 0 decimals; dates IST.

### Audit log hardening (migration, additive)
- Trigger on `audit_log`: block UPDATE always; block DELETE unless `retain_until < now()` (the DPDP purger in jobs.service.ts must keep working).
- Check `withAudit` never stores passwords, OTPs, PAN or tokens in `payload`; strip them if it does.
- Every new admin route: `idParam` (UUID) + zod body; bad id → 400, never 500.

### Admin alerts
- Superadmins get bell + web push (existing push code) for: onboarding submitted, payment failed, erasure request filed, verification submitted. No email (prod SMTP blank).

## Impact map
- `apps/web/src/admin/AdminSidebar.tsx`, `AdminShell.tsx`, `App.tsx` admin routes (new lazy routes).
- `apps/web/src/styles/chambers*.css` (red button class move) — dashboard red button must look the same.
- `apps/api/src/middleware/audit.ts`, `services/audit.service.ts`, `services/jobs.service.ts` (purge must still delete expired rows).
- New migration (number at build time; 0128 = password reset, 0129 = onboard client).
- Notifications + push services (new superadmin event types).

## Edge cases and failure modes
- Trigger blocks a legitimate purge → purge test must run against the trigger.
- Superadmin with push denied → bell still shows.
- Impersonation session opens /admin → existing 403 stays.
- Very long nav on short laptop screens (125 % scaling, ~728 px tall) → nav scrolls, active item scrolls into view (existing highlighter).

## Acceptance criteria
- Menu shows the 6 groups; every route loads; phone drawer opens/closes and closes on navigation.
- No coloured pill/band anywhere in /admin; red appears only on mandatory-issue buttons (screenshot audit 360–1920, light + dark).
- `UPDATE audit_log` and `DELETE` of a non-expired row fail; DELETE of an expired row succeeds.
- Audit payloads contain no password/OTP/PAN keys (test).
- Malformed id on any admin route → 400.
