/**
 * Who is a firm admin: the system "Firm Admin" role, or (for accounts not yet
 * wired to a role row) the legacy role text 'Firm Admin' / 'Managing Partner'.
 *
 * A SQL fragment over `users u left join roles r on r.id = u.role_id`. Shared
 * by the task review rules (tasks.service.ts) and the two-step login rule
 * (mfa-policy.service.ts) so both agree on who counts.
 */
export const FIRM_ADMIN_PREDICATE = `((r.name = 'Firm Admin' and r.is_system = true)
  or (u.role_id is null and u.role in ('Firm Admin', 'Managing Partner')))`;
