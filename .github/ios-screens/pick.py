"""Print the UDID of the newest available 'iPhone NN Pro' (not Max) simulator."""
import json, re, sys
data = json.load(sys.stdin)["devices"]
best = None
for runtime, devs in data.items():
    m = re.search(r"iOS-(\d+)-(\d+)", runtime)
    if not m:
        continue
    rv = (int(m.group(1)), int(m.group(2)))
    for d in devs:
        n = re.fullmatch(r"iPhone (\d+) Pro", d["name"])
        if n:
            key = (rv, int(n.group(1)))
            if best is None or key > best[0]:
                best = (key, d["udid"], d["name"], runtime)
if not best:
    sys.exit("no iPhone Pro simulator")
print(f"{best[2]} on {best[3]}", file=sys.stderr)
print(best[1])
