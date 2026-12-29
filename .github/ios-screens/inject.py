"""Simulator screenshots only (never in a shipped build): add sim-drive.js to
the app's copied web files so the app walks itself through the main screens.

Usage: inject.py <ios public dir>. Reads DEMO_EMAIL / DEMO_PASSWORD.
Timeline (seconds after the page starts): 14 tap Sign in, 26 sign in,
46 skip the tour, 62 Hearings, 80 Draft, 98 Cases, 116 More.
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
  [['Hearings', 62], ['Draft', 80], ['Cases', 98], ['More', 116]].forEach(function (t) {
    at(t[1], function () { var b = byText('.mobile-nav-item, .mobile-nav a, .mobile-nav button', new RegExp('^' + t[0] + '$', 'i'))[0]; if (b) b.click(); });
  });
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
