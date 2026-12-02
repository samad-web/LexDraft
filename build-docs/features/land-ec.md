# Feature: Encumbrance Certificates (EC)

Status: **planned 2026-12-02, starts after RoR waves 1–2.**

## Purpose
- EC (transactions registered on a property over a period) is core to title work. It comes from each state's **registration** department portal (e.g. TN tnreginet, KA Kaveri, MH IGR), a second set of ~30 websites, separate from revenue/RoR portals.

## Architecture
- Same adapter contract with service kind `ec`; same worker, status checks, saved copies, English summary.
- EC searches usually need: SRO (sub-registrar office), period from–to, property details or document number. SRO list per state stored like portal locations (mapped to LGD sub-district where possible).
- Many states give a free EC view online but charge for a certified/signed copy → we fetch the free view; for certified copies we link the official payment page.

## Impact map
- land-state-adapters (new service kind), lgd-locations (SRO level), land-saved-copies (period in land_ref), Title Reports (parked "Soon" — EC is a natural input when it returns).

## Edge cases
- Long periods (30 years) split by the portal into chunks → fetch each chunk, merge into one bundle with page order kept.
- Registration login required in some states → advocate's own login, never stored by us; or service marked "open on the official site".
- Pre-computerisation years not online → result says which years were not covered.

## Acceptance criteria
- Defined per state in `features/land-state-<code>.md` when each EC adapter starts; common: the result states the period covered and any years missing.
