# Feature: Admin v3 — Announcements (E1)

Status: **PLAN — awaiting owner approval (2026-12-04).** Spec "Announcements", mapped to DifAi, with the spec's gaps fixed (edit screen, server-side dismissals, optional push).

## Purpose
- Tell all advocates, or chosen firms / roles / plans, about maintenance, new features or eCourts outages, with a time window.

## Architecture
### Data (additive migration)
- `platform_announcements`: id, title (2–140), body (2–2000, plain text), severity (`info|important|urgent`), target_firm_ids uuid[], target_roles text[] (DifAi roles: Managing Partner, Advocate, Junior, Munshi…; read from the roles table, not hard-coded), target_plans text[], published_at, starts_at, ends_at (nullable, can be cleared), dismissible, send_push boolean, created_by, created_at, updated_at.
- `announcement_dismissals` (announcement_id, user_id, dismissed_at; PK both) — dismissals follow the user across phone and web.

### Screen `/admin/announcements`
- List: title, body, state (Draft / Scheduled / Live / Ended — ink outline pills), audience line, IST dates; Publish (confirm "shows to N firms / everyone"), Unpublish, Edit, Delete.
- Form: title, body, severity, start/end, audience (role chips, plan chips, firm picker; empty = everyone), dismissible, "Also send a push notification".

### In the app
- Banner inside `.main` (where the trial banner used to render), Chambers style: info = outline, important = bold, urgent = inverse ink band. Not red (red is only for a mandatory action).
- Bell inbox lists announcements for the user.
- Push on publish (web push + Android FCM, existing services) only if `send_push`; once per announcement.

### API
- Admin (audited): `GET/POST /admin/announcements`, `PATCH /:id`, `POST /:id/publish | /unpublish`, `DELETE /:id`.
- User: `GET /announcements/active` (targeting = firm AND role AND plan; empty list = all), `POST /announcements/:id/dismiss`.

## Impact map
- App shell banner area (Chambers), notifications bell, push services (web push VAPID + FCM), roles table, Court Mode offline (banner must not break offline; cache last active list).

## Edge cases and failure modes
- End before start / end in the past → 400.
- Firm deleted → its id ignored.
- Push to thousands → existing push batching; failures don't block publish.
- Offline (Court Mode) → show cached banners, no errors.

## Acceptance criteria
- Targeting tests: all / firm / role / plan / combinations.
- Dismiss on web hides it on the phone too.
- Edit works, including clearing the end date.
- Push sent once when `send_push` is on, never when off.
