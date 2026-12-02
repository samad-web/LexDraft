# Feature: LGD locations + portal code mapping

Status: **planned 2026-12-02, awaiting approval.**

## Purpose
- One standard list of every state, district, sub-district (taluk/tehsil/mandal) and village in India (LGD, lgdirectory.gov.in), so all states share one screen, saved copies key on one village code, and reports/title work can refer to land the same way everywhere.
- LGD holds codes and names only, not land records.

## Architecture
- Import script `scripts/lgd-import.ts` reads the LGD download files (CSV/XLS the owner downloads; LGD's download page has a captcha — not scripted) → upsert into `lgd_locations`. Re-run every ~3 months; LGD keeps retired codes, so we mark them inactive, never delete.
- Portal mapping: each portal shows its own lists with its own codes (TN taluk "04/Y"). When an adapter loads a list, it matches names to LGD children of the parent (normalise case/spaces/transliteration variants, then exact → close match). Result saved in `land_portal_locations` with `match = auto | manual | none`. Unmatched entries still work (portal value used directly); admin page lists them for manual linking.
- Lists are learned as advocates use them — no bulk download of portal lists.

## Data (additive migration)
- `lgd_locations(code int, level text check (state|district|subdistrict|village|urban_local_body|ward), name text, name_local text null, parent_code int null, state_code int, active bool, updated_at)`; pk (level, code); index (parent_code), trigram index on name.
- `land_portal_locations(state_code, portal_key, level, portal_value, portal_label, parent_portal_value, lgd_code int null, match text, updated_at)`; pk (state_code, portal_key, level, portal_value, parent_portal_value).
- Size: ~6.5 lakh villages ≈ 100–150 MB with indexes — check VPS disk (`df -h`).

## Impact map
- New tables only. Used by land-saved-copies (lgd_village_code), land-state-adapters (state list, mapping), land-portal-status (state codes).
- `users.state` stays free text (GST place of supply); not changed.

## Edge cases
- Village split/renamed in LGD → old code inactive, mapping kept for old saved copies.
- Same village name twice in a sub-district → no auto match (manual).
- Portal spelling very different (Tamil vs English transliteration) → `none`, still usable.
- Malformed/partial LGD file → import aborts in a transaction, nothing half-written.
- Urban land (wards) differs from rural → separate levels.

## Acceptance criteria
1. Import of a sample LGD file → correct hierarchy; re-import is idempotent; a removed village becomes inactive.
2. Broken file → no rows changed.
3. Name matching: exact/case/space variants auto-match; ambiguous → none (fixtures).
4. Unmatched portal value still completes a search.
5. All-India import finishes and the state→district→village queries return in <100 ms.
