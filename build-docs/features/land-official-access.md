# Feature: Official data access (non-code track)

Status: **planned 2026-12-02 — owner/company paperwork, runs in parallel.**

## Purpose
- Official access is the most stable, fully legitimate route; where granted, it replaces the browser adapter for that state/service.

## Steps
1. API Setu (apisetu.gov.in): register Sirah Digital as a requester, test in sandbox, list which land/registration APIs exist per state (none confirmed yet in public sources).
2. DigiLocker requester onboarding: lets an **owner/client** share their own land records with consent. Useful for client-supplied records; cannot serve third-party title searches.
3. LGD: ask whether LGD offers data/web-service access to private companies (else manual download each quarter).
4. State e-governance agencies (TNeGA first, then wave-1 states): ask about official access for advocates' title searches.

## Architecture (when access is granted)
- New adapter for that state/service implementing the same contract with `gate: 'none'`; the browser adapter stays as fallback.

## Needs
- Company documents (registration, GST, authorised signatory) — owner.

## Acceptance criteria
- Each application's status recorded in build-docs/MEMORY.md; any granted API gets its own adapter doc and tests.
