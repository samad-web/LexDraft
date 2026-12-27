"""Drive the DifAi app in the iOS Simulator with idb and save screenshots.

Usage: drive.py <udid> <out-dir>. Reads DEMO_EMAIL / DEMO_PASSWORD from the
environment. Every step is best effort: a step that can't find its button
saves the accessibility tree and carries on, so one miss still leaves the
other screenshots.
"""
import json, os, re, signal, subprocess, sys, time

UDID, OUT = sys.argv[1], sys.argv[2]
n = 0


def idb(*args):
    try:
        r = subprocess.run(["idb", *args, "--udid", UDID], capture_output=True, text=True, timeout=60)
    except Exception as e:  # idb missing or hung: carry on with what we have
        print("idb failed:", args[:2], e, flush=True)
        return subprocess.CompletedProcess(args, 1, "", str(e))
    if r.returncode:
        print("idb", args[:2], "exit", r.returncode, r.stderr[-300:], flush=True)
    return r


def shot(name):
    global n
    n += 1
    path = os.path.join(OUT, f"{n:02d}-{name}.png")
    subprocess.run(["xcrun", "simctl", "io", UDID, "screenshot", path], check=False)
    print("shot", path, flush=True)


def tree():
    r = idb("ui", "describe-all", "--json")
    try:
        return json.loads(r.stdout)
    except Exception:
        # Some idb versions print one JSON object per line.
        out = []
        for line in r.stdout.splitlines():
            try:
                v = json.loads(line)
                out.extend(v if isinstance(v, list) else [v])
            except Exception:
                pass
        return out


def dump(name):
    with open(os.path.join(OUT, f"tree-{name}.json"), "w") as f:
        json.dump(tree(), f, indent=1)


def find(label=None, types=None, last=False):
    hits = []
    for el in tree():
        t = el.get("type") or el.get("role_description") or ""
        lab = " ".join(str(el.get(k) or "") for k in ("AXLabel", "title", "AXValue", "help"))
        if types and not any(x.lower() in str(t).lower() for x in types):
            continue
        if label and not re.search(label, lab, re.I):
            continue
        fr = el.get("frame") or {}
        if fr.get("width", 0) <= 0 or fr.get("height", 0) <= 0:
            continue
        hits.append(el)
    if not hits:
        return None
    return hits[-1] if last else hits[0]


def tap(el):
    fr = el["frame"]
    x, y = fr["x"] + fr["width"] / 2, fr["y"] + fr["height"] / 2
    idb("ui", "tap", str(int(x)), str(int(y)))


def tap_label(label, types=("Button", "Link"), last=False, wait=3.0):
    el = find(label, types, last)
    if not el:
        print("not found:", label, flush=True)
        dump(re.sub(r"\W+", "_", label)[:30])
        return False
    tap(el)
    time.sleep(wait)
    return True


def tap_xy(x, y, wait=3.0):
    idb("ui", "tap", str(x), str(y))
    time.sleep(wait)


# Web content is not in the accessibility tree, so taps go by position
# (points on a 402x874 iPhone 17 Pro, measured from the same build in WebKit).
# Record the launch: the DifAi launch animation (components/Splash.tsx).
rec = subprocess.Popen(["xcrun", "simctl", "io", UDID, "recordVideo", "--codec=h264", "--force",
                        os.path.join(OUT, "launch.mp4")])
time.sleep(2)
subprocess.run(["xcrun", "simctl", "launch", "--terminate-running-process",
                f"--stdout={OUT}/app-stdout.txt", f"--stderr={OUT}/app-stderr.txt",
                UDID, "in.sirahdigital.difai"], check=False)
time.sleep(2.2)
shot("launch-animation")
time.sleep(8)
rec.send_signal(signal.SIGINT)
try:
    rec.wait(timeout=20)
except Exception:
    rec.kill()
time.sleep(13)
shot("welcome")
tap_xy(201, 750, 4)            # Sign in
shot("sign-in")
tap_xy(216, 380, 1.5)          # Email
idb("ui", "text", os.environ.get("DEMO_EMAIL", ""))
# The keyboard moves the page, so never tap again here: Tab to the password
# field and Return to sign in. No screenshot while the password is typed.
idb("ui", "key", "43")         # Tab
time.sleep(1)
idb("ui", "text", os.environ.get("DEMO_PASSWORD", ""))
time.sleep(0.5)
idb("ui", "key", "40")         # Return
time.sleep(14)
shot("after-sign-in")
tap_xy(88, 535, 3)             # Skip tour
shot("home")
for name, x in (("hearings", 124), ("draft", 196), ("cases", 268), ("more", 339)):
    tap_xy(x, 797, 6)
    shot(name)
with open(os.path.join(OUT, "system-log.txt"), "w") as f:
    subprocess.run(["xcrun", "simctl", "spawn", UDID, "log", "show", "--last", "5m", "--style", "compact",
                    "--predicate", 'process == "App"'], stdout=f, stderr=subprocess.STDOUT, check=False)
print("done", flush=True)
