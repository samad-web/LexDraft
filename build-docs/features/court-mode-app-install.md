# court-mode-app-install

**Status:** BUILT 2026-12-02 on feat/court-mode (not deployed; device test owed). Built differently: app-version.json carries `builtAt` so the app only moves forward; the previous version's files stay cached one more update; Filesystem.downloadFile is deprecated in Capacitor 8 (moved to @capacitor/file-transfer) but still works and needs no CORS — switch when upgrading.

## Purpose
In court there is no signal or it lags. The DifAi app must open with zero network, so its files must already be on the phone from the moment it is installed (owner 2026-12-02).

## Architecture
- **Android app**
  - It stops loading the live site (`server.url` removed from capacitor.config.ts). The APK carries the built web app (`build:mobile`), served from `https://localhost` as before 2.2. Prod CORS already allows it (checked 2026-12-02: 204).
  - Self-update, so web deploys still reach phones without a Play release:
    - The web build writes `dist/app-version.json` `{version, files:[...]}`, using Vite `build.manifest` for the list.
    - The app checks `https://difai.in/app-version.json` on start and when coming back online.
    - A newer version is downloaded file by file (`Filesystem.downloadFile`) into `Data/web/<version>/` and checked: count, size, and `index.html` last.
    - On the next open it switches with Capacitor's `WebView.setServerBasePath` + `persistServerBasePath` (built into @capacitor/core). Old versions are deleted.
    - Rollback: the new version must call `markBootOk()` within 15 s. If not, the next start returns to the previous version.
    - A new Play install always starts from its own bundled files (Capacitor `isNewBinary`).
  - One build for both: the API base is `https://difai.in` when running from `https://localhost`, otherwise same-origin. Links shown to people (share links, invites) use `publicOrigin()`, never `location.origin` (5 places today).
- **Website / iPhone Home Screen**: `public/sw.js` (already the push worker) also caches the app.
  - It precaches `app-version.json` files + `/index.html`.
  - `/app/*` navigations are network-first with a 5 s timeout, falling back to the cached `index.html`.
  - `/assets/*` are cache-first. Everything else (landing, SEO pages, `/api/*`) is untouched.
- `lib/stale-chunk.ts` never reloads while offline.

## Impact map
- capacitor.config.ts, android project (versionCode bump, Play release — owner approval for production).
- vite.config.ts (manifest + app-version.json), lib/api.ts (base URL), main.tsx (SW registration + self-update check), public/sw.js (push must keep working), nginx.conf (`/sw.js`, `/app-version.json` no-cache).
- 5 `location.origin` users: HandOffCaseModal, InviteMemberModal, share-link, ManageInvitationsPanel, MembersView.
- Native-only paths that assumed the live origin since 2.2: Google sign-in (native, origin-independent), push tap routing, `<a download>` handling in lib/native.ts.
- One-time effect: localStorage moves from the live origin to `https://localhost`, so app users sign in once after the update.

## Edge cases
- First open after install with no network → bundled app opens; sign-in needs network (popup explains).
- Download interrupted → partial folder ignored and deleted; retried later.
- Server version older than bundled (fresh Play install) → keep the bundled one.
- A bad deploy → rollback via the boot check; online users of the website are unaffected because navigation is network-first.
- Website first visit offline → nothing cached (expected).

## Acceptance criteria
- Fresh install + airplane mode → app opens to sign-in / Court Mode screens (device test).
- Deploy a new web version → the app picks it up on the next open with no Play release; a broken version rolls back.
- Website: after one online visit, airplane mode + reload on `/app/...` opens the app (Chrome desktop, Chrome Android, iPhone Home Screen).
- Share/invite links from the app point to `https://difai.in`.
- Push still arrives and opens the right screen (web and Android).
