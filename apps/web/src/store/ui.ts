import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { switchThemeAnimated } from '@/lib/theme-transition';

export type Lang = 'EN' | 'HI' | 'TA';
export type Theme = 'light' | 'dark';
/** iPhone app (More > Appearance): 'system' follows the phone's setting. */
export type ThemeMode = 'system' | Theme;

export type ToastType = 'sage' | 'cobalt' | 'amber' | 'vermillion';

export interface ToastModel {
  type: ToastType;
  text: string;
  /** Optional action button rendered alongside the toast text — e.g. "Undo". */
  action?: { label: string; onClick: () => void };
  /** Override the default auto-hide duration (ms). Default 4000. */
  durationMs?: number;
}

/**
 * Cap-exceeded modal payload. Pushed by the axios interceptor when the API
 * returns a 429 ai_quota_exceeded or 402 seat_cap_exceeded. Rendered by
 * `<CapExceededModal />` mounted at the app shell.
 */
export interface CapPromptModel {
  /** credits: 402 credits_exhausted (cap = credits left, used = credits needed). */
  kind: 'ai_quota' | 'seat_cap' | 'credits';
  cap: number;
  used: number;
  /** ISO timestamp when the quota resets — only meaningful for ai_quota. */
  resetsAt?: string;
  /** 'Solo' | 'Practice' | 'Firm' | null. Used to render the upgrade CTA. */
  planTier?: string | null;
}

interface UIState {
  lang: Lang;
  theme: Theme;
  /** Only the iPhone app acts on 'system' (lib/ios-ui.ts); picking a theme anywhere sets it. */
  themeMode: ThemeMode;
  cmdK: boolean;
  /**
   * Mobile-only drawer state for the main sidebar. The shell renders the
   * sidebar inline on ≥768px and as a slide-in drawer on smaller screens;
   * this flag controls the drawer's open/closed state.
   */
  sidebarOpen: boolean;
  toast: ToastModel | null;
  capPrompt: CapPromptModel | null;
  /**
   * Set to true on sign-in when the server reports `mustEnrollMfa` (the
   * user's role mandates MFA but no factor is on file). The MfaPromptBanner
   * reads this flag to decide whether to mount; it's cleared back to false
   * when enrolment completes or the session ends.
   *
   * Intentionally NOT persisted - it derives from the live sign-in response,
   * not user preference, so it should reset on every page reload (the next
   * /me + status fetch will refresh the true state).
   */
  forceMfaEnrollment: boolean;
  /**
   * Set by the api client when an admin route answers 403 with
   * mfa_verification_required ('verify': ask for the code from the
   * authenticator app) or mfa_setup_required ('setup': take them to set-up).
   * MfaGateDialog reads it. Not persisted.
   */
  mfaGate: 'verify' | 'setup' | null;
  setMfaGate: (v: 'verify' | 'setup' | null) => void;
  setLang: (l: Lang) => void;
  setTheme: (t: Theme) => void;
  toggleTheme: () => void;
  setThemeMode: (m: ThemeMode) => void;
  /** Follow the system theme without marking it as the user's choice. */
  applySystemTheme: (t: Theme) => void;
  toggleCmdK: (open?: boolean) => void;
  toggleSidebar: (open?: boolean) => void;
  showToast: (toast: ToastModel) => void;
  hideToast: () => void;
  showCapPrompt: (p: CapPromptModel) => void;
  hideCapPrompt: () => void;
  setForceMfaEnrollment: (v: boolean) => void;
}

function applyTheme(theme: Theme): void {
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.style.colorScheme = theme;
}

/** Read the user's OS-level preference. Defaults to light if unknown. */
function systemPreference(): Theme {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export const useUIStore = create<UIState>()(
  persist(
    (set, get) => ({
      lang: 'EN',
      // System-preference is the first-load default. Once the user has
      // toggled, the persist middleware overrides this with their choice.
      theme: systemPreference(),
      themeMode: 'system',
      cmdK: false,
      sidebarOpen: false,
      toast: null,
      capPrompt: null,
      forceMfaEnrollment: false,
      mfaGate: null,
      setMfaGate: (mfaGate) => set({ mfaGate }),
      setLang: (lang) => set({ lang }),
      setForceMfaEnrollment: (forceMfaEnrollment) => set({ forceMfaEnrollment }),
      setTheme: (theme) => {
        if (theme === get().theme) { set({ themeMode: theme }); return; }
        switchThemeAnimated(() => { applyTheme(theme); set({ theme, themeMode: theme }); });
      },
      toggleTheme: () => {
        const next: Theme = get().theme === 'light' ? 'dark' : 'light';
        switchThemeAnimated(() => { applyTheme(next); set({ theme: next, themeMode: next }); });
      },
      setThemeMode: (themeMode) => {
        if (themeMode === 'system') set({ themeMode });
        else get().setTheme(themeMode);
      },
      applySystemTheme: (theme) => {
        if (theme === get().theme) return;
        applyTheme(theme);
        set({ theme });
      },
      toggleCmdK: (open) => set((s) => ({ cmdK: open ?? !s.cmdK })),
      toggleSidebar: (open) => set((s) => ({ sidebarOpen: open ?? !s.sidebarOpen })),
      showToast: (toast) => set({ toast }),
      hideToast: () => set({ toast: null }),
      showCapPrompt: (capPrompt) => set({ capPrompt }),
      hideCapPrompt: () => set({ capPrompt: null }),
    }),
    {
      name: 'lexdraft-ui',
      partialize: (s) => ({ lang: s.lang, theme: s.theme, themeMode: s.themeMode }),
      // v0 had no themeMode. In the iPhone app (build 3 is locked to light)
      // dark could only come from the toggle, so keep dark as a choice and let
      // light follow the system.
      version: 1,
      migrate: (persisted, version) => {
        const s = (persisted ?? {}) as Partial<UIState>;
        if (version < 1 && !s.themeMode) s.themeMode = s.theme === 'dark' ? 'dark' : 'system';
        return s as UIState;
      },
    },
  ),
);

/** Apply persisted preferences to <html> on first load. */
export function hydrateUIAttributes(): void {
  const { theme } = useUIStore.getState();
  applyTheme(theme);
}
