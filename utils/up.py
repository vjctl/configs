# uv venv && uv pip install pyautogui

import argparse
import atexit
import os
import signal
import subprocess
import sys
import time

import pyautogui

PID_FILE = "/tmp/up.pid"
WIGGLE = 1

def _is_running() -> bool:
    if not os.path.exists(PID_FILE):
        return False
    try:
        with open(PID_FILE) as f:
            pid = int(f.read().strip())
        os.kill(pid, 0)
        return True
    except (ValueError, ProcessLookupError, PermissionError):
        return False


def _write() -> None:
    with open(PID_FILE, "w") as f:
        f.write(str(os.getpid()))
    atexit.register(_cleanup)


def _cleanup() -> None:
    try:
        os.remove(PID_FILE)
    except OSError:
        pass


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="up")
    p.add_argument(
        "-i", "--interval",
        type=float,
        default=60.0,
        help="Seconds between signals (default: 60)"
    )
    p.add_argument(
        "-d", "--daemon",
        action="store_true",
        help="Run in the background"
    )
    return p.parse_args()


def _detached() -> None:
    if os.environ.get("UP_DAEMON") == "1":
        return

    # Relaunch with the same args but without -d/--daemon to avoid recursion
    child_argv = [sys.executable, os.path.abspath(__file__)]
    for arg in sys.argv[1:]:
        if arg in ("-d", "--daemon"):
            continue
        child_argv.append(arg)

    env = dict(os.environ)
    env["UP_DAEMON"] = "1"

    with open("/dev/null", "rb", 0) as devnull_in, open("/dev/null", "wb", 0) as devnull_out:
        p = subprocess.Popen(
            child_argv,
            stdin=devnull_in,
            stdout=devnull_out,
            stderr=devnull_out,
            close_fds=True,
            start_new_session=True,
            env=env,
        )

    print(f"{p.pid}")
    raise SystemExit(0)


def wiggle():
    global WIGGLE
    try:
        pyautogui.FAILSAFE = False
        pyautogui.move(WIGGLE, 0, duration=0)
        WIGGLE = -WIGGLE
    except Exception:
        pass


def _start() -> "subprocess.Popen | None":
    try:
        return subprocess.Popen(["caffeinate", "-d", "-i", "-s", "-w", str(os.getpid())])
    except OSError:
        return None


def _active() -> None:
    try:
        subprocess.run(["caffeinate", "-u", "-t", "5"], timeout=10, check=False)
    except (OSError, subprocess.SubprocessError):
        pass


def main() -> None:
    args = parse_args()

    if _is_running():
        print("already running")
        sys.exit(0)

    if args.daemon:
        _detached()

    _write()

    stop = False

    def _handler(signum, frame):
        nonlocal stop
        stop = True

    # Handle ^C and SIGTERM nicely
    signal.signal(signal.SIGINT, _handler)
    signal.signal(signal.SIGTERM, _handler)

    _up = _start()
    while not stop:
        if _up is not None and _up.poll() is not None:
            _up = _start()
        wiggle()
        _active()
        for _ in range(max(1, int(args.interval / 0.2))):
            if stop:
                break
            time.sleep(0.2)


if __name__ == "__main__":
    main()
