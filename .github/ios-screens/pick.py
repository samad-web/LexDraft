"""Print the UDID of an iPhone simulator of the asked class (created if needed).

Usage: xcrun simctl list -j | pick.py <small|pro|promax|ipad>
small = the smallest supported iPhone (SE 3rd gen, else 16e, else a mini);
pro = newest 'iPhone NN Pro'; promax = newest 'iPhone NN Pro Max'.
"""
import json, re, subprocess, sys

kind = sys.argv[1]
data = json.load(sys.stdin)
runtimes = [r for r in data.get("runtimes", []) if r.get("isAvailable") and r.get("platform", "iOS") == "iOS" and "iOS" in r.get("name", "")]
runtimes.sort(key=lambda r: [int(x) for x in re.findall(r"\d+", r.get("version", "0"))], reverse=True)


def want(name):
    if kind == "ipad":
        # The iPhone-only app in iPad compatibility mode, as App Review often
        # opens it: prefer the newest 13-inch iPad Pro, then any iPad Pro/Air.
        m = re.fullmatch(r"iPad Pro 13-inch \(M(\d+)\)", name)
        if m:
            return 3000 + int(m.group(1))
        m = re.fullmatch(r"iPad Pro \(12\.9-inch\) \((\d+)\w+ generation\)", name)
        if m:
            return 2000 + int(m.group(1))
        m = re.fullmatch(r"iPad Air 13-inch \(M(\d+)\)", name)
        if m:
            return 1000 + int(m.group(1))
        return 1 if name.startswith("iPad") else None
    if kind == "small":
        prefs = ["iPhone SE (3rd generation)", "iPhone 16e", "iPhone 13 mini", "iPhone 12 mini", "iPhone SE (2nd generation)"]
        return (len(prefs) - prefs.index(name)) * 1000 if name in prefs else None
    if kind == "pro":
        m = re.fullmatch(r"iPhone (\d+) Pro", name)
    else:
        m = re.fullmatch(r"iPhone (\d+) Pro Max", name)
    return int(m.group(1)) if m else None


# 1) existing devices: best model first, then newest runtime
best = None
rt_rank = {r["identifier"]: i for i, r in enumerate(runtimes)}
for rt, devs in data["devices"].items():
    if rt not in rt_rank:
        continue
    for d in devs:
        if not d.get("isAvailable", True):
            continue
        s = want(d["name"])
        if s is None:
            continue
        key = (s, -rt_rank[rt])
        if best is None or key > best[0]:
            best = (key, d["udid"], d["name"], rt)
# 2) a model this Xcode knows but has no device for: create one
types = {t["name"]: t["identifier"] for t in data.get("devicetypes", [])}
cand = sorted((want(n), n) for n in types if want(n) is not None)
if cand and (best is None or cand[-1][0] > best[0][0]):
    name = cand[-1][1]
    for r in runtimes:
        if any(st.get("identifier") == types[name] for st in r.get("supportedDeviceTypes", [])) or not r.get("supportedDeviceTypes"):
            p = subprocess.run(["xcrun", "simctl", "create", f"QA {name}", types[name], r["identifier"]], capture_output=True, text=True)
            if p.returncode == 0:
                best = ((cand[-1][0], 0), p.stdout.strip(), name, r["identifier"])
                break
if not best:
    sys.exit(f"no {kind} simulator")
print(f"{best[2]} on {best[3]}", file=sys.stderr)
print(best[1])
