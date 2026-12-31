import type { CapacitorConfig } from '@capacitor/cli';

// The Android and iPhone apps carry their own copy of DifAi (dist/, built
// with --mode mobile) so they open with no signal in court, and update
// themselves from the live site when online (lib/app-update.ts; owner
// 2026-12-02, replacing the 2026-11-04 live-site shell). API calls go to the
// live site (lib/origin.ts). Android runs at https://localhost, iOS at
// capacitor://localhost (WKWebView can't serve https): prod CORS must allow
// both.
const config: CapacitorConfig = {
  appId: 'in.sirahdigital.difai',
  appName: 'DifAi',
  webDir: 'dist',
  backgroundColor: '#ffffff',
  plugins: {
    SystemBars: {
      // The app is locked to a light theme: dark status-bar icons, and the
      // WebView is padded clear of the system bars (no viewport-fit=cover).
      insetsHandling: 'native',
      style: 'LIGHT',
    },
    // Native Google sign-in (Credential Manager on Android, GoogleSignIn on
    // iOS) and, from iOS build 4, Sign in with Apple (system
    // AuthenticationServices, no SDK; the plugin refuses Apple at runtime
    // while this is false). No Facebook SDK / advertising-id permission.
    SocialLogin: {
      providers: { google: true, facebook: false, apple: true, twitter: false },
      logLevel: 1,
    },
    // Court Mode saved cases (court-mode-store): SQLite encrypted with
    // SQLCipher; the passphrase is kept by the plugin (Keystore-backed). No
    // fingerprint prompt from the plugin: the app lock already covers that.
    // iOS (2026-12-26): same SQLCipher database; the passphrase sits in the
    // Keychain under this prefix.
    CapacitorSQLite: {
      androidIsEncryption: true,
      androidBiometric: { biometricAuth: false },
      iosIsEncryption: true,
      iosKeychainPrefix: 'difai',
      iosBiometric: { biometricAuth: false },
    },
    // A notification that arrives while DifAi is open still shows as a
    // banner with sound (iOS hides it otherwise). The server sends no badge
    // number, so 'badge' never leaves a count on the icon (mobile-push.md).
    // iOS keyboard (build >= 6): the WebView shrinks to the space above the
    // keyboard, so sheets and forms stay in view and clear of the clock, and
    // the plugin hides the web-style ^ v Done bar. lib/ios-ui.ts follows its
    // keyboardWillShow / keyboardWillHide window events.
    Keyboard: {
      resize: 'native',
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
  },
};

export default config;
