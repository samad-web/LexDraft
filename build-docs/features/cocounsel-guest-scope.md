# Co-counsel guest scope

Status: LIVE 2026-11-19 (8ea6e0f). Prod had 0 earlier guest accounts.

## Purpose
Sign-up is paid only, but a new advocate accepting a co-counsel link got a full free account (free launch plan until 1 Jun 2027). Anyone could get a free DifAi through a handover link. Now the guest gets the shared matter only; everything else needs a paid plan.

## Architecture
- `auth.service.registerCoCounselGuest` creates the guest's own Solo firm as `'unpaid'` (no trial, not free, not onboarded), same as self-serve sign-up. `'free_guest'` stays for dev auto-provision only.
- Server: `/co-counsel/*` is mounted without `requireActivePlan`, so guest-cases list/detail/leave keep working; every other feature route answers 403 `onboarding_required`.
- Web (`App.tsx`): a not-onboarded user on `/app/co-counsel/:caseId` gets that page alone with a "Choose a plan" bar; any other path redirects to `/onboarding`. `OnboardingView` lists "Shared with you" matters (useGuestCases).

## Impact map
- auth.service (guest provisioning), co-counsel accept flows (new + existing users; existing users unchanged), plan-status gate, App routing, OnboardingView.
- Existing prod guest accounts made before this keep their free plan (no data change, per no-live-DB-changes rule).

## Edge cases
- Guest revoked/leaves: page 404s → back link → /onboarding.
- Guest later pays: onboarding completes, normal app, grant still listed under Co-Counsel.
- Existing DifAi user accepting: keeps own firm/plan (unchanged).

## Acceptance criteria
- AC1 new guest firm: free_plan false, no trial_ends_at, onboarded_at null.
- AC2 plan state not onboarded → plan-gated routes refuse.
- AC3 the shared matter opens; another firm matter does not (404).
- AC4 web: guest without a plan reaches only /app/co-counsel/:caseId before the onboarding redirect.
- AC5 web: plan page lists matters shared with them.

## Guest-only app (owner 2026-12-30)
"That particular case only ... they cannot use any more things inside the dashboard ... they cannot open."
- A not-onboarded account with at least one active grant is a guest. It gets only `/app/co-counsel` (list) and `/app/co-counsel/:caseId`, inside `components/co-counsel/GuestShell.tsx`: a slim bar (DifAi, "Shared with you", Choose a plan, Sign out). No sidebar, top bar, search, Court Mode or other features are mounted.
- Any other address redirects to the list (`lib/guest-mode.ts` notOnboardedRoute). Sign-in, the accept link and the old dashboard address all land there. Back from a matter goes to the list (before: the plan page).
- Back from payment (`?checkout=`) still goes to /onboarding. "Choose a plan" stays on the website (it is how a guest becomes a customer); the phone apps show no plan button (store rules).
- An account without a plan and with no shared matters goes to plan selection, as before. An advocate with their own plan who accepts a handover keeps their full app.
- Server side unchanged: every feature route already answers 403 onboarding_required for an account without a plan; only `/co-counsel/*` works.
- Checks: lib/__tests__/guest-mode.test.ts, AC4 in views/__tests__/cocounsel-guest-scope.test.tsx, browser test (two cases on a computer, one case on a phone, every other page sends back to the list, no other app data asked for).
