# Feature: Shared saved copies across DifAi (legal opinion first)

Status: **planned 2026-12-02 — blocked on a lawyer's written opinion.**

## Purpose
- Landeed-style "instant": a government record any advocate fetched can be opened by another firm without waiting for the site, and when the site is down.

## Legal question for the lawyer
- Patta/EC carry owner names (personal data). DPDP Act s.3(c)(ii) excludes personal data made public by a person under a legal obligation to make it public. Do TN Patta / FMB / EC published on government sites fall under it? Does storing and showing them to other DifAi users breach the sites' terms or any other law?

## Architecture (only if the opinion allows)
- Separate store of the government document only (no firm, case, client, user or mobile number linked to it), keyed by land (state, village code, survey/sub-division, service) + fetched date.
- Shown as "Copy from <date>, fetched from eservices.tn.gov.in" with "Fetch fresh".
- Never: search by owner name, browsing/listing the store, uploaded documents, anything from a firm's case.

## Impact map
- land-saved-copies (writes the shared copy when the opinion allows), privacy policy text, DPA.

## Acceptance criteria
1. Shared copy carries no firm/user/case/mobile link (schema + test).
2. Only exact land lookups return it; no name or partial search.
3. Uploaded records never shared.
