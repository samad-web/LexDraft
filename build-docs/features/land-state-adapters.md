# Feature: State adapters (one contract, every state)

Status: **planned 2026-12-02, awaiting approval.**

## Purpose
- Add a state = write one adapter + its form settings, not a new screen or API.

## Architecture
- Contract (worker side):
  ```ts
  interface LandAdapter {
    state: StateCode; portal: { key: string; name: string; home: string };
    services: ServiceDef[];            // from settings (below)
    open(svc): Session; options(s, field, parentPicks): Option[];
    gate(s): { kind: 'none'|'captcha'|'otp'; image?: string };
    submit(s, fields, answer): Result | Rejected;  // Result = government PDF/page + meta
    probe(): Health;                   // used by land-portal-status
  }
  ```
- Form settings (JSON per state, in repo, loaded by API + web): services (`ror | map | ec | status`), their local names (Patta, 7/12, RTC…), fields (select/text, dependsOn, LGD level), gate kind. The web renders forms from this; no per-state screens.
- Fetching stays code per portal (a website's behaviour can't be expressed in JSON).
- Access rule replaces "TN advocates only": platform switch → firm override → **state of the land has a live adapter** → else "Land Records for <state> coming soon". Advocate's own state only pre-selects the state picker.
- Hard rules for every adapter: advocate enters every captcha/OTP; act like a person on the page (no token replay, no hidden endpoints the page wouldn't call itself); ≤1 search step at a time per session; no bulk list harvesting.

## Per-state build (each state = its own commit)
1. One read-only live probe (spaced out) → write `features/land-state-<code>.md` (services, gates, quirks).
2. Adapter + settings; saved fixture pages of every step for offline tests.
3. Fixture flow tests + one live read-only smoke (lists only, no record fetch).
4. Admin turns the state on.

## Waves (portal names to confirm in each probe)
- **0:** Tamil Nadu (eservices.tn.gov.in) ported to the contract.
- **1:** Karnataka (Bhoomi), Maharashtra (Mahabhumi), Telangana (Bhu Bharati), Andhra Pradesh (Meebhoomi), Kerala (Revenue / e-Rekha).
- **2:** Uttar Pradesh (Bhulekh), Gujarat (AnyROR), Rajasthan (Apna Khata), Madhya Pradesh (MP Bhulekh), Delhi, Haryana (Jamabandi), Punjab (Jamabandi).
- **3:** West Bengal (Banglarbhumi), Odisha (Bhulekh), Bihar (Bihar Bhumi), Jharkhand (Jharbhoomi), Chhattisgarh (Bhuiyan), Assam (Dharitree), Uttarakhand (Bhulekh), Himachal (HimBhoomi), Goa, Puducherry.
- **4:** Jammu & Kashmir, Ladakh, Chandigarh, Tripura (Jami), Manipur (Louchapathap), Sikkim, Dadra & Nagar Haveli and Daman & Diu, Andaman & Nicobar, Lakshadweep.
- **No online RoR (DoLR):** Arunachal Pradesh, Meghalaya, Mizoram, Nagaland → screen explains the offline route (office to approach); re-checked each quarter.

## Impact map
- `tn-land-records.service.ts` → becomes `adapters/tn.ts` behind the contract; TN tests must pass unchanged.
- `lib/land-access.ts` + `land-access.test.ts` + `land-records-gate.integration.test.ts` → new rule (tests updated deliberately, reason recorded: owner changed the rule).
- `routes/land-records.routes.ts` → routes take `state` + `service`; TN default kept for old clients during one release.
- `tn-land-tracker` / `tn_land_applications` → stays TN (application ids are TN-format); other states' trackers only if a state has one.
- Web: `LandRecordsView`, `LandServiceScreen` (settings-driven forms), `useLandAccess`, sidebar "Soon" badge logic, admin per-state on/off.

## Edge cases
- State live but a service not built → service shows "coming soon".
- Portal returns a record in a different format than expected → keep the government page as PDF anyway; parse failure never blocks the document.
- Portal needs a paid/digitally-signed copy (e.g. some states charge) → link the advocate to the official payment page; we don't pay or store payment details.
- Advocate picks a state that is off → 403 `land_records_coming_soon` with state name.

## Acceptance criteria
1. TN works through the contract: all existing TN fixture/flow tests pass.
2. Web form for a state is drawn only from its settings (test: a fake state settings file renders and submits against a fixture adapter).
3. Access: advocate in any state can fetch TN land; a state without an adapter shows coming soon; platform off/firm override still win.
4. Each new state: fixture tests for every service step + live read-only smoke pass before it is switched on.
5. No adapter submits a gate answer the advocate didn't type (contract test).
