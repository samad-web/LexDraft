# court-mode-calculators

**Status:** BUILT 2026-12-02 on feat/court-mode (not deployed). Built differently: no new packages/legal-calc — the web app imports the API's pure calculator files directly (apps/api/src/services/limitations.calculator.ts, calculators.service.ts). Reason: the API compiles with tsc and never loads workspace packages at runtime, so a runtime package would mean Dockerfile changes; importing keeps one copy of the rules with zero API risk. Also: /me/features remembered per user in localStorage so offline starts don't hide menu items or show "locked".

## Purpose
Limitation, s.138, court fee and stamp duty work offline (owner: everything except AI).

## Architecture
- New workspace package `packages/legal-calc`: `limitations.calculator.ts` + `limitation-rules.json`, and the pure parts of `calculators.service.ts` + `state-fees.json` + `vakalatnama-templates.json` (errors as plain `Error` subclasses).
- API imports from the package; routes and responses unchanged.
- Web hooks (`useLimitations` calculator parts, `useCalculators`) compute in the browser: same results online and offline.

## Impact map
- apps/api limitations.calculator.ts, calculators.service.ts, their routes and tests (unchanged results), limitation-alerts job (computeDeadline); apps/web useLimitations.ts, useCalculators.ts, CalculatorsView, LimitationCalculator; pnpm workspace + API Dockerfile (package copied in).
- +~100 KB JSON in the lazy calculators chunk.

## Edge cases
- Rule changes ship with the next web version.
- Invalid input → the same messages the API gives today.

## Acceptance criteria
- Existing API calculator tests pass unchanged against the package.
- Golden test: web results equal the API's for fixed inputs, incl. the s.138 ladder (Saketh India).
- Offline: all four calculators work.
