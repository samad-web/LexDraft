// Where a visitor first came from (features/came-from.md). Kept only in the
// visitor's own browser (localStorage) and sent once, with the sign-up.

export const CAME_FROM_KEY = 'difai-came-from';

/** Saves the first visit once: the host of the site that sent the visitor (no
 *  path), the page they landed on (no query) and any utm_* tags. Runs as an
 *  inline script on every page (CAME_FROM_SNIPPET serialises it), so it must
 *  stay self-contained: no imports, no outer variables. */
export function captureFirstVisit(w) {
  try {
    var key = 'difai-came-from';
    if (w.localStorage.getItem(key)) return;
    var loc = w.location;
    var o = { firstSeen: new Date().toISOString(), landing: loc.pathname.slice(0, 200) };
    try {
      var host = new URL(w.document.referrer).hostname.toLowerCase();
      if (host && host !== loc.hostname && !/(^|\.)difai\.in$/.test(host) && host !== 'difai.sirahdigital.in') o.ref = host.slice(0, 253);
    } catch (e) {}
    var q = new URLSearchParams(loc.search);
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'].forEach(function (k) {
      var v = q.get(k);
      if (v) o[k] = v.slice(0, 100);
    });
    // Only whether an ad click id was there, never its value (admin-analytics.md).
    if (q.get('fbclid')) o.fbclid = true;
    if (q.get('gclid')) o.gclid = true;
    var rc = q.get('ref');
    if (rc && /^[A-Za-z0-9_-]{1,40}$/.test(rc)) o.refCode = rc;
    w.localStorage.setItem(key, JSON.stringify(o));
  } catch (e) {}
}

export const CAME_FROM_SNIPPET = `(${captureFirstVisit.toString()})(window);`;
