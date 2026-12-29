# court-mode-store

**Status:** BUILT 2026-12-02 on feat/court-mode (not deployed; SQLCipher device check owed). Built differently: in the app, document bytes are encrypted files in app-private storage indexed in SQLite (PDFs through the bridge as SQLite BLOBs would be huge and slow); persistent-storage request moved to the first save (Firefox prompts); store starts only for signed-in users.

## Purpose
Hold the saved cases, documents and offline writes on the phone, unreadable to anyone copying the storage, with no PIN for the advocate (owner 2026-12-02), and clean up what is no longer needed.

## Architecture
- One interface `lib/court/store.ts`: `put/get/list/delete` for records (JSON) and blobs (bytes), `usage()`, `clearAll()`. Two backends:
  - **Android app: SQLite** (owner) via `@capacitor-community/sqlite`, encrypted with SQLCipher. The passphrase is random, made on first use and handed to the plugin's `setEncryptionSecret` (kept by Android Keystore-backed storage); JS never keeps it. Tables: `records(key, kind, case_id, json, updated_at)`, `blobs(id, case_id, mime, size, bytes, saved_at)`.
  - **Website / iPhone: IndexedDB** (owner: browser OK). Each value is AES-GCM encrypted with a non-extractable WebCrypto key created on first use and stored in IndexedDB. It stops copying of the files or backups, not someone using the unlocked phone, which the phone lock / Android fingerprint lock cover.
- No PIN. The Android fingerprint app lock (live) stays.
- **Nightly cleanup** (owner approved, replacing the full end-of-day wipe): on start and on the first activity after midnight, delete every case not listed today or tomorrow, not "Keep for court", and with no limitation date within 7 days, plus its documents. Unsent outbox items are never deleted.
- **Sign-out, 401/402 session clear, or a different user** → everything deleted (auth store subscription, the app-lock pattern), unsent outbox included. An "unsent changes" warning shows before a manual sign-out.
  - **Changed 2026-12-29 (court-mode-offline-checks-2026-12-29.md, awaiting owner):** a session that ran out (401, lapsed plan) keeps unsent outbox items, AI requests, their photos and settings for the same person's next sign-in; saved cases and files are removed. Manual sign-out, an account turned off, or another user still delete everything.
  - **Round 2, 2026-12-29 (owner: "no need to sign in again in court"):** a 401 `session_expired` no longer signs the advocate out at all: user, saved cases and outbox stay (`signInAgain` bar); the keep-only-unsent rule above now applies only to a lapsed plan (402). Outbox items carry `ownerId` and are only ever sent with that person's sign-in.
- `navigator.storage.persist()` on web. Settings → Court Mode shows space used + "Clear offline data".

## Impact map
- New native plugin → Play release (bundled with app-install). android/ Gradle (SQLCipher adds ~3–4 MB to the APK).
- store/auth.ts (subscription only), SettingsView, LegalView privacy line (approved).
- Dev dependency `fake-indexeddb` for tests. No server change.

## Edge cases
- Private browsing or storage blocked → offline saving off, with a message; online unaffected.
- Quota exceeded → that item is "not saved", others continue.
- Tampered or undecryptable value → dropped, never shown.
- Keystore reset (phone restored) → database unreadable → deleted and re-synced online.
- Two tabs (web) → same database; `versionchange` closes the other's connection on clear.

## Acceptance criteria
- Stored values contain no readable case text (test scans raw IndexedDB; SQLite file opened without the key fails).
- Cleanup keeps today, tomorrow, kept and limitation-week cases and outbox items; deletes the rest.
- Sign-out and 401 delete everything; another user signing in sees nothing of the previous one.
- Same interface passes the same tests on both backends (native backend tested with a mocked plugin; device check for SQLCipher).
