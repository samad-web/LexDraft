"""Drive the DifAi app in the iOS Simulator with idb and save screenshots.

Usage: drive.py <udid> <out-dir>. Reads DEMO_EMAIL / DEMO_PASSWORD from the
environment. Every step is best effort: a step that can't find its button
saves the accessibility tree and carries on, so one miss still leaves the
other screenshots.
"""
import json, os, re, subprocess, sys, time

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


# 1. First open: the welcome screen.
# The app's stdout/stderr carry Capacitor's "[log]/[error]" lines from the page.
subprocess.run(["xcrun", "simctl", "launch", "--terminate-running-process",
                f"--stdout={OUT}/app-stdout.txt", f"--stderr={OUT}/app-stderr.txt",
                UDID, "in.sirahdigital.difai"], check=False)
time.sleep(25)
with open(os.path.join(OUT, "system-log.txt"), "w") as f:
    subprocess.run(["xcrun", "simctl", "spawn", UDID, "log", "show", "--last", "2m", "--style", "compact",
                    "--predicate", 'process == "App" OR subsystem CONTAINS "WebKit"'], stdout=f, stderr=subprocess.STDOUT, check=False)
shot("welcome")
dump("welcome")

# 2. Sign in.
tap_label(r"^\s*sign in\s*$|sign in")
shot("sign-in")
dump("sign-in")
email = find(r"email", ("TextField",)) or find(None, ("TextField",))
if email:
    tap(email); time.sleep(1)
    idb("ui", "text", os.environ.get("DEMO_EMAIL", ""))
pw = find(r"password", ("SecureTextField", "TextField")) or find(None, ("SecureTextField",))
if pw:
    tap(pw); time.sleep(1)
    idb("ui", "text", os.environ.get("DEMO_PASSWORD", ""))
time.sleep(1)
shot("sign-in-filled")
tap_label(r"^\s*sign in\s*$", last=True, wait=12)
shot("after-sign-in")

# 3. AI consent (first time on iOS), then any tour.
if find(r"agree and continue", ("Button",)):
    shot("ai-consent")
    tap_label(r"agree and continue", wait=8)
for _ in range(3):
    if not (tap_label(r"^\s*(skip|skip tour|not now|close|got it|later)\s*$", wait=2)):
        break
shot("home")
dump("home")

# 4. Each tab.
for tab in ("Hearings", "Draft", "Cases", "More"):
    if tap_label(rf"^\s*{tab}\s*$", last=True, wait=5):
        shot(tab.lower())
dump("more")
print("done", flush=True)
