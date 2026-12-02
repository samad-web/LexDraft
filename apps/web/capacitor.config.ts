import type { CapacitorConfig } from '@capacitor/cli';

// The Android app carries its own copy of DifAi (dist/, built with --mode
// mobile) so it opens with no signal in court, and updates itself from the
// live site when online (lib/app-update.ts; owner 2026-12-02, replacing the
// 2026-11-04 live-site shell). It runs at https://localhost: prod CORS allows
// it, and API calls go to the live site (lib/origin.ts).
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
    // Native Google sign-in (Credential Manager). Only Google is bundled, so
    // no Facebook SDK / advertising-id permission ends up in the APK.
    SocialLogin: {
      providers: { google: true, facebook: false, apple: false, twitter: false },
      logLevel: 1,
    },
    // Court Mode saved cases (court-mode-store): SQLite encrypted with
    // SQLCipher; the passphrase is kept by the plugin (Keystore-backed). No
    // fingerprint prompt from the plugin: the app lock already covers that.
    CapacitorSQLite: {
      androidIsEncryption: true,
      androidBiometric: { biometricAuth: false },
    },
  },
};

export default config;
