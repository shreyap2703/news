"""Run the API for development, restarting it whenever a file in api/ or the .env settings change, or the server stops
unexpectedly.

uvicorn's own --reload stops the server on Windows with a console Ctrl+C event, which never arrives when the server
has no console of its own (a background job, some IDE terminals); the reload then hangs and the old code keeps running.
This script stops the server by ending its process instead, which works everywhere.

Usage, from the project root:  python scripts/dev_api.py [--port 8000]
"""

import argparse
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WATCHED = ROOT / "api"
# Settings such as the email service's keys, which the API reads when it starts.
ENV_FILE = ROOT / ".env"
POLL_SECONDS = 1.0
# A server that stops sooner than this after starting is treated as failing to start rather than crashing.
CRASH_LOOP_SECONDS = 10.0


def snapshot() -> dict[Path, float]:
    code = [path for path in WATCHED.rglob("*") if path.suffix in {".py", ".json"} and "__pycache__" not in path.parts]
    files = {}
    for path in [*code, ENV_FILE]:
        try:
            files[path] = path.stat().st_mtime
        except OSError:
            pass  # Deleted while we were looking, or no .env yet; the next snapshot notices.
    return files


def changes(before: dict[Path, float], after: dict[Path, float]) -> list[str]:
    paths = before.keys() ^ after.keys() | {path for path in before.keys() & after.keys() if before[path] != after[path]}
    return sorted(str(path.relative_to(ROOT)) for path in paths)


def start(port: int) -> subprocess.Popen[bytes]:
    return subprocess.Popen([sys.executable, "-m", "uvicorn", "api.main:app", "--port", str(port)], cwd=ROOT)


def stop(server: subprocess.Popen[bytes]) -> None:
    if server.poll() is None:
        server.kill()
        server.wait()


def main() -> None:
    parser = argparse.ArgumentParser(description="Run the API and restart it when api/ or .env changes.")
    parser.add_argument("--port", type=int, default=8000)
    port = parser.parse_args().port

    files = snapshot()
    server, started = start(port), time.monotonic()
    # Set when the server failed straight away (a syntax error, say): it waits for the next change instead of failing
    # over and over.
    waiting = False
    print(f"Watching {WATCHED} and {ENV_FILE.name} for changes.", flush=True)
    try:
        while True:
            time.sleep(POLL_SECONDS)
            current = snapshot()
            changed = changes(files, current)
            if changed:
                files = current
                print(f"Changed: {', '.join(changed)}. Restarting the API...", flush=True)
            elif waiting or server.poll() is None:
                continue
            elif time.monotonic() - started < CRASH_LOOP_SECONDS:
                print("The API stopped right after starting. Fix the error and save to try again.", flush=True)
                waiting = True
                continue
            else:
                print(f"The API stopped (exit code {server.returncode}). Starting it again...", flush=True)
            stop(server)
            server, started, waiting = start(port), time.monotonic(), False
    except KeyboardInterrupt:
        pass
    finally:
        stop(server)


if __name__ == "__main__":
    main()
