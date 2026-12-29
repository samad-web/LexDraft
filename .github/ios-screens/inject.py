"""Simulator screenshots only (never in a shipped build): add sim-drive.js to
the app's copied web files so the app walks itself through the main screens.

Usage: inject.py <ios public dir>. Reads DEMO_EMAIL / DEMO_PASSWORD.
Timeline (seconds after the page starts): 14 tap Sign in, 26 sign in,
46 skip the tour, 56 scroll, 62 Hearings, 80 Draft, 98 Cases, 108 a case,
126 back, 134 More, 152 bell sheet, 162 Home.
"""
import json, os, sys

pub = sys.argv[1]
js = r"""
(function () {
  if (sessionStorage.getItem('simDrive')) return;
  sessionStorage.setItem('simDrive', '1');
  var EMAIL = %s, PASSWORD = %s;
  function at(sec, fn) { setTimeout(function () { try { fn(); } catch (e) { console.log('simDrive', e); } }, Math.max(0, sec * 1000 - performance.now())); }
  function byText(sel, re) { return Array.prototype.slice.call(document.querySelectorAll(sel)).filter(function (e) { return re.test((e.textContent || '').trim()) && e.offsetParent !== null; }); }
  function setVal(el, v) {
    var d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    d.set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  at(14, function () { var b = byText('button, a', /^sign in$/i)[0]; if (b) b.click(); });
  at(26, function () {
    var email = document.querySelector('input[type=email], input[autocomplete=username], input[name=email]') || document.querySelector('input:not([type=password])');
    var pw = document.querySelector('input[type=password]');
    if (email) setVal(email, EMAIL);
    if (pw) setVal(pw, PASSWORD);
    setTimeout(function () {
      var b = byText('form button, button[type=submit]', /^sign in$/i)[0];
      if (b) b.click();
    }, 400);
  });
  at(46, function () { var b = byText('button', /^(skip tour|skip)$/i)[0]; if (b) b.click(); });
  function tab(name) { var b = byText('.mobile-nav-item, .mobile-nav a, .mobile-nav button', new RegExp('^' + name + '$', 'i'))[0]; if (b) b.click(); }
  function scrollDown() { var m = document.querySelector('#main-content') || document.scrollingElement; if (m) m.scrollBy({ top: 700, behavior: 'smooth' }); window.scrollBy({ top: 700, behavior: 'smooth' }); }
  // v1.1 walk-through (2026-12-29): tabs, a case, the More page, the bell sheet.
  at(56, scrollDown);
  at(62, function () { tab('Hearings'); });
  at(80, function () { tab('Draft'); });
  at(98, function () { tab('Cases'); });
  at(108, function () { var a = document.querySelector('a[href*="/app/cases/"]') || byText('a, button, [role="button"], [role="link"], h3, h4, strong, span', /^ABC v\. XYZ/)[0]; if (a) a.click(); });
  at(118, scrollDown);
  at(126, function () { history.back(); });
  at(134, function () { tab('More'); });
  at(144, scrollDown);
  at(152, function () { var b = document.querySelector('[aria-label*="otification" i]'); if (b) b.click(); });
  at(162, function () { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); tab('Home'); });
})();
""" % (json.dumps(os.environ.get("DEMO_EMAIL", "")), json.dumps(os.environ.get("DEMO_PASSWORD", "")))
with open(os.path.join(pub, "sim-drive.js"), "w") as f:
    f.write(js)
idx = os.path.join(pub, "index.html")
html = open(idx).read()
assert "</body>" in html
html = html.replace("</body>", '<script src="/sim-drive.js" defer></script></body>', 1)
open(idx, "w").write(html)
# The app would download the live site's newer copy mid-run and reload into it
# (no sim-drive.js there). A far-future build date makes the updater skip it.
ver = os.path.join(pub, "app-version.json")
if os.path.exists(ver):
    v = json.load(open(ver))
    v["builtAt"] = "2099-01-01T00:00:00.000Z"
    json.dump(v, open(ver, "w"))
print("sim-drive.js added")
