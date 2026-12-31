"""Drive the DifAi iPhone app through every screen in the iOS Simulator.

Usage: drive.py <udid> <out-dir> <device-label> <pass> [<pass> ...]
  pass = <phase>-<appearance>[-xxl], phase pre (sign-in screens only, fresh
  install) or full (sign in if needed, then every screen).

sim-drive.js (inject.py / qa-helper.js) runs inside the app and talks to the
small HTTP server here on 127.0.0.1:8765:
  /config            which pass this is (and where to resume after a reload)
  /shot?name=..      take a real simulator screenshot now (answers when saved)
  /log?l=QA-LOG ..   one QA-LOG line (errors, HTTP >= 400, checks)
  /native?do=tap|swipeback  a real finger tap / edge swipe (AXe, else idb)
  /progress, /done   walk progress / end of the pass
The app's console (Capacitor forwards console.log to stdout) is read through a
pty, and the system log is saved filtered for QA-LOG at the end.
"""
import json, os, re, shutil, subprocess, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

UDID, OUT, DEVICE = sys.argv[1], sys.argv[2], sys.argv[3]
PASSES = sys.argv[4:]
BUNDLE = "in.sirahdigital.difai"
PASS_TIMEOUT = int(os.environ.get("QA_PASS_TIMEOUT", "1300"))
AXE = shutil.which("axe")
IDB = shutil.which("idb")
state = {"dir": OUT, "tag": "", "phase": "full", "start": 0, "shotNo": 0, "done": threading.Event(), "t0": time.time()}
lock = threading.Lock()


def now():
    return f"{time.time() - state['t0']:7.1f}s"


def log_line(line, src):
    with lock:
        with open(os.path.join(state["dir"], "qa-log.txt"), "a", encoding="utf-8") as f:
            f.write(f"{now()} {src} {line}\n")


def run(cmd, timeout=40):
    try:
        p = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
        return p.returncode, (p.stdout or "") + (p.stderr or "")
    except Exception as e:  # noqa: BLE001
        return 1, str(e)


def screenshot(name):
    name = re.sub(r"[^\w.-]", "_", name)[:80]
    path = os.path.join(state["dir"], name + ".png")
    rc, out = run(["xcrun", "simctl", "io", UDID, "screenshot", "--type=png", path], timeout=60)
    print(f"{now()} shot {state['tag']}/{name}.png rc={rc}", flush=True)
    return rc == 0


def find_frames(node, label, acc):
    if isinstance(node, dict):
        lab = node.get("AXLabel") or node.get("label") or node.get("title")
        fr = node.get("frame") or node.get("AXFrame")
        if lab == label and fr is not None:
            if isinstance(fr, dict) and "x" in fr:
                acc.append((float(fr["x"]), float(fr["y"]), float(fr["width"]), float(fr["height"])))
            elif isinstance(fr, str):
                n = [float(v) for v in re.findall(r"-?\d+(?:\.\d+)?", fr)]
                if len(n) == 4:
                    acc.append(tuple(n))
        for v in node.values():
            find_frames(v, label, acc)
    elif isinstance(node, list):
        for v in node:
            find_frames(v, label, acc)


_app_frame = {}


def app_frame():
    """On an iPad the iPhone-only app runs in a scaled iPhone window (compatibility
    mode), so web coordinates must be mapped into that window. Returns the app's
    window frame in simulator points from AXe (cached), or None on iPhones."""
    if DEVICE != "ipad" or not AXE:
        return None
    if "f" in _app_frame:
        return _app_frame["f"]
    rc, out = run([AXE, "describe-ui", "--udid", UDID], timeout=60)
    frame = None
    starts = [i for i in (out.find("["), out.find("{")) if i >= 0]
    if rc == 0 and starts:
        try:
            tree = json.loads(out[min(starts):])
            root = tree[0] if isinstance(tree, list) and tree else tree
            fr = root.get("frame") or root.get("AXFrame") if isinstance(root, dict) else None
            if isinstance(fr, dict) and "width" in fr:
                frame = (float(fr["x"]), float(fr["y"]), float(fr["width"]), float(fr["height"]))
            elif isinstance(fr, str):
                v = [float(x) for x in re.findall(r"-?\d+(?:\.\d+)?", fr)]
                frame = tuple(v) if len(v) == 4 else None
        except Exception:  # noqa: BLE001
            frame = None
    log_line(f"QA-LOG NOTE ipad app window frame={frame}", "drive")
    if frame:
        _app_frame["f"] = frame
    return frame


def to_screen(x, y, q):
    """Web/iPhone-window points -> simulator screen points (identity on iPhones)."""
    f = app_frame()
    sw = float(q.get("sw", 0) or 0)
    if not f or not sw:
        return x, y
    k = f[2] / sw
    return f[0] + x * k, f[1] + y * k


def screen_point(q):
    """CSS px in the web view -> simulator points (the web view is full screen with viewport-fit=cover)."""
    cx, cy = float(q["cx"]), float(q["cy"])
    ih, sh = float(q.get("ih", 0)), float(q.get("sh", 0))
    off = 0.0
    if sh and ih and abs(sh - ih) > 2:
        bottom = 34.0 if sh >= 800 else 0.0
        off = max(0.0, sh - ih - bottom)
    return to_screen(cx, cy + off, q)


def native(q):
    what = q.get("do", "")
    if what == "tap":
        label = q.get("label", "")
        if AXE and not label and "cx" in q:
            x, y = screen_point(q)
            rc, out = run([AXE, "tap", "-x", str(round(x)), "-y", str(round(y)), "--udid", UDID])
            return {"ok": rc == 0, "how": f"axe tap by web coords ({round(x)},{round(y)})", "err": "" if rc == 0 else out.strip()[-200:]}
        if AXE:
            rc, out = run([AXE, "describe-ui", "--udid", UDID], timeout=60)
            tree = None
            starts = [i for i in (out.find("["), out.find("{")) if i >= 0]
            if starts:
                try:
                    tree = json.loads(out[min(starts):])
                except Exception:  # noqa: BLE001
                    tree = None
            if not os.path.exists(os.path.join(OUT, f"axe-describe-{DEVICE}.json")):
                open(os.path.join(OUT, f"axe-describe-{DEVICE}.json"), "w").write(out[:400000])
            frames = []
            if tree is not None:
                find_frames(tree, label, frames)
            if frames:
                x, y, w, h = max(frames, key=lambda f: f[1])  # the tab bar is lowest on screen
                rc, out = run([AXE, "tap", "-x", str(round(x + w / 2)), "-y", str(round(y + h / 2)), "--udid", UDID])
                if rc == 0:
                    return {"ok": True, "how": f"axe tap by AX frame ({round(x + w / 2)},{round(y + h / 2)})"}
            if "cx" in q:
                x, y = screen_point(q)
                rc, out = run([AXE, "tap", "-x", str(round(x)), "-y", str(round(y)), "--udid", UDID])
                if rc == 0:
                    return {"ok": True, "how": f"axe tap by web coords ({round(x)},{round(y)})"}
            rc, out = run([AXE, "tap", "--label", label, "--udid", UDID])
            if rc == 0:
                return {"ok": True, "how": "axe tap --label"}
            return {"ok": False, "how": "axe", "err": out.strip()[-200:]}
        if IDB and "cx" in q:
            x, y = screen_point(q)
            rc, out = run([IDB, "ui", "tap", str(round(x)), str(round(y)), "--udid", UDID])
            return {"ok": rc == 0, "how": f"idb tap ({round(x)},{round(y)})", "err": "" if rc == 0 else out.strip()[-200:]}
        return {"ok": False, "how": "none", "err": "no axe/idb on this runner"}
    if what == "dismissalert":
        if not AXE:
            return {"ok": False, "how": "none", "err": "no axe"}
        for lab in ("Don\u2019t Allow", "Don't Allow"):
            rc, out = run([AXE, "tap", "--label", lab, "--udid", UDID])
            if rc == 0:
                return {"ok": True, "how": f"axe tap --label {lab!r}"}
        sw, sh = float(q.get("sw", 390)), float(q.get("sh", 844))
        x, y = to_screen(sw / 2 - 70, sh / 2 + 80, q)
        x, y = round(x), round(y)
        rc, out = run([AXE, "tap", "-x", str(x), "-y", str(y), "--udid", UDID])
        return {"ok": rc == 0, "how": f"axe tap at the alert's left button ({x},{y})", "err": "" if rc == 0 else out.strip()[-200:]}
    if what == "swipeback":
        sw, sh = float(q.get("sw", 390)), float(q.get("sh", 844))
        f = app_frame()
        if f:
            # iPad compatibility window: swipe inside it, from its left edge.
            x0, y0 = to_screen(2, sh / 2, q)
            x1, _ = to_screen(sw * 0.85, sh / 2, q)
            rc, out = run([AXE, "swipe", "--start-x", str(round(x0)), "--start-y", str(round(y0)), "--end-x", str(round(x1)),
                           "--end-y", str(round(y0)), "--duration", "0.35", "--udid", UDID])
            return {"ok": rc == 0, "how": "axe swipe inside the iPad compatibility window", "err": "" if rc == 0 else out.strip()[-200:]}
        if AXE and q.get("mode") == "slow":
            rc, out = run([AXE, "swipe", "--start-x", "0", "--start-y", str(round(sh * 0.45)), "--end-x", str(round(sw * 0.7)),
                           "--end-y", str(round(sh * 0.45)), "--duration", "0.9", "--udid", UDID])
            return {"ok": rc == 0, "how": "axe slow swipe from x=0", "err": "" if rc == 0 else out.strip()[-200:]}
        if AXE and q.get("mode") == "preset":
            rc, out = run([AXE, "gesture", "swipe-from-left-edge", "--udid", UDID])
            return {"ok": rc == 0, "how": "axe gesture swipe-from-left-edge", "err": "" if rc == 0 else out.strip()[-200:]}
        if AXE:
            rc, out = run([AXE, "swipe", "--start-x", "2", "--start-y", str(round(sh / 2)), "--end-x", str(round(sw * 0.85)),
                           "--end-y", str(round(sh / 2)), "--duration", "0.35", "--udid", UDID])
            if rc == 0:
                return {"ok": True, "how": "axe swipe from left edge"}
            rc2, out2 = run([AXE, "gesture", "swipe-from-left-edge", "--udid", UDID])
            return {"ok": rc2 == 0, "how": "axe gesture swipe-from-left-edge", "err": "" if rc2 == 0 else (out + out2).strip()[-200:]}
        if IDB:
            rc, out = run([IDB, "ui", "swipe", "1", str(round(sh / 2)), str(round(sw * 0.85)), str(round(sh / 2)), "--duration", "0.35", "--udid", UDID])
            return {"ok": rc == 0, "how": "idb swipe", "err": "" if rc == 0 else out.strip()[-200:]}
        return {"ok": False, "how": "none", "err": "no axe/idb on this runner"}
    return {"ok": False, "err": "unknown"}


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def reply(self, obj):
        b = json.dumps(obj).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_OPTIONS(self):
        self.reply({})

    def do_GET(self):
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        if u.path == "/config":
            self.reply({"phase": state["phase"], "tag": state["tag"], "start": state["start"], "shotNo": state["shotNo"]})
        elif u.path == "/shot":
            self.reply({"ok": screenshot(q.get("name", "shot"))})
        elif u.path == "/log":
            log_line(q.get("l", ""), "http")
            self.reply({"ok": True})
        elif u.path == "/native":
            r = native(q)
            log_line(f"QA-LOG NATIVE {q.get('do')} {json.dumps(r)}", "drive")
            self.reply(r)
        elif u.path == "/progress":
            state["start"] = int(q.get("i", 0))
            state["shotNo"] = int(q.get("shotNo", 0))
            self.reply({"ok": True})
        elif u.path == "/done":
            state["done"].set()
            self.reply({"ok": True})
        else:
            self.reply({"ok": False})


srv = ThreadingHTTPServer(("127.0.0.1", 8765), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()


def console_reader(proc, path):
    with open(path, "a", encoding="utf-8", errors="replace") as f:
        for raw in iter(proc.stdout.readline, b""):
            line = raw.decode("utf-8", "replace").rstrip()
            f.write(f"{now()} {line}\n")
            f.flush()
            i = line.find("QA-LOG ")
            if i >= 0:
                msg = line[i:]
                with lock:
                    with open(os.path.join(state["dir"], "qa-log-console.txt"), "a", encoding="utf-8") as g:
                        g.write(f"{now()} {msg}\n")
                # Fallback when the app can't reach this server: it logs the
                # screenshot it wants and waits a few seconds.
                if msg.startswith("QA-LOG SHOT "):
                    screenshot(msg[len("QA-LOG SHOT "):].strip())


def app_running():
    rc, out = run(["xcrun", "simctl", "spawn", UDID, "launchctl", "list"], timeout=30)
    return BUNDLE in out


started = time.time()
for p in PASSES:
    parts = p.split("-")
    phase, appearance, xxl = parts[0], parts[1], "xxl" in parts[2:]
    tag = f"{DEVICE}-{appearance}{'-xxl' if xxl else ''}" + {"pre": "-signin", "lock": "-applock"}.get(phase, "")
    d = os.path.join(OUT, tag)
    os.makedirs(d, exist_ok=True)
    state.update(dir=d, tag=tag, phase=phase, start=0, shotNo=0, t0=time.time())
    state["done"].clear()
    run(["xcrun", "simctl", "ui", UDID, "appearance", appearance])
    run(["xcrun", "simctl", "ui", UDID, "content_size", "extra-extra-large" if xxl else "large"])
    run(["xcrun", "simctl", "terminate", UDID, BUNDLE])
    time.sleep(2)
    print(f"== pass {tag} (phase {phase})", flush=True)
    t_pass = time.time()
    attempts = 0
    while not state["done"].is_set() and time.time() - t_pass < PASS_TIMEOUT:
        attempts += 1
        proc = subprocess.Popen(["xcrun", "simctl", "launch", "--console-pty", "--terminate-running-process", UDID, BUNDLE],
                                stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        threading.Thread(target=console_reader, args=(proc, os.path.join(d, "app-console.txt")), daemon=True).start()
        # Wait for the walk to finish; relaunch (resuming) if the app dies.
        while not state["done"].is_set() and time.time() - t_pass < PASS_TIMEOUT and proc.poll() is None:
            time.sleep(1)
        if not state["done"].is_set() and proc.poll() is not None and app_running():
            # simctl let go of the console but the app is still walking.
            log_line("QA-LOG NOTE console detached; app still running", "drive")
            while not state["done"].is_set() and time.time() - t_pass < PASS_TIMEOUT and app_running():
                time.sleep(2)
        if not state["done"].is_set() and proc.poll() is not None and not app_running():
            log_line(f"QA-LOG NOTE app process ended (rc={proc.returncode}) at step {state['start']}; relaunching", "drive")
            if attempts >= 3:
                break
            # skip the step that killed it
            state["start"] += 1
        try:
            proc.terminate()
        except Exception:  # noqa: BLE001
            pass
    if not state["done"].is_set():
        log_line(f"QA-LOG NOTE pass {tag} did not finish (timeout or crashes) at step {state['start']}", "drive")
        screenshot("zz-timeout")
    print(f"== pass {tag} took {time.time() - t_pass:.0f}s, {state['shotNo']} screens", flush=True)
    run(["xcrun", "simctl", "terminate", UDID, BUNDLE])
    time.sleep(2)

mins = int((time.time() - started) / 60) + 3
with open(os.path.join(OUT, f"system-log-{DEVICE}.txt"), "w") as f:
    subprocess.run(["xcrun", "simctl", "spawn", UDID, "log", "show", "--last", f"{mins}m", "--style", "compact",
                    "--predicate", 'eventMessage CONTAINS "QA-LOG"'], stdout=f, stderr=subprocess.STDOUT, check=False, timeout=600)
with open(os.path.join(OUT, f"system-log-app-errors-{DEVICE}.txt"), "w") as f:
    subprocess.run(["xcrun", "simctl", "spawn", UDID, "log", "show", "--last", f"{mins}m", "--style", "compact",
                    "--predicate", 'process == "App" AND (messageType == error OR messageType == fault)'],
                   stdout=f, stderr=subprocess.STDOUT, check=False, timeout=600)
print("done", flush=True)
