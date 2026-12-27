"""Open the DifAi app in the iOS Simulator and take screenshots on a timeline.

Usage: drive.py <udid> <out-dir>. The taps come from sim-drive.js (inject.py),
which acts at fixed times after the page starts; this records one video of
the whole run (frames are picked from it later). No password is ever on screen (password field).
"""
import os, signal, subprocess, sys, time

UDID, OUT = sys.argv[1], sys.argv[2]
n = 0
t0 = 0.0


def shot(name):
    global n
    n += 1
    path = os.path.join(OUT, f"{n:02d}-{name}.png")
    subprocess.run(["xcrun", "simctl", "io", UDID, "screenshot", path], check=False)
    print(f"{time.time() - t0:6.1f}s shot", path, flush=True)


def until(sec):
    d = t0 + sec - time.time()
    if d > 0:
        time.sleep(d)


rec = subprocess.Popen(["xcrun", "simctl", "io", UDID, "recordVideo", "--codec=h264", "--force",
                        os.path.join(OUT, "walkthrough.mp4")])
time.sleep(2)
t0 = time.time()
subprocess.run(["xcrun", "simctl", "launch", "--terminate-running-process",
                f"--stdout={OUT}/app-stdout.txt", f"--stderr={OUT}/app-stderr.txt",
                UDID, "in.sirahdigital.difai"], check=False)
print(f"{time.time() - t0:6.1f}s app launched", flush=True)
# One video of the whole walk-through (screenshots during recording lag badly
# on the Intel runners); frames are picked from it afterwards. The launch can
# itself take a minute on a cold runner, so count from when it returned.
t0 = time.time()
until(145)
rec.send_signal(signal.SIGINT)
try:
    rec.wait(timeout=30)
except Exception:
    rec.kill()
shot("end")
with open(os.path.join(OUT, "system-log.txt"), "w") as f:
    subprocess.run(["xcrun", "simctl", "spawn", UDID, "log", "show", "--last", "6m", "--style", "compact",
                    "--predicate", 'process == "App"'], stdout=f, stderr=subprocess.STDOUT, check=False)
print("done", flush=True)
