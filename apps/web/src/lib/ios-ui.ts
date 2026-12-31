// iPhone app look and feel (owner 2026-12-29: "make it iOS friendly"). One
// switch for every iOS-only code path: lib/native.ts puts `ios-app` on <html>
// in the iPhone app (and, in dev builds only, for ?ios-preview=1), so CSS keys
// on html.ios-app and TSX on isIOSUI(). The website and Android never get it.
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { useUIStore } from '@/store/ui';

/** True in the iPhone app (and the dev-only iOS preview). */
export function isIOSUI(): boolean {
  return typeof document !== 'undefined' && document.documentElement.classList.contains('ios-app');
}

export const IOS_PREVIEW_KEY = 'difai-ios-preview';

/**
 * Dev builds only: `?ios-preview=1` turns the iPhone look on in a desktop
 * browser (remembered in localStorage), `?ios-preview=0` turns it off.
 * Callers must also check import.meta.env.DEV; this only reads the inputs.
 */
export function iosPreviewRequested(search: string, storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null): boolean {
  const q = new URLSearchParams(search).get('ios-preview');
  try {
    if (q === '1') storage?.setItem(IOS_PREVIEW_KEY, '1');
    else if (q === '0') storage?.removeItem(IOS_PREVIEW_KEY);
    return q === '1' || (q !== '0' && storage?.getItem(IOS_PREVIEW_KEY) === '1');
  } catch {
    return q === '1';
  }
}

/**
 * The on-screen keyboard is up. WKWebView does not shrink the window for the
 * keyboard (window.innerHeight stays), only the visual viewport, so compare
 * the two. Needs a focused text field too, so a pinch or a toolbar never counts.
 */
export function isKeyboardOpen(layoutHeight: number, visualHeight: number, editableFocused: boolean): boolean {
  return editableFocused && layoutHeight - visualHeight > 150;
}

function editableFocused(): boolean {
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === 'TEXTAREA') return true;
  if (el.tagName !== 'INPUT') return false;
  return !/^(button|checkbox|radio|range|color|file|submit|reset|image|hidden)$/i.test((el as HTMLInputElement).type);
}

/**
 * Is the keyboard up? With the Keyboard plugin (iOS build >= 6) the WebView
 * itself shrinks above the keyboard (resize "native"), so the visual and
 * layout heights match and only the plugin's events can tell; older builds
 * have no plugin and are measured instead.
 */
export function keyboardOpenNow(pluginActive: boolean, pluginOpen: boolean, layoutHeight: number, visualHeight: number, editable: boolean): boolean {
  return pluginActive ? pluginOpen : isKeyboardOpen(layoutHeight, visualHeight, editable);
}

/** Status bar text: white on the dark theme, black on the light one. */
export function statusBarStyleFor(theme: string | null): SystemBarsStyle {
  return theme === 'dark' ? SystemBarsStyle.Dark : SystemBarsStyle.Light;
}

let started = false;

/** iPhone app chrome: keyboard tracking, status bar colour, system appearance. */
export function initIosChrome(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  const root = document.documentElement;

  // Keyboard: hide the tab bar while typing (html.kb-open, globals.css).
  const vv = window.visualViewport;
  if (vv) {
    let lastTop = '';
    let lastHeight = '';
    // Keyboard plugin (capacitor.config "Keyboard"): the WebView resizes above
    // the keyboard and the web-style ^ v Done bar is hidden. It announces the
    // keyboard with window events; builds without it never fire them.
    const pluginActive = Capacitor.isPluginAvailable('Keyboard');
    let pluginOpen = false;
    const track = () => {
      const open = keyboardOpenNow(pluginActive, pluginOpen, window.innerHeight, vv.height, editableFocused());
      root.classList.toggle('kb-open', open);
      // The visible area above the keyboard, so a sheet can sit inside it
      // (ios-app.css, html.ios-app.kb-open .modal-overlay).
      // Written only when they change: visual-viewport scroll events fire
      // continuously while scrolling with the keyboard up.
      const top = `${Math.round(vv.offsetTop)}px`;
      const height = `${Math.round(vv.height)}px`;
      if (top !== lastTop) { lastTop = top; root.style.setProperty('--vv-top', top); }
      if (height !== lastHeight) { lastHeight = height; root.style.setProperty('--vv-height', height); }
    };
    vv.addEventListener('resize', track);
    vv.addEventListener('scroll', track);
    if (pluginActive) {
      window.addEventListener('keyboardWillShow', () => { pluginOpen = true; track(); });
      window.addEventListener('keyboardWillHide', () => { pluginOpen = false; track(); });
      // Never leave the tab bar hidden if a hide event is missed (app sent to the background).
      document.addEventListener('visibilitychange', () => { if (document.hidden) { pluginOpen = false; track(); } });
      // After the WebView has shrunk, bring the field being typed in back into view.
      window.addEventListener('keyboardDidShow', () => {
        track();
        const el = document.activeElement as HTMLElement | null;
        if (el && editableFocused()) el.scrollIntoView?.({ block: 'nearest' });
      });
    }
    document.addEventListener('focusin', () => setTimeout(track, 350));
    document.addEventListener('focusout', () => setTimeout(track, 50));
  }

  // Status bar text follows the app's theme (SystemBars ships inside
  // @capacitor/core, so the installed build 3 already has it natively).
  let last = '';
  const syncBars = () => {
    const theme = root.getAttribute('data-theme');
    if (theme === last) return;
    last = theme ?? '';
    SystemBars.setStyle({ style: statusBarStyleFor(theme) }).catch(() => { /* web / older shell */ });
  };
  syncBars();
  new MutationObserver(syncBars).observe(root, { attributes: true, attributeFilter: ['data-theme'] });

  // Appearance "Automatic" (the default): follow the iPhone's light / dark
  // setting until the advocate picks one under More > Appearance.
  const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
  const follow = () => {
    const s = useUIStore.getState();
    if (s.themeMode === 'system') s.applySystemTheme(mq?.matches ? 'dark' : 'light');
  };
  follow();
  mq?.addEventListener?.('change', follow);
  useUIStore.subscribe((s, prev) => { if (s.themeMode === 'system' && prev.themeMode !== 'system') follow(); });
}
