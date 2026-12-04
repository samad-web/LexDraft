# Feature: Admin v3 — Team (who can open /admin) (B1)

Status: **BUILT 2026-12-04 (branch feat/admin-v3), not deployed.** No migration. Built as planned; one addition: the existing Users page superadmin switch, suspend and delete now use the same self / last-superadmin guards (they had none). Spec §2.3 "Sirah team", mapped to DifAi.

## Purpose
- Add and remove DifAi superadmins from the console instead of by SQL.
- Close a gap found in the survey: `requireSuperadmin` trusts the `isSuperadmin` claim inside the JWT (middleware/auth.ts). A revoked admin keeps /admin until the token expires. The spec's rule is that a stale claim must not survive a revoke.

## Architecture
### Server check (security fix, ships first)
- `requireSuperadmin` re-reads `users.is_superadmin` and `users.status` from the DB (cached ≤ 60 s per user, cache dropped on grant/revoke). Claim alone is no longer enough.
- Suspended/deactivated superadmin → 403.

### Screen `/admin/team`
- PageHeader "Configuration · Team", action "Add superadmin".
- List: name, login id, added on, last seen, MFA on/off; "Remove" (confirm dialog).
- Add dialog: name, login id (email or a username like the current one), strong password (password.ts rule) **or** "make an existing DifAi user a superadmin" by email.

### API (`/api/admin/team`, superadmin, audited)
- `GET /team` → superadmins.
- `POST /team` `{name, loginId, password?}` or `{existingUserId}` → audit `superadmin.grant` with `target_id` = user id (fixes spec gap: grant had no id). Creating a new login + granting happens in one transaction (no orphan login with a known password).
- `POST /team/:id/revoke` → audit `superadmin.revoke`. Self-revoke 400. Last-superadmin guard in one SQL statement (count + update) → 400 "Can't remove the last superadmin"; not a superadmin → 404 with the right message.

### Data
- `users.is_superadmin` (exists, 0001). No new table. Granted-at = audit row time.

## Impact map
- `apps/api/src/middleware/auth.ts` (`requireSuperadmin`) — every /admin and /admin/errors route; admin sign-in (`/auth/admin/sign-in`, AdminLoginView) must still work.
- RBAC view in 0009 (`is_superadmin` → Firm Admin role mapping) — unchanged.
- Admin login memory: login id "Advocate@sirah123" stays; don't touch its password.

## Edge cases and failure modes
- DB down → requireSuperadmin returns 503, never falls back to the claim.
- Two admins revoke each other at once → single-statement guard keeps one.
- Existing user who is a firm member granted superadmin → allowed (current owner account works this way); they keep their firm role.
- Password in request body → HTTPS only, never in audit payload or logs.

## Acceptance criteria
- After revoke, the revoked admin's next /admin request (same token) gets 403 within 60 s.
- Cannot remove self; cannot remove the last superadmin.
- Grant/revoke rows appear in Audit log with the user id.
- Existing owner login still opens /admin.
