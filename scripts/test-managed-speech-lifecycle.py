"""Hosted lifecycle acceptance using the shipping adapter and real Python venv."""
import json
import os
import subprocess
import sys
import time
import urllib.request
import socket
from pathlib import Path

session = "hosted-lifecycle-" + str(os.getpid())
env = dict(os.environ, CHATTERBOX_MANAGED_SESSION=session, CHATTERBOX_PORT="18881")
adapter = Path(__file__).resolve().parent.parent / "server" / "chatterbox_server.py"
opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
with socket.socket() as probe:
    probe.bind(("127.0.0.1", 18881))
child = subprocess.Popen([sys.executable, "-I", "-u", str(adapter)], env=env, stdin=subprocess.PIPE, stdout=sys.stdout, stderr=sys.stderr)
try:
    deadline = time.monotonic() + 90
    last_error = "no response"
    while time.monotonic() < deadline:
        if child.poll() is not None:
            raise RuntimeError("Managed adapter exited before readiness")
        try:
            with opener.open("http://127.0.0.1:18881/health", timeout=2) as response:
                health = json.load(response)
                if health["managed_session"] == session and health["variant"] == "original":
                    break
                last_error = "unexpected health identity"
        except OSError as exc:
            last_error = type(exc).__name__
        time.sleep(1)
    else:
        raise RuntimeError("Managed adapter readiness timed out: " + last_error)
    child.stdin.close()
    if child.wait(timeout=15) != 0:
        raise RuntimeError("Managed adapter did not exit cleanly on owner disconnect")
    try:
        with opener.open("http://127.0.0.1:18881/health", timeout=2):
            raise RuntimeError("Speech endpoint still running after owner disconnect")
    except OSError:
        pass
    print("MANAGED_SPEECH_LIFECYCLE_PASS")
finally:
    if child.poll() is None:
        child.kill()
        child.wait(timeout=10)
