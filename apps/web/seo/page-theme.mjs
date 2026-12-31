// Light / dark for the static pages (guides, formats, sections). They open light for everyone and turn
// dark only when the reader presses the button (owner 2026-12-31: "the blog is fully on dark mode").
// Own storage key: the app saves its theme from the device setting without being asked, so that value
// does not tell us what the reader chose. Both scripts run inline: no imports, no outer variables.

/** In <head>, before anything is drawn, so a dark page never flashes light. */
export function applyPageTheme(w) {
  try {
    if (w.localStorage.getItem('difai-page-theme') === 'dark') {
      w.document.documentElement.setAttribute('data-theme', 'dark');
      w.document.querySelector('meta[name="theme-color"]').content = '#0a0a0a';
    }
  } catch (e) {}
}

/** The button in the header. Hidden until this runs, so it never sits there doing nothing. */
export function wireThemeButton(w) {
  var root = w.document.documentElement, b = w.document.getElementById('theme-btn');
  if (!b) return;
  var name = function () { b.setAttribute('aria-label', root.getAttribute('data-theme') === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'); };
  name();
  b.hidden = false;
  b.addEventListener('click', function () {
    var dark = root.getAttribute('data-theme') !== 'dark';
    if (dark) root.setAttribute('data-theme', 'dark');
    else root.removeAttribute('data-theme');
    w.document.querySelector('meta[name="theme-color"]').content = dark ? '#0a0a0a' : '#fafafa';
    name();
    try { w.localStorage.setItem('difai-page-theme', dark ? 'dark' : 'light'); } catch (e) {}
  });
}

export const THEME_HEAD_SNIPPET = `(${applyPageTheme.toString()})(window);`;
export const THEME_BUTTON_SNIPPET = `(${wireThemeButton.toString()})(window);`;
const icon = (cls, d) => `<svg class="${cls}" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const THEME_BUTTON = `<button type="button" id="theme-btn" class="theme-btn" aria-label="Switch to dark theme" hidden>${icon('moon', '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.8 6.8 0 0 0 10.5 10.5z"/>')}${icon('sun', '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>')}</button>`;
export const THEME_CSS = `:root{--ink:#0a0a0a;--paper:#fafafa;--muted:#555;--line:#ddd;color-scheme:light}
:root[data-theme=dark]{--ink:#fafafa;--paper:#0a0a0a;--muted:#aaa;--line:#333;color-scheme:dark}
.theme-btn{display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;padding:0;border:0;border-radius:8px;background:none;color:inherit;cursor:pointer}
.theme-btn[hidden],.theme-btn .sun,[data-theme=dark] .theme-btn .moon{display:none}
[data-theme=dark] .theme-btn .sun{display:block}
.theme-btn:hover{background:var(--line)}
.theme-btn:focus-visible{outline:3px solid var(--ink);outline-offset:2px}`;
