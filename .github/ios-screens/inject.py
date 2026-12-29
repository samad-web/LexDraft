"""Simulator QA only (never in a shipped build): add sim-drive.js (qa-helper.js
with the demo login filled in) to the app's copied web files, so the app walks
itself through every screen and asks drive.py for a screenshot of each.

Usage: inject.py <ios public dir> [Info.plist]. Reads DEMO_EMAIL / DEMO_PASSWORD
(never printed). With an Info.plist, also lets the simulator build talk to
drive.py on 127.0.0.1 (NSAllowsLocalNetworking; the CI copy only).
"""
import json, os, plistlib, sys

pub = sys.argv[1]
here = os.path.dirname(os.path.abspath(__file__))
js = open(os.path.join(here, "qa-helper.js"), encoding="utf-8").read()
js = js.replace("__EMAIL__", json.dumps(os.environ.get("DEMO_EMAIL", ""))).replace(
    "__PASSWORD__", json.dumps(os.environ.get("DEMO_PASSWORD", "")))
with open(os.path.join(pub, "sim-drive.js"), "w", encoding="utf-8") as f:
    f.write(js)
idx = os.path.join(pub, "index.html")
html = open(idx, encoding="utf-8").read()
assert "</head>" in html
# Before the app's own scripts, so the fetch/XHR/error hooks see everything.
html = html.replace("</head>", '<script src="/sim-drive.js"></script></head>', 1)
open(idx, "w", encoding="utf-8").write(html)
# The app would download the live site's newer copy mid-run and reload into it
# (no sim-drive.js there). A far-future build date makes the updater skip it.
ver = os.path.join(pub, "app-version.json")
if os.path.exists(ver):
    v = json.load(open(ver))
    v["builtAt"] = "2099-01-01T00:00:00.000Z"
    json.dump(v, open(ver, "w"))
if len(sys.argv) > 2:
    with open(sys.argv[2], "rb") as f:
        pl = plistlib.load(f)
    ats = pl.setdefault("NSAppTransportSecurity", {})
    ats["NSAllowsLocalNetworking"] = True
    with open(sys.argv[2], "wb") as f:
        plistlib.dump(pl, f)
    print("Info.plist: NSAllowsLocalNetworking on (simulator copy)")
print("sim-drive.js added")
