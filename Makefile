# Outback Hop — single-tap hopper web game (pure frontend, port 8005).

.PHONY: up dev build preview test install clean docker-up docker-down

NODE_BIN := node_modules/.bin

install:
	npm install

# `make up` — build then serve the production bundle on :8005 (0.0.0.0).
up: install build
	npm run preview

# `make dev` — Vite dev server with HMR on :8005.
dev: install
	npm run dev

build: install
	npm run build

preview:
	npm run preview

# `make test` — run the unit test suite.
test: install
	npm run test

# Container workflow.
docker-up:
	docker compose up --build

docker-down:
	docker compose down

clean:
	rm -rf node_modules dist
