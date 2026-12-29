/* DifAi iPhone QA walk-through (simulator only, never shipped; inject.py adds it).
 *
 * - Visits every screen of the iPhone app in a fixed order and asks drive.py
 *   (http://127.0.0.1:8765, on the Mac running the simulator) for one real
 *   simulator screenshot per screen, after network idle and no spinner.
 * - READ-ONLY: every write to the DifAi API (POST/PUT/PATCH/DELETE) is
 *   blocked here and answered locally with {} (only the sign-in itself goes
 *   out). Taps never touch Save/Submit/Delete/Send/Generate buttons.
 * - Every JS error, unhandled rejection, console.error and HTTP >= 400 is
 *   printed as one "QA-LOG ..." line (console + drive.py). Paths only: no
 *   query strings, bodies, tokens; e-mail addresses and long numbers masked.
 */
(function () {
  if (window.__qaHelper) return;
  window.__qaHelper = 1;
  var EMAIL = __EMAIL__, PASSWORD = __PASSWORD__;
  var HOST = 'http://127.0.0.1:8765';
  var origFetch = window.fetch.bind(window);
  var screenName = 'boot';
  var reqs = {}, reqSeq = 0, lastNet = Date.now();
  function reqStart() { var id = ++reqSeq; reqs[id] = Date.now(); return id; }
  function reqEnd(id) { delete reqs[id]; lastNet = Date.now(); }
  // Requests open for over 10 s (long polls, streams) don't hold up a screenshot.
  function inflightNow() { var n = 0, t = Date.now(); for (var k in reqs) if (t - reqs[k] < 10000) n++; return n; }
  var channel = true; // drive.py reachable
  var shotNo = 0;
  var CFG = { phase: 'full', start: 0, tag: 'x' };
  // Ask drive.py which pass this is BEFORE the app's own code starts (a
  // synchronous request; this script runs first), because the app lock must
  // be set up now: the walk passes turn it off on this test phone (the
  // passcode sheet would cover every screen); the 'lock' pass turns it on.
  var syncCfg = null;
  try {
    var sx = new XMLHttpRequest();
    sx.open('GET', HOST + '/config', false);
    sx.send(null);
    if (sx.status === 200) syncCfg = JSON.parse(sx.responseText);
  } catch (e) { /* no drive.py: walk with defaults */ }
  try {
    if (syncCfg && syncCfg.phase === 'lock') localStorage.removeItem('difai-app-lock');
    else localStorage.setItem('difai-app-lock', 'off');
  } catch (e) { /* */ }

  // ---------------------------------------------------------------- logging
  function mask(s) {
    return String(s)
      .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]')
      .replace(/\b\d{7,}\b/g, '[num]')
      .replace(/(bearer|token|password|authorization)[=: ]+\S+/gi, '$1=[x]')
      .replace(/\s+/g, ' ')
      .slice(0, 400);
  }
  function send(path) {
    if (!channel) return Promise.resolve(null);
    return origFetch(HOST + path, { cache: 'no-store' }).then(function (r) { return r.json(); }).catch(function () { return null; });
  }
  function qlog(kind, msg) {
    var line = 'QA-LOG ' + kind + ' [' + screenName + '] ' + mask(msg);
    try { console.log(line); } catch (e) { /* */ }
    send('/log?l=' + encodeURIComponent(line));
  }
  window.addEventListener('error', function (e) {
    if (e && e.target && e.target !== window && (e.target.src || e.target.href)) {
      qlog('RESOURCE', (e.target.tagName || '') + ' ' + pathOf(e.target.src || e.target.href));
      return;
    }
    qlog('JSERROR', (e.message || 'error') + ' @ ' + pathOf(e.filename || '') + ':' + (e.lineno || 0) + ':' + (e.colno || 0));
  }, true);
  window.addEventListener('unhandledrejection', function (e) {
    var r = e.reason;
    qlog('REJECTION', r && (r.stack || r.message) ? String(r.message || '') + ' | ' + String(r.stack || '').split('\n').slice(0, 2).join(' / ') : String(r));
  });
  var origErr = console.error;
  console.error = function () {
    try {
      qlog('CONSOLE', Array.prototype.map.call(arguments, function (a) {
        if (a instanceof Error) return a.message + ' ' + String(a.stack || '').split('\n')[1];
        if (typeof a === 'object') { try { return JSON.stringify(a).slice(0, 150); } catch (x) { return String(a); } }
        return String(a);
      }).join(' '));
    } catch (x) { /* */ }
    return origErr.apply(console, arguments);
  };

  // ---------------------------------------------------------------- network
  function pathOf(u) {
    try { var x = new URL(u, location.href); return (x.host === location.host ? '' : x.host) + x.pathname; } catch (e) { return String(u).split('?')[0]; }
  }
  function isWrite(m, u) {
    m = String(m || 'GET').toUpperCase();
    if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return false;
    var x;
    try { x = new URL(u, location.href); } catch (e) { return true; }
    if (x.hostname === '127.0.0.1') return false;
    if (!/(^|\.)difai\.in$/.test(x.hostname) && x.host !== location.host) return false;
    if (/\/api\/auth\/sign-in$/.test(x.pathname) && signingIn) return false;
    return true;
  }
  var signingIn = false;
  window.fetch = function (input, init) {
    var u = typeof input === 'string' ? input : (input && input.url) || String(input);
    var m = (init && init.method) || (input && input.method) || 'GET';
    if (isWrite(m, u)) {
      qlog('BLOCKED', String(m).toUpperCase() + ' ' + pathOf(u));
      return Promise.resolve(new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }));
    }
    if (String(u).indexOf(HOST) === 0) return origFetch(input, init);
    var rid = reqStart();
    return origFetch(input, init).then(function (r) {
      reqEnd(rid);
      if (r.status >= 400) qlog('HTTP', String(m).toUpperCase() + ' ' + pathOf(u) + ' ' + r.status);
      return r;
    }, function (err) {
      reqEnd(rid);
      if (!(err && err.name === 'AbortError')) qlog('NETFAIL', String(m).toUpperCase() + ' ' + pathOf(u) + ' ' + (err && err.message));
      throw err;
    });
  };
  var XO = XMLHttpRequest.prototype.open, XS = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u) {
    this.__qa = { m: String(m || 'GET').toUpperCase(), u: String(u) };
    return XO.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function () {
    var x = this, q = x.__qa || { m: 'GET', u: '' };
    if (isWrite(q.m, q.u)) {
      qlog('BLOCKED', q.m + ' ' + pathOf(q.u));
      setTimeout(function () {
        try {
          var def = function (k, v) { Object.defineProperty(x, k, { value: v, configurable: true }); };
          def('readyState', 4); def('status', 200); def('statusText', 'OK');
          def('responseText', '{}'); def('response', '{}'); def('responseURL', q.u);
          x.getAllResponseHeaders = function () { return 'content-type: application/json\r\n'; };
          x.getResponseHeader = function (h) { return /content-type/i.test(h) ? 'application/json' : null; };
          x.dispatchEvent(new Event('readystatechange'));
          x.dispatchEvent(new Event('load'));
          x.dispatchEvent(new Event('loadend'));
        } catch (e) { qlog('NOTE', 'fake xhr failed ' + e); }
      }, 30);
      return undefined;
    }
    var rid = reqStart();
    var done = false;
    x.addEventListener('loadend', function () {
      if (done) return; done = true;
      reqEnd(rid);
      if (x.status >= 400) qlog('HTTP', q.m + ' ' + pathOf(q.u) + ' ' + x.status);
      else if (x.status === 0) qlog('NETFAIL', q.m + ' ' + pathOf(q.u) + ' status 0');
    });
    return XS.apply(this, arguments);
  };

  // ---------------------------------------------------------------- helpers
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function vis(e) {
    if (!e || !e.getBoundingClientRect) return false;
    var r = e.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    var s = getComputedStyle(e);
    return s.visibility !== 'hidden' && s.display !== 'none' && parseFloat(s.opacity || '1') > 0.05;
  }
  function all(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }
  function txt(e) { return ((e && (e.innerText || e.textContent)) || '').replace(/\s+/g, ' ').trim(); }
  function byText(sel, re) { return all(sel).filter(function (e) { return re.test(txt(e)) && vis(e); }); }
  function byLabel(sel, re) { return all(sel).filter(function (e) { return re.test(e.getAttribute('aria-label') || '') && vis(e); }); }
  // Never tap anything that writes. Openers are allowed by name only.
  var DENY = /^(save|submit|delete|send|generate|create|confirm|remove|archive|mark all|sign out|yes|update|upload|share|download|draft it|pay|buy|upgrade|subscribe|agree|accept|link|sync|import|export|request|invite|approve|reject|dismiss)/i;
  function tap(el, allow) {
    if (!el) return false;
    var t = txt(el) || el.getAttribute('aria-label') || '';
    if (DENY.test(t) && !(allow && allow.test(t))) { qlog('NOTE', 'refused to tap "' + t.slice(0, 40) + '"'); return false; }
    el.click();
    return true;
  }
  function nav(path, replace) {
    screenName = path;
    var st = history.state || {};
    var idx = (typeof st.idx === 'number' ? st.idx : 0) + (replace ? 0 : 1);
    var ns = { usr: null, key: Math.random().toString(36).slice(2, 10), idx: idx };
    if (replace) history.replaceState(ns, '', path); else history.pushState(ns, '', path);
    window.dispatchEvent(new PopStateEvent('popstate', { state: ns }));
  }
  var BUSY = '.page-loader, .lex-spinner, .tr-spinner, .skeleton, .fm-loading, .cs-loading-hero, .db-shimmer, .ct-loading-row, .lex-loading-overlay, [aria-busy="true"]';
  function busyEl() { return all(BUSY).filter(vis)[0] || null; }
  async function settle(maxMs) {
    var t0 = Date.now();
    await sleep(700);
    var quietSince = 0;
    while (Date.now() - t0 < maxMs) {
      var idle = inflightNow() === 0 && Date.now() - lastNet > 600 && !busyEl();
      if (idle) { if (!quietSince) quietSince = Date.now(); if (Date.now() - quietSince > 500) return true; }
      else quietSince = 0;
      await sleep(150);
    }
    var b = busyEl();
    qlog('STUCK', 'not idle after ' + maxMs + 'ms: inflight=' + inflightNow() + ' busy=' + (b ? (b.className || b.tagName) : 'none'));
    return false;
  }
  async function waitFor(fn, ms) {
    var t0 = Date.now();
    while (Date.now() - t0 < ms) { try { var v = fn(); if (v) return v; } catch (e) { /* */ } await sleep(200); }
    return null;
  }
  function scroller() {
    var m = document.getElementById('main-content');
    if (m && m.scrollHeight > m.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(m).overflowY)) return m;
    return document.scrollingElement || document.documentElement;
  }

  // ------------------------------------------------------------- page checks
  var TEXT_RULES = [
    ['CTA', /\b(upgrade|buy now|buy credits|purchase|subscribe|pricing|choose a plan|pick a plan|start (your )?(free )?trial|free trial|sign up|create (an )?account|top up|recharge|per month|\/ ?month|\/mo\b|₹ ?\d[\d,]*(\.\d+)? ?(\/|per) ?(mo|month|yr|year))/i],
    ['SOON', /\b(coming soon|soon)\b/i],
    ['ERRTEXT', /(something went wrong|went wrong|failed to|error:|\berror\b|could not|couldn't|unable to|\bundefined\b|\bNaN\b|\[object object\]|\bnull\b|invalid date|not found|unauthori[sz]ed|forbidden|try again)/i],
    ['WEBTALK', /(add to home screen|tap share|download the app|open in browser|on difai\.in|visit difai|website)/i],
  ];
  function context(text, re) {
    var m = re.exec(text); if (!m) return '';
    return text.slice(Math.max(0, m.index - 50), m.index + m[0].length + 50);
  }
  function selOf(e) {
    var c = (typeof e.className === 'string' ? e.className : '').trim().split(/\s+/).slice(0, 2).join('.');
    return e.tagName.toLowerCase() + (c ? '.' + c : '');
  }
  function clippedAncestor(e) {
    for (var p = e.parentElement; p && p !== document.body; p = p.parentElement) {
      var ox = getComputedStyle(p).overflowX;
      if (ox === 'auto' || ox === 'scroll' || ox === 'hidden' || ox === 'clip') return true;
    }
    return false;
  }
  function checks(where) {
    try {
      var W = document.documentElement.clientWidth;
      var nb = document.querySelector('.ios-navbar-title');
      var h1 = document.querySelector('#main-content h1, [data-large-title]') || document.querySelector('h1');
      qlog('SCREEN', where + ' path=' + location.pathname + location.search + ' navTitle="' + txt(nb) + '" h1="' + txt(h1).slice(0, 60) + '" scrollH=' + scroller().scrollHeight + ' vh=' + innerHeight);
      if (document.documentElement.scrollWidth > W + 1 || document.body.scrollWidth > W + 1) {
        var off = all('body *').filter(function (e) { var r = e.getBoundingClientRect(); return r.width > 0 && r.right > W + 1 && vis(e) && !clippedAncestor(e); }).slice(0, 4);
        qlog('OVERFLOW', 'page scrollWidth=' + document.documentElement.scrollWidth + ' > ' + W + ' : ' + off.map(function (e) { return selOf(e) + '("' + txt(e).slice(0, 30) + '" right=' + Math.round(e.getBoundingClientRect().right) + ')'; }).join(', '));
      }
      var body = document.body.innerText || '';
      TEXT_RULES.forEach(function (r) { var c = context(body, r[1]); if (c) qlog('TEXT-' + r[0], c); });
      all('img').forEach(function (i) { if (vis(i) && i.complete && i.naturalWidth === 0) qlog('IMG', 'broken ' + pathOf(i.currentSrc || i.src)); });
      // Text cut off with an ellipsis or by overflow:hidden.
      var cut = all('#main-content *, .ios-navbar *, .mobile-nav *, [role="dialog"] *').filter(function (e) {
        if (!vis(e) || e.children.length > 0 || /sr-only/.test(e.className)) return false;
        var s = getComputedStyle(e);
        return (e.scrollWidth > e.clientWidth + 1 && (s.overflowX === 'hidden' || s.textOverflow === 'ellipsis')) ||
               (e.scrollHeight > e.clientHeight + 2 && s.overflowY === 'hidden' && e.clientHeight > 0);
      }).slice(0, 6);
      if (cut.length) qlog('TRUNC', cut.map(function (e) { return selOf(e) + '"' + txt(e).slice(0, 40) + '"'; }).join(' | '));
      // Text smaller than 11px (unreadable on a phone).
      var tiny = all('#main-content *').filter(function (e) {
        return e.children.length === 0 && txt(e).length > 1 && vis(e) && parseFloat(getComputedStyle(e).fontSize) < 11;
      }).slice(0, 4);
      if (tiny.length) qlog('TINYTEXT', tiny.map(function (e) { return selOf(e) + ' ' + getComputedStyle(e).fontSize + ' "' + txt(e).slice(0, 25) + '"'; }).join(' | '));
    } catch (e) { qlog('NOTE', 'checks failed ' + e); }
  }
  function bottomChecks() {
    try {
      var bar = document.querySelector('.mobile-nav');
      if (!bar || !vis(bar)) return;
      var top = bar.getBoundingClientRect().top;
      var m = document.getElementById('main-content');
      var kids = m ? all('#main-content *').filter(function (e) { return e.children.length === 0 && txt(e) && vis(e); }) : [];
      var last = kids[kids.length - 1];
      if (last && last.getBoundingClientRect().bottom > top + 1) qlog('UNDER-TABBAR', '"' + txt(last).slice(0, 40) + '" bottom=' + Math.round(last.getBoundingClientRect().bottom) + ' tabbarTop=' + Math.round(top));
    } catch (e) { /* */ }
  }

  // ------------------------------------------------------------ screenshots
  function slug(s) { return String(s).replace(/^\//, '').replace(/[?=&/]+/g, '-').replace(/[^\w-]/g, '').slice(0, 50) || 'root'; }
  async function shot(name, opts) {
    opts = opts || {};
    shotNo++;
    var file = (shotNo < 10 ? '0' : '') + shotNo + '-' + slug(name);
    screenName = file;
    if (!opts.noSettle) await settle(opts.max || 15000);
    try { if (document.fonts && document.fonts.status !== 'loaded') await Promise.race([document.fonts.ready, sleep(3000)]); } catch (e) { /* */ }
    await sleep(350);
    checks(file);
    await snap(file);
    if (opts.bottom !== false) {
      var sc = scroller();
      if (sc.scrollHeight > sc.clientHeight * 1.25 + 40) {
        sc.scrollTo(0, sc.scrollHeight); window.scrollTo(0, document.documentElement.scrollHeight);
        await sleep(900);
        await settle(6000);
        bottomChecks();
        await snap(file + '-bottom');
        sc.scrollTo(0, 0); window.scrollTo(0, 0);
        await sleep(300);
      }
    }
    return file;
  }
  async function snap(file) {
    var r = channel ? await Promise.race([send('/shot?name=' + encodeURIComponent(file)), sleep(30000).then(function () { return null; })]) : null;
    if (!r || !r.ok) {
      if (channel) { channel = false; console.log('QA-LOG NOTE drive.py channel lost; falling back to log-timed screenshots'); }
      console.log('QA-LOG SHOT ' + file);
      await sleep(4500);
    }
  }
  async function native(q) {
    var r = await Promise.race([send('/native?' + q), sleep(40000).then(function () { return null; })]);
    return r || { ok: false, err: 'no channel' };
  }
  function closeOverlay() {
    var ev = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true });
    (document.activeElement || document).dispatchEvent(ev);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
  }
  async function closeDialog() {
    closeOverlay();
    await sleep(700);
    var dlg = all('[role="dialog"], [role="alertdialog"], .modal-shell').filter(vis)[0];
    if (!dlg) return true;
    var b = byText('[role="dialog"] button, [role="alertdialog"] button, .modal-shell button', /^(cancel|close|not now|back|keep|no)$/i)[0] ||
            byLabel('[role="dialog"] button, .modal-shell button', /^close/i)[0];
    if (b) { b.click(); await sleep(700); }
    dlg = all('[role="dialog"], [role="alertdialog"], .modal-shell').filter(vis)[0];
    if (dlg) { var ov = document.querySelector('.modal-overlay'); if (ov) ov.click(); await sleep(700); }
    dlg = all('[role="dialog"], [role="alertdialog"], .modal-shell').filter(vis)[0];
    if (dlg) qlog('NOTE', 'dialog would not close');
    return !dlg;
  }
  async function visit(path, name, opts) {
    nav(path);
    return shot(name || path, opts);
  }
  function tabButton(label) { return all('.mobile-nav-item').filter(function (b) { return (b.getAttribute('aria-label') || '') === label; })[0]; }
  // A real finger tap through the simulator (AXe / idb), else a JS click.
  async function realTab(label, expect) {
    screenName = 'tab-' + label;
    var b = tabButton(label);
    if (b) {
      var r = b.getBoundingClientRect();
      var hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!hit || !(b === hit || b.contains(hit))) qlog('HITTEST', 'tab ' + label + ' covered by ' + (hit ? selOf(hit) : 'nothing'));
    } else qlog('NOTE', 'no tab button ' + label);
    var geo = '';
    if (b) { var rr = b.getBoundingClientRect(); geo = '&cx=' + Math.round(rr.left + rr.width / 2) + '&cy=' + Math.round(rr.top + rr.height / 2) + '&iw=' + innerWidth + '&ih=' + innerHeight + '&sw=' + screen.width + '&sh=' + screen.height; }
    var res = await native('do=tap&label=' + encodeURIComponent(label) + geo);
    var ok = await waitFor(function () { return expect.test(location.pathname); }, 6000);
    qlog('REALTAP', label + ' via ' + (res.how || 'none') + ' -> ' + location.pathname + (ok ? ' PASS' : ' (no route change)') + (res.err ? ' err=' + res.err : ''));
    if (!ok && b) { b.click(); await waitFor(function () { return expect.test(location.pathname); }, 4000); qlog('NOTE', 'tab ' + label + ' by JS click -> ' + location.pathname); }
  }

  // ------------------------------------------------------------------ steps
  var caseId = null, didSignIn = false;
  var PRE = [
    async function () { await waitFor(function () { return byText('button', /^sign in$/i)[0]; }, 30000); await shot('welcome'); },
    async function () { tap(byText('button, a', /^sign in$/i)[0], /^sign in$/i); await waitFor(function () { return document.querySelector('input[type=password]'); }, 15000); await shot('auth-signin'); },
    async function () {
      var f = byText('button', /^forgot password\?$/i)[0];
      if (f) { f.click(); await sleep(800); await shot('auth-forgot-password'); var b = byText('button', /^back to sign in$/i)[0]; if (b) b.click(); else nav('/auth'); await sleep(800); }
      else qlog('NOTE', 'no Forgot password button');
    },
    async function () { await visit('/privacy', 'privacy'); },
    async function () { await visit('/terms', 'terms'); },
    async function () { await visit('/delete-account', 'delete-account'); },
    async function () { await visit('/contact', 'contact'); nav('/auth'); await sleep(1500); },
  ];
  var SIGNIN = [
    async function () {
      screenName = 'sign-in';
      if (!document.querySelector('input[type=password]')) { nav('/auth'); await waitFor(function () { return document.querySelector('input[type=password]'); }, 15000); }
      var email = document.querySelector('input[type=email], input[autocomplete=username], input[name=email]') || document.querySelector('input:not([type=password])');
      var pw = document.querySelector('input[type=password]');
      var setVal = function (el, v) {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      if (email) setVal(email, EMAIL);
      if (pw) setVal(pw, PASSWORD);
      await sleep(500);
      signingIn = true;
      var b = byText('form button, button[type=submit]', /^sign in$/i)[0];
      if (b) b.click(); else qlog('NOTE', 'no Sign in submit button');
      var ok = await waitFor(function () { return location.pathname.indexOf('/app') === 0; }, 40000);
      signingIn = false;
      didSignIn = !!ok;
      qlog('NOTE', 'sign-in ' + (ok ? 'ok' : 'did not reach /app (at ' + location.pathname + ')'));
      if (pw) setVal(pw, '');
    },
  ];
  var MAIN = [
    // Home + product tour (first sign-in on this phone only).
    async function () {
      screenName = 'dashboard';
      await waitFor(function () { return location.pathname.indexOf('/app') === 0; }, 30000);
      await settle(15000);
      var skip = await waitFor(function () { return byText('button', /^skip tour$/i)[0]; }, 4000);
      if (skip) { await shot('product-tour', { bottom: false }); skip.click(); await sleep(800); }
      if (location.pathname !== '/app/dashboard') nav('/app/dashboard', true);
      await shot('app-dashboard');
    },
    // Tab bar with real taps.
    async function () {
      await realTab('Hearings', /^\/app\/causelist/);
      if (didSignIn) {
        // By design the system push prompt comes on the second page after
        // signing in (useNativePush). Record it, then answer "Don't Allow"
        // with a real tap (no device token goes to the live server).
        await sleep(4000);
        await shot('system-push-prompt', { noSettle: true, bottom: false });
        var r = await native('do=dismissalert&sw=' + screen.width + '&sh=' + screen.height);
        qlog('NOTE', 'push prompt answered: ' + JSON.stringify(r));
        await sleep(2000);
        if (!/^\/app\/causelist/.test(location.pathname)) nav('/app/causelist', true);
      }
      await shot('app-causelist-tab');
    },
    async function () { await visit('/app/calendar'); },
    async function () { await visit('/app/diary'); },
    async function () { await realTab('Draft', /^\/app\/draft/); await shot('app-draft-tab'); },
    async function () { await realTab('Cases', /^\/app\/cases$/); await shot('app-cases-tab'); },
    async function () { await realTab('More', /^\/app\/more/); await shot('app-more-tab');
      qlog('MORE-ITEMS', all('.ios-more .ios-section').map(function (s) { return txt(s.querySelector('.ios-group-title')) + ': ' + all('.ios-row-label', s).length; }).join(' | '));
      qlog('MORE-ITEMS', all('.ios-more .ios-row-label').map(txt).join(', '));
    },
    async function () { await realTab('Home', /^\/app\/dashboard/); },
    // Search + notifications + modals.
    async function () {
      var s = byLabel('.ios-navbar button', /^search$/i)[0];
      if (!s) { qlog('NOTE', 'no Search button'); return; }
      s.click(); await sleep(900); await shot('search-open', { bottom: false });
      var inp = document.getElementById('cmdk-input') || all('[role="dialog"] input').filter(vis)[0];
      if (inp) {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(inp, 'ABC');
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        await sleep(1500); await shot('search-results-ABC', { bottom: false });
      }
      await closeDialog();
    },
    async function () {
      var b = byLabel('.ios-navbar button', /^notifications/i)[0];
      if (!b) { qlog('NOTE', 'no bell'); return; }
      b.click(); await sleep(1200); await shot('notifications-sheet', { bottom: false });
      closeOverlay(); await sleep(600);
      if (all('[aria-label="Notifications"][role="dialog"]').filter(vis)[0]) { b.click(); await sleep(600); }
    },
    async function () {
      nav('/app/dashboard', true); await settle(10000);
      var b = byText('button', /^add hearing$/i)[0];
      if (!b) { qlog('NOTE', 'no Add hearing button on Home'); return; }
      tap(b, /^add hearing$/i); await sleep(1200); await shot('modal-add-hearing', { bottom: false }); await closeDialog();
    },
    async function () {
      var b = byText('button', /^new matter$/i)[0];
      if (b) { tap(b, /^new matter$/i); await sleep(1200); await shot('modal-new-matter-home', { bottom: false }); await closeDialog(); }
    },
    async function () {
      nav('/app/cases', true); await settle(10000);
      var b = byLabel('.ios-navbar button', /^new case$/i)[0];
      if (!b) { qlog('NOTE', 'no + New case in nav bar'); return; }
      b.click(); await sleep(1200); await shot('modal-new-case', { bottom: false }); await closeDialog();
    },
    // A case and its tabs, then a real swipe back.
    async function () {
      nav('/app/cases'); await settle(12000);
      var a = document.querySelector('#main-content a[href*="/app/cases/"]') ||
              byText('#main-content a, #main-content button, #main-content [role="button"], #main-content [role="link"], #main-content h3, #main-content strong, #main-content em', /^ABC v\. XYZ/)[0] ||
              all('#main-content [role="button"], #main-content .cs-card, #main-content li').filter(vis)[0];
      if (a) a.click();
      var ok = await waitFor(function () { return /^\/app\/cases\/[^/]+$/.test(location.pathname); }, 10000);
      if (!ok) { qlog('NOTE', 'could not open a case'); return; }
      caseId = location.pathname.split('/')[3];
      await shot('case-overview');
    },
    async function () {
      if (!caseId) return;
      var tabs = [['cocounsel', 'Co-Counsel'], ['ecourts', 'eCourts'], ['hearings', 'Hearings'], ['documents', 'Documents'], ['filings', 'Filings'], ['work', 'Tasks'], ['billing', 'Billing'], ['intelligence', 'AI insights'], ['discussion', 'Team chat']];
      var shown = all('#main-content button, #main-content [role="tab"]').map(function (b) { return txt(b).replace(/\s*\d+$/, ''); });
      qlog('CASE-TABS', shown.filter(function (t) { return tabs.some(function (x) { return x[1] === t; }) || t === 'Overview'; }).join(', '));
      for (var i = 0; i < tabs.length; i++) {
        if (shown.indexOf(tabs[i][1]) < 0) { qlog('NOTE', 'case tab hidden for this account: ' + tabs[i][1]); continue; }
        await visit('/app/cases/' + caseId + '?tab=' + tabs[i][0], 'case-tab-' + tabs[i][0]);
      }
    },
    async function () {
      if (!caseId) return;
      // WebKit skips history entries made without a user gesture, so reach
      // the case with real taps: Cases tab, then the case row.
      nav('/app/dashboard', true); await settle(8000);
      await realTab('Cases', /^\/app\/cases$/); await settle(10000);
      screenName = 'swipe-back';
      var row = byText('#main-content em, #main-content strong, #main-content h3, #main-content span', /^ABC v\. XYZ$/)[0];
      if (!row) { qlog('NOTE', 'swipe test: no ABC v. XYZ row'); return; }
      var rr = row.getBoundingClientRect();
      var t = await native('do=tap&label=&cx=' + Math.round(rr.left + rr.width / 2) + '&cy=' + Math.round(rr.top + rr.height / 2) + '&iw=' + innerWidth + '&ih=' + innerHeight + '&sw=' + screen.width + '&sh=' + screen.height);
      var opened = await waitFor(function () { return /^\/app\/cases\/[^/]+$/.test(location.pathname); }, 8000);
      qlog('REALTAP', 'case row via ' + (t.how || 'none') + ' -> ' + location.pathname + (opened ? ' PASS' : ' (no route change)'));
      if (!opened) return;
      await settle(10000);
      var before = location.pathname + location.search;
      var geo = '&iw=' + innerWidth + '&ih=' + innerHeight + '&sw=' + screen.width + '&sh=' + screen.height;
      var res = await native('do=swipeback' + geo);
      var ok = await waitFor(function () { return location.pathname + location.search !== before; }, 5000);
      if (!ok) { res = await native('do=swipeback&mode=preset' + geo); ok = await waitFor(function () { return location.pathname + location.search !== before; }, 5000); }
      if (!ok) { res = await native('do=swipeback&mode=slow' + geo); ok = await waitFor(function () { return location.pathname + location.search !== before; }, 5000); }
      qlog('REALSWIPE', 'edge swipe via ' + (res.how || 'none') + ': ' + before + ' -> ' + location.pathname + location.search + (ok ? ' PASS' : ' (no change)') + (res.err ? ' err=' + res.err : ''));
      await shot('after-swipe-back', { bottom: false });
    },
    async function () {
      if (!caseId) return;
      nav('/app/cases/' + caseId); await settle(12000);
      var b = byText('#main-content button', /^add hearing date$/i)[0];
      if (b) { tap(b, /^add hearing date$/i); await sleep(1200); await shot('modal-case-add-hearing', { bottom: false }); await closeDialog(); }
      var e = byText('#main-content button', /^edit details$/i)[0];
      if (e) { e.click(); await sleep(1200); await shot('modal-case-edit', { bottom: false }); await closeDialog(); }
      var m = byText('#main-content button', /^more actions/i)[0];
      if (m) { m.click(); await sleep(900); await shot('case-more-actions-menu', { bottom: false }); closeOverlay(); document.body.click(); await sleep(500); }
    },
    async function () {
      await visit('/app/clients');
      var a = all('#main-content .cm-name-btn, #main-content a[href*="/app/clients/"]').filter(vis)[0];
      if (a) { a.click(); if (await waitFor(function () { return /^\/app\/clients\/[^/]+$/.test(location.pathname); }, 8000)) await shot('client-detail'); else qlog('NOTE', 'could not open a client'); }
    },
  ];
  // Every More item / sidebar route, then sub-tabs, then error states.
  var ROUTES = [
    '/app/team-chat', '/app/court', '/app/court/acts', '/app/ecourts', '/app/efiling', '/app/land-records',
    '/app/leads', '/app/co-counsel', '/app/tasks', '/app/limitation',
    '/app/documents', '/app/physical-docs', '/app/archive',
    '/app/clauses', '/app/formats', '/app/review', '/app/review-queue', '/app/matter-intel', '/app/title-reports', '/app/mock-arguments',
    '/app/research', '/app/research?mode=corpus', '/app/sanhita', '/app/calculators', '/app/calculators?tab=stamp-duty',
    '/app/invoices', '/app/expenses',
    '/app/firm', '/app/coverage', '/app/members', '/app/manage', '/app/manage?tab=roles', '/app/manage?tab=groups', '/app/manage?tab=invitations', '/app/manage?tab=audit',
    '/app/analytics', '/app/practice-analytics', '/app/practice-analytics?tab=profitability', '/app/engagement',
    '/app/billing', '/app/settings', '/app/settings?tab=letterhead', '/app/settings?tab=privacy',
    '/app/stamp', '/app/this-page-does-not-exist',
  ];
  ROUTES.forEach(function (r) { MAIN.push(async function () { await visit(r); }); });
  MAIN.push(async function () {
    // Court Mode saved case, co-counsel matter: open the first if any.
    nav('/app/court'); await settle(10000);
    var a = document.querySelector('#main-content a[href^="/app/court/"]:not([href$="/acts"])');
    if (a) { a.click(); await sleep(1500); await shot('court-case'); } else qlog('NOTE', 'no saved Court Mode case to open');
    nav('/app/co-counsel'); await settle(10000);
    var c = document.querySelector('#main-content a[href^="/app/co-counsel/"]');
    if (c) { c.click(); await sleep(1500); await shot('co-counsel-case'); } else qlog('NOTE', 'no co-counsel matter to open');
  });
  MAIN.push(async function () {
    // Sign out: open the confirm, then Cancel (never confirm).
    nav('/app/more', true); await settle(10000);
    var b = byText('.ios-more button', /^sign out$/i)[0];
    if (!b) { qlog('NOTE', 'no Sign Out row'); return; }
    b.click(); await sleep(1000);
    await shot('signout-confirm', { bottom: false });
    var c = byText('[role="dialog"] button, [role="alertdialog"] button, .modal-shell button', /^cancel$/i)[0];
    if (c) c.click(); else await closeDialog();
    await sleep(800);
    nav('/app/dashboard', true); await settle(8000);
  });

  // ------------------------------------------------------------------- run
  async function run() {
    var cfg = syncCfg || await Promise.race([send('/config'), sleep(8000).then(function () { return null; })]);
    if (cfg) CFG = cfg; else { channel = false; console.log('QA-LOG NOTE no drive.py channel; running the full walk with log-timed screenshots'); }
    shotNo = CFG.shotNo || 0;
    await waitFor(function () { return document.querySelector('#root *, #app *, body > div *'); }, 30000);
    await sleep(1500);
    var signedIn = location.pathname.indexOf('/app') === 0;
    var guard = function (fn) { return async function () { if (location.pathname.indexOf('/app') === 0) return; await fn(); }; };
    var steps = PRE.map(guard);
    if (CFG.phase === 'lock') steps = [async function () {
      screenName = 'app-lock';
      await sleep(12000);
      await shot('app-lock', { noSettle: true, bottom: false });
      await sleep(4000);
      await shot('app-lock-later', { noSettle: true, bottom: false });
    }];
    else if (CFG.phase !== 'pre') steps = steps.concat(SIGNIN.map(guard), MAIN);
    qlog('NOTE', 'walk start tag=' + CFG.tag + ' phase=' + CFG.phase + ' signedIn=' + signedIn + ' steps=' + steps.length + ' from=' + (CFG.start || 0) + ' ua=' + navigator.userAgent.replace(/\(.*?\)/, '').slice(0, 60) + ' viewport=' + innerWidth + 'x' + innerHeight + ' dpr=' + devicePixelRatio + ' dark=' + matchMedia('(prefers-color-scheme: dark)').matches + ' theme=' + document.documentElement.dataset.theme);
    for (var i = CFG.start || 0; i < steps.length; i++) {
      try { await steps[i](); } catch (e) { qlog('STEP-FAIL', 'step ' + i + ': ' + (e && e.message)); }
      await send('/progress?i=' + (i + 1) + '&shotNo=' + shotNo);
    }
    qlog('NOTE', 'walk done, ' + shotNo + ' screens');
    await send('/done');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { run(); });
  else run();
})();
