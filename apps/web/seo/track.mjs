// First-party page views for the static SEO pages (build-docs/features/admin-analytics.md).
// The React app sends its own (src/lib/track.ts, same storage keys), so this
// runs only on render.mjs pages, never in index.html.

/** Sends one page view to /api/t with navigator.sendBeacon (non-blocking).
 *  Same visitor / session ids as the app: localStorage difai-vid, sessionStorage
 *  difai-sid (30 min idle = new session). The first view of a session carries
 *  where it came from: referrer host, utm tags, and only whether fbclid / gclid
 *  were present. Sends nothing under Global Privacy Control / Do Not Track, on
 *  admin pages, or in a browser marked internal (a superadmin signed in there).
 *  Runs as an inline script (TRACK_SNIPPET serialises it), so it must stay
 *  self-contained: no imports, no outer variables. */
export function sendPageView(w) {
  try {
    var n = w.navigator, ls = w.localStorage, ss = w.sessionStorage, loc = w.location;
    if (n.globalPrivacyControl === true || n.doNotTrack === '1' || w.doNotTrack === '1') return;
    if (ls.getItem('difai-track-off') === '1' || /^\/admin(\/|$)/.test(loc.pathname)) return;
    var ID = /^[A-Za-z0-9_-]{8,64}$/;
    var rid = function () {
      return w.crypto && w.crypto.randomUUID ? w.crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
    };
    var vid = ls.getItem('difai-vid');
    if (!vid || !ID.test(vid)) { vid = rid(); ls.setItem('difai-vid', vid); }
    var now = Date.now(), s = null;
    try { s = JSON.parse(ss.getItem('difai-sid') || 'null'); } catch (e) {}
    var fresh = !s || !s.id || !ID.test(s.id) || !(now - s.at < 1800000);
    if (fresh) s = { id: rid() };
    s.at = now;
    ss.setItem('difai-sid', JSON.stringify(s));
    var b = { vid: vid, sid: s.id, type: 'page_view', path: loc.pathname.slice(0, 300), platform: 'web', w: Math.min(20000, Math.round(w.innerWidth || 0)) };
    if (fresh) {
      try {
        var host = new URL(w.document.referrer).hostname.toLowerCase();
        if (host && host !== loc.hostname && !/(^|\.)difai\.in$/.test(host)) b.ref = host.slice(0, 253);
      } catch (e) {}
      var q = new URLSearchParams(loc.search);
      ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'].forEach(function (k) {
        var v = q.get(k);
        if (v) b[k] = v.slice(0, 100);
      });
      if (q.get('fbclid')) b.fbclid = true;
      if (q.get('gclid')) b.gclid = true;
      var rc = q.get('ref');
      if (rc && /^[A-Za-z0-9_-]{1,40}$/.test(rc)) b.refCode = rc;
    }
    var body = JSON.stringify(b);
    var sent = false;
    try { sent = !!(n.sendBeacon && n.sendBeacon('/api/t', new w.Blob([body], { type: 'text/plain' }))); } catch (e) {}
    if (!sent && w.fetch) w.fetch('/api/t', { method: 'POST', body: body, keepalive: true, headers: { 'content-type': 'text/plain' } }).catch(function () {});
  } catch (e) {}
}

export const TRACK_SNIPPET = `(${sendPageView.toString()})(window);`;
