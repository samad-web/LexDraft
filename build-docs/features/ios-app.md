# iPhone app (App Store)

Started 2026-12-26 (owner has the Apple Developer account). Same Capacitor app as Android: `apps/web/ios/`, bundle id `in.sirahdigital.difai` (owner: "same" as Android).

## Owner decisions
- **Sign-in only, as on Android** ([play-sign-in-only.md](play-sign-in-only.md)): plans are bought on difai.in; the app shows no sign-up, prices or payment text. The rule keys on `Capacitor.isNativePlatform()`, so it covers iOS with no extra code. If App Review rejects it (guidelines 3.1.1 / 3.1.3), the next step is free sign-up in the app.
- **Email + password only on iOS.** Guideline 4.8 asks for Sign in with Apple next to Google. Every DifAi account has a password (Google sign-up also sets one, "Forgot password" works), so iOS shows no Google: `isIOSApp()` in `lib/google.ts` makes `googleSignInAvailable()` false, and AuthView hides the "or / Google" block.

## iOS-specific
| What | Where |
|---|---|
| Face ID, microphone, speech, camera permission text; light mode; arm64 | `ios/App/App/Info.plist` |
| iPhone only (no iPad screenshots / review) | `TARGETED_DEVICE_FAMILY = 1` in `project.pbxproj` |
| Court Mode SQLCipher on iOS, passphrase in the Keychain | `capacitor.config.ts` `iosIsEncryption`, `iosKeychainPrefix: 'difai'` |
| App updates kept in Library/web (not Documents, the user-facing folder) | `lib/app-update.ts` `appDir()` |
| No native push on iOS yet: the plugin gives an APNs token, the server sends via FCM | `hooks/useNativePush.ts` |
| Icon 1024 px RGB (no alpha), launch screen dark D on white | `Assets.xcassets` |
| Dictation plugin 8.0.0 (7.0.1 had no Swift Package Manager support) | `package.json` (Android gets it too) |

## Server
The iOS WebView runs at `capacitor://localhost` (WKWebView can't serve https), so prod `CORS_ORIGINS` needs `capacitor://localhost` added next to `https://difai.in,https://localhost`. Without it every API call from the iPhone app fails.

## Build and upload (no Mac needed)
`.github/workflows/ios-testflight.yml` on GitHub's macOS runner: newest Xcode (26+ required), `build:mobile`, `cap sync ios`, archive with cloud signing via an App Store Connect API key (Admin role), upload to TestFlight. Push a `release/ios-*` branch to run it. Secrets: `APPLE_TEAM_ID`, `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8`.

## Later
- Push: add a Firebase messaging plugin (FCM token on iOS) + `GoogleService-Info.plist` + APNs key in Firebase, then drop the iOS skip in `useNativePush`.
- App Store Connect: encryption question (SQLCipher = standard encryption), privacy labels, demo account for review, screenshots (6.9" iPhone).
- Test on TestFlight: `crypto.subtle` under `capacitor://` (Court Mode file encryption), Face ID lock, dictation, offline start, self-update.
