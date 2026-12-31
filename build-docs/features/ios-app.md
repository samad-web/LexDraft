# iPhone app (App Store)

Started 2026-12-26 (owner has the Apple Developer account). Same Capacitor app as Android: `apps/web/ios/`, bundle id `in.sirahdigital.difai` (owner: "same" as Android).

## Owner decisions
- **Sign-in only, as on Android** ([play-sign-in-only.md](play-sign-in-only.md)): plans are bought on difai.in; the app shows no sign-up, prices or payment text. The rule keys on `Capacitor.isNativePlatform()`, so it covers iOS with no extra code. If App Review rejects it (guidelines 3.1.1 / 3.1.3), the next step is free sign-up in the app.
- **Sign in with Apple + Google on iOS (owner 2026-12-29, replaces "email + password only").** The owner asked for Google in the iPhone app. App Store guideline 4.8 then requires an equivalent privacy-preserving login, so Sign in with Apple sits next to it (black button, same size, above Google). Both sign in EXISTING DifAi accounts only; no account is ever created in the app.
  - **Binary gate.** The installed app runs web code downloaded from difai.in, so build 3 (1.0, live) would run this code too, and it has no Google URL scheme (GoogleSignIn would crash) and no Apple entitlement. `lib/native-caps.ts` `iosBinarySupportsSocialLogin()` reads `App.getInfo().build` (CFBundleVersion) once, caches it, and says yes only for build >= `IOS_SOCIAL_LOGIN_MIN_BUILD` (4). Unknown = no. `googleSignInAvailable()` (lib/google.ts) and `appleSignInAvailable()` (lib/apple.ts) both use it; Google on iOS also needs `VITE_GOOGLE_IOS_CLIENT_ID` in the build. Build 3 keeps email + password only.
  - **Google on iOS.** `@capgo/capacitor-social-login` with `iOSClientId` = the iOS OAuth client and `iOSServerClientId` = the Web client. With a server client id, GoogleSignIn asks for the ID token *for the Web client* (`aud` = Web client id, `azp` = iOS client), the same as Android, so the API's `GOOGLE_CLIENT_IDS` works unchanged. Adding the iOS client id to `GOOGLE_CLIENT_IDS` as well is harmless and covers the case where Google ever issues `aud` = iOS client.
  - **Apple.** Same plugin, apple provider (AuthenticationServices; `SocialLogin.providers.apple = true` in capacitor.config.ts, which is bundled into the binary). The app sends SHA-256(raw nonce) to Apple and the raw nonce to `POST /auth/apple`. The API (`lib/apple-id-token.ts`) checks the signature against Apple's JWKS, `iss` https://appleid.apple.com, `aud` in `APPLE_CLIENT_IDS` (default `in.sirahdigital.difai`), `exp` and the nonce.
  - **Account matching (Apple).** 1) `users.apple_sub` (migration 0150) linked -> sign in. 2) Apple email verified, not a Hide My Email relay, equal to an account email that Google already proved (`google_sub` set) -> link + sign in. 3) Same email on a password-only account -> 409 `apple_link_required` (like Google: never link by email to an address nobody proved, signup-hardening.md F3). 4) Otherwise 404 `apple_account_not_found`.
  - **Linking in the app.** After an Apple "no account" / "link required" or a Google "link required" answer, AuthView keeps that token and, after the next email + password sign-in (and MFA), calls `POST /auth/apple/connect` or `POST /auth/google/connect`. The screen says so ("After you sign in, Sign in with Apple will work for this account too."). A failed link is silent; tokens with < 60 s left are skipped (a 401 would sign the user out).
  - **No account, no sign-up.** Unknown Google account: "No DifAi account uses this Google account. Sign in with the email your DifAi account uses." Unknown Apple ID: the same with "Apple ID". No links, no "go to the website" (App Store 3.1.1, India storefront).

### Owner / release steps for Google + Apple (build 4)
1. Google Cloud Console (same project as the Web client) -> APIs & Services -> Credentials -> Create credentials -> OAuth client ID -> **iOS**; bundle ID `in.sirahdigital.difai`; App Store ID and Team ID optional. Copy the client id (`NNNN-xxxx.apps.googleusercontent.com`) and the "iOS URL scheme" (`com.googleusercontent.apps.NNNN-xxxx`).
2. The client id goes to `VITE_GOOGLE_IOS_CLIENT_ID` in `apps/web/.env.mobile` (bundled copy) AND in the server's web build env (`docker-compose` build arg / `.env.docker`, read by `apps/web/Dockerfile`), because the app updates itself from difai.in. Not a secret.
3. The URL scheme goes to the iOS build as the Xcode build setting `GOOGLE_IOS_URL_SCHEME` (Info.plist `CFBundleURLTypes` uses `$(GOOGLE_IOS_URL_SCHEME)`), e.g. `xcodebuild archive ... GOOGLE_IOS_URL_SCHEME=com.googleusercontent.apps.NNNN-xxxx` in `.github/workflows/ios-testflight.yml`.
4. Optional: add the iOS client id to the API's `GOOGLE_CLIENT_IDS` (comma list).
5. Apple Developer -> Identifiers -> `in.sirahdigital.difai` -> enable **Sign in with Apple**; the app target carries the `com.apple.developer.applesignin` entitlement (`Default`). Regenerate the provisioning profile.
6. API: run migration 0150. `APPLE_CLIENT_IDS` defaults to the bundle id (set it only to change it).
7. CFBundleVersion of the release must be >= 4.
## iOS-specific
| What | Where |
|---|---|
| Face ID, microphone, speech, camera permission text; light mode; arm64 | `ios/App/App/Info.plist` |
| iPhone only (no iPad screenshots / review) | `TARGETED_DEVICE_FAMILY = 1` in `project.pbxproj` |
| Court Mode SQLCipher on iOS, passphrase in the Keychain | `capacitor.config.ts` `iosIsEncryption`, `iosKeychainPrefix: 'difai'` |
| App updates kept in Library/web (not Documents, the user-facing folder) | `lib/app-update.ts` `appDir()` |
| Push (build 4+): APNs token straight to Apple, no Firebase on iOS; `aps-environment` + Sign in with Apple entitlements; AppDelegate forwards the token ([mobile-push.md](mobile-push.md)) | `hooks/useNativePush.ts`, `App/App.entitlements`, `AppDelegate.swift`, `api/src/lib/apns.ts` |
| Icon 1024 px RGB (no alpha), launch screen dark D on white | `Assets.xcassets` |
| Dictation plugin 8.0.0 (7.0.1 had no Swift Package Manager support) | `package.json` (Android gets it too) |

## Sign-in screen (owner 2026-12-29: "the top bar while signing in is disturbing")
`styles/ios-auth.css` (loaded by AuthView, every rule under `html.ios-app`): the website card, radial wash, brand panel and "DPDP / SOC 2" strip are gone; the page colour runs under the status bar and content starts at `env(safe-area-inset-top) + 28px`, so nothing sits under the clock / Dynamic Island. App mark (rounded square), large "Sign in" title, email + password in one rounded group (Settings style), full-width 50 pt Sign in button with Forgot password under it, then "or" and Sign in with Apple / Sign in with Google (build 4+). Fields are 17 px (no zoom on focus), `autocomplete` username / current-password (iCloud Keychain), no auto-capitalise; after a field gets focus the page scrolls so the Sign in button stays above the keyboard. Terms / privacy links open inside the app (no pop-up). Web and Android unchanged.

## Server
The iOS WebView runs at `capacitor://localhost` (WKWebView can't serve https), so prod `CORS_ORIGINS` needs `capacitor://localhost` added next to `https://difai.in,https://localhost`. Without it every API call from the iPhone app fails.

## Build and upload (no Mac needed)
`.github/workflows/ios-testflight.yml` on GitHub's macOS runner: newest Xcode (26+ required), `build:mobile`, `cap sync ios`, archive with cloud signing via an App Store Connect API key (Admin role), upload to TestFlight. Push a `release/ios-*` branch to run it. Secrets: `APPLE_TEAM_ID`, `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8`.

## Later
- Push (done in code 2026-12-29, needs owner steps): enable Push Notifications and Sign in with Apple on the App ID `in.sirahdigital.difai` (Certificates, IDs & Profiles > Identifiers), regenerate the App Store provisioning profile, create an APNs Auth Key (Keys) and set `APNS_KEY_ID` + `APNS_KEY_P8` on the server ([mobile-push.md](mobile-push.md)). Build 3 never asks for notification permission (`IOS_PUSH_MIN_BUILD = 4`).
- App Store Connect: encryption question (SQLCipher = standard encryption), privacy labels, demo account for review, screenshots (6.9" iPhone).
- Test on TestFlight: `crypto.subtle` under `capacitor://` (Court Mode file encryption), Face ID lock, dictation, offline start, self-update.

## AI consent screen (App Store 5.1.2(i))

The iPhone app asks once per account, after the Terms screen, before any AI
feature can send data to Anthropic or OpenAI (components/AiConsent.tsx).
"Agree and continue" saves a DPDP consent record (`ai_processing`, version 1)
through `POST /me/dpdp/consent`, so a reinstall does not ask again; "Sign out"
is the other choice. Web and Android are unchanged. If the AI providers change,
update the list on the screen and Privacy Policy section 4 together, and raise
`AI_CONSENT_VERSION` so everyone is asked again.

## Export compliance

`ITSAppUsesNonExemptEncryption = false` in Info.plist: the app's encryption
(HTTPS, SQLCipher for Court Mode files, WebCrypto) only protects the user's own
data and is not its primary function (exempt under Category 5 Part 2 Note 4).

## iPhone app shell v2 (2026-12-29)

Owner after reviewing v1: "not looking good, not user friendly, make it iOS
friendly". Everything below is gated on `html.ios-app` / `isIOSUI()`
(`lib/ios-ui.ts`); the website and Android are unchanged.

| What | Where |
|---|---|
| One switch: `isIOSUI()` = `html.ios-app` (set in `lib/native.ts` on iOS) | `lib/ios-ui.ts` |
| Dev-only preview in a desktop browser: `?ios-preview=1` (remembered; `=0` turns off), fakes the safe areas with `html.ios-preview` (`--safe-top` 62px, `--safe-bottom` 34px). Only inside `import.meta.env.DEV`, never in a production build | `lib/native.ts` `initIosPreview` |
| Safe areas as `var(--safe-top)` / `var(--safe-bottom)`: use these in iOS CSS rather than `env()`, so the preview works | `styles/ios-app.css` |
| Nav bar: 44pt under the status bar; page colour at the top, frosted with a hairline once content scrolls under it; back chevron + previous screen's title (never on a tab's own page); small centred title appears when the page's large title (`[data-large-title]`, else the first `h1` in `#main-content`) scrolls under the bar; right side = the page's "+" (from `<FAB>`) or search, then the bell | `components/shell/IosNavBar.tsx`, `ios-nav.ts` |
| Tab bar: full width, 49pt + home bar, frosted, Home / Hearings / Draft / Cases / More, active = logo blue; tab switches replace history; tapping the current tab scrolls to top (or goes back to the tab's page); hidden while the keyboard is up (`visualViewport`) and on full-screen tools (`html.has-fullscreen`) | `components/shell/MobileNav.tsx` |
| More tab = `/app/more`: an iOS Settings-style grouped list (account, AI credits, every sidebar section not in the tab bar, Appearance Automatic / Light / Dark, Settings, Sign Out). No Plan & Billing row (plans are bought on the web) | `components/shell/MorePage.tsx`, `more-groups.ts` |
| No drawer, drawer handle or edge swipe on iOS; theme toggle and sign-out moved off the bar to More | `App.tsx`, `styles/ios-app.css` |
| `<FAB>` renders nothing on iOS; its action becomes the nav bar "+" | `components/FAB.tsx` |
| Banners (MFA, trial, offline...) under the nav bar as inset rounded cards; the notifications panel as an iOS sheet (grabber, dimmed page) | `styles/ios-app.css` |
| Pushed screens slide in a little (not tab switches or back; off with Reduce Motion) | `App.tsx` `data-nav`, `styles/ios-app.css` |
| Appearance: `themeMode` 'system' (default) follows the phone; picking Light or Dark sticks. Status bar text follows the theme through `SystemBars` (inside `@capacitor/core`, so build 3 has it) | `store/ui.ts`, `lib/ios-ui.ts` |
| Swipe from the left edge to go back: `allowsBackForwardNavigationGestures` on the WKWebView (native, arrives with the next build) | `ios/App/App/SceneDelegate.swift` |
| The light-only lock (`UIUserInterfaceStyle = Light`) is removed so "Automatic" can see the phone's dark mode (next build; until then WKWebView always reports light) | `ios/App/App/Info.plist` |

Swipe-back caveat to check on TestFlight: WebKit's gesture walks the whole
back list. If the WebView ever did a full page load (the self-update switches
folders and reloads), a swipe back from the first screen after it reloads the
app at the previous screen instead of doing nothing.
