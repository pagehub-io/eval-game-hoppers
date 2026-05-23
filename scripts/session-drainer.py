#!/usr/bin/env python3
"""
pagehub-browser session leak drainer.

The conformance eval bundle has only ONE cleanup step (lifecycle-99) that
deletes the session, and it only fires when the SID was captured. If
anything earlier in the bundle fails, the SID never gets captured and
the session leaks for `idle_timeout_seconds` (default 300s). A retry
loop can saturate the 20-session pool in <30 seconds, after which every
new run gets 503 from POST /v1/sessions and the cycle compounds.

This drainer is a band-aid: it polls the session list and deletes any
session that looks abandoned — i.e. one that was created but never
navigated past its initial blank URL within a generous grace period.
Live evals navigate within a couple of seconds, so we won't kill them.

Run it as a long-lived background process:
    nohup python3 scripts/session-drainer.py > /tmp/drainer.log 2>&1 &
"""
import json
import sys
import time
import urllib.request as u
from datetime import datetime, timezone

PBH = "http://localhost:4010"
POLL_INTERVAL_S = 5
GRACE_S = 15  # don't kill a session younger than this even if unused

def now_utc() -> datetime:
    return datetime.now(timezone.utc)

def parse_iso(ts: str) -> datetime:
    # pagehub-browser emits "2026-05-23T20:18:06.540Z"
    return datetime.fromisoformat(ts.replace("Z", "+00:00"))

def list_sessions() -> list[dict]:
    with u.urlopen(f"{PBH}/v1/sessions", timeout=5) as r:
        return json.load(r)["sessions"]

def delete_session(sid: str) -> int:
    try:
        with u.urlopen(u.Request(f"{PBH}/v1/sessions/{sid}", method="DELETE"), timeout=5) as r:
            return r.status
    except u.HTTPError as e:
        return e.code

def tick() -> tuple[int, int]:
    sessions = list_sessions()
    drained = 0
    spared = 0
    for s in sessions:
        sid = s["session_id"]
        current_url = s.get("current_url")
        last_used = parse_iso(s["last_used_at"])
        age_s = (now_utc() - last_used).total_seconds()

        # Live eval sessions navigate quickly → current_url is non-null
        # once navigate fires. We only drain sessions that have NEVER set
        # a URL AND have been idle past the grace window.
        if current_url is None and age_s > GRACE_S:
            delete_session(sid)
            drained += 1
        else:
            spared += 1
    return drained, spared

def main() -> int:
    while True:
        try:
            drained, spared = tick()
            if drained > 0:
                print(f"[{now_utc().isoformat()}] drained={drained} spared={spared}", flush=True)
        except Exception as e:
            print(f"[{now_utc().isoformat()}] error: {e}", flush=True)
        time.sleep(POLL_INTERVAL_S)
    return 0

if __name__ == "__main__":
    sys.exit(main())
