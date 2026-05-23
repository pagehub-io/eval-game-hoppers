.PHONY: install build up dev preview test clean docker-up docker-down drain drainer-up drainer-down drainer-status

NPM ?= npm
PORT ?= 8005

install:
	$(NPM) install --no-audit --no-fund

build: install
	$(NPM) run build

# Default `make up` — install, build, then serve the production build on :8005.
# Used by the eval harness; binds to 0.0.0.0 so host.docker.internal reaches it.
up: build
	$(NPM) run preview -- --host 0.0.0.0 --port $(PORT) --strictPort

# Dev server (Vite HMR) — useful while iterating. Same port.
dev: install
	$(NPM) run dev -- --host 0.0.0.0 --port $(PORT) --strictPort

# Just serve an existing build, no rebuild. Fastest path if dist/ already exists.
preview:
	$(NPM) run preview -- --host 0.0.0.0 --port $(PORT) --strictPort

test: install
	$(NPM) test

clean:
	rm -rf dist node_modules

docker-up:
	docker compose up --build

docker-down:
	docker compose down

# --- pagehub-browser session-leak band-aid -------------------------------
# The conformance bundle's only cleanup is lifecycle-99-delete-session,
# which is gated on a captured SID. If anything earlier in the bundle
# fails (e.g. navigate 403'd before the allowedHosts fix landed), SID is
# never captured and the session sits in the 20-slot pool for 5 minutes.
# A retry loop saturates the pool and every subsequent run gets 503.
#
# These targets manage a tiny Python drainer that periodically clears
# sessions that were created but never navigated.
PBH_URL ?= http://localhost:4010

drain:
	@python3 -c 'import json, urllib.request as u; \
sids = [s["session_id"] for s in json.load(u.urlopen("$(PBH_URL)/v1/sessions"))["sessions"]]; \
[u.urlopen(u.Request(f"$(PBH_URL)/v1/sessions/"+sid, method="DELETE"), timeout=5) for sid in sids]; \
print(f"drained {len(sids)} sessions")'

drainer-up:
	@pkill -f session-drainer.py 2>/dev/null; true
	@nohup python3 scripts/session-drainer.py > /tmp/hoppers-drainer.log 2>&1 & \
	echo $$! > /tmp/hoppers-drainer.pid
	@sleep 1
	@echo "drainer pid=$$(cat /tmp/hoppers-drainer.pid)  log=/tmp/hoppers-drainer.log"

drainer-down:
	@pkill -f session-drainer.py 2>/dev/null && echo "drainer stopped" || echo "no drainer running"

drainer-status:
	@if pgrep -f session-drainer.py > /dev/null; then \
		echo "drainer up (pid $$(pgrep -f session-drainer.py))"; \
		tail -5 /tmp/hoppers-drainer.log 2>/dev/null; \
	else echo "drainer DOWN"; fi
	@curl -sS $(PBH_URL)/v1/sessions | python3 -c 'import sys,json; print("pool count:", json.load(sys.stdin)["count"])'
