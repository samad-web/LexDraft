// Microsoft Clarity (owner 2026-12-19). One snippet for the app's index.html
// (vite.config.ts) and every prerendered public page (render.mjs).
//
// Records public pages on difai.in only: never the Android app (served from
// localhost) or local dev. In the app's index.html it runs only on the public
// screens listed in isPublic. On any other screen (the app, admin,
// onboarding, and links with a token in them: invite, e-sign, co-counsel,
// share, survey) it never starts. Moving to one of them inside the page
// stops it for the rest of that visit (src/lib/clarity.ts calls
// difaiClarityRoute on every route change). So client and case text never
// reach Clarity, whatever masking mode is set in its dashboard.
//
// Google Tag Manager (owner 2026-12-22) rides on the same gate: it loads only
// where Clarity does. GTM cannot be unloaded, so a move to a private screen
// sets Google consent to denied for the rest of the visit: Google tags then
// stop using cookies and ad identifiers (they may still send cookieless
// pings with the page address, never page content).

export const CLARITY_PROJECT_ID = 'zvdncmx1o3';
export const GTM_ID = 'GTM-55WKSXFK';

/** Runs as an inline script (CLARITY_SNIPPET serialises it), so it must stay
 *  self-contained: no imports, no outer variables. spa: true in the app's
 *  index.html (only the public screens are recorded), false on the
 *  prerendered pages (all public). */
export function startClarity(w, id, spa, gtmId) {
  var host = w.location.hostname;
  if (host !== 'difai.in' && host !== 'www.difai.in') return;
  function isPublic(path) {
    if (!spa) return true;
    return path === '/' || path === '/signup' || path === '/privacy' || path === '/terms' ||
      path === '/refund-policy' || path === '/contact' ||
      path === '/auth' || path.indexOf('/auth/') === 0 ||
      path === '/legal' || path.indexOf('/legal/') === 0;
  }
  w.difaiClarityRoute = function (path) {
    if (w.difaiClarityOff || isPublic(path)) return;
    w.difaiClarityOff = true;
    // Before the tag has loaded this is queued and replayed right after its start.
    if (typeof w.clarity === 'function') w.clarity('stop');
    if (typeof w.gtag === 'function') {
      w.gtag('consent', 'update', {
        ad_storage: 'denied', analytics_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied',
      });
    }
  };
  if (!isPublic(w.location.pathname)) {
    w.difaiClarityOff = true;
    return;
  }
  (function (c, l, a, r, i, t, y) {
    c[a] = c[a] || function () { (c[a].q = c[a].q || []).push(arguments); };
    t = l.createElement(r); t.async = 1; t.src = 'https://www.clarity.ms/tag/' + i;
    y = l.getElementsByTagName(r)[0]; y.parentNode.insertBefore(t, y);
  })(w, w.document, 'clarity', 'script', id);
  if (gtmId) {
    // The owner's GTM snippet, plus the standard gtm.js start event that
    // GTM's page-view triggers fire on.
    w.dataLayer = w.dataLayer || [];
    w.gtag = w.gtag || function () { w.dataLayer.push(arguments); };
    w.gtag('js', new Date());
    w.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
    var g = w.document.createElement('script'); g.async = true;
    g.src = 'https://www.googletagmanager.com/gtm.js?id=' + gtmId;
    var f = w.document.getElementsByTagName('script')[0]; f.parentNode.insertBefore(g, f);
  }
}

export function claritySnippet(spa) {
  return `(${startClarity.toString()})(window, ${JSON.stringify(CLARITY_PROJECT_ID)}, ${spa ? 'true' : 'false'}, ${JSON.stringify(GTM_ID)});`;
}
