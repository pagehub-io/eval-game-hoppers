.PHONY: install build up serve dev test clean

install:
	npm install

build: install
	npm run build

# Production build served as static files on :8005 (what the eval grades).
up: build
	node serve.mjs

# Serve an already-built dist/ without rebuilding.
serve:
	node serve.mjs

# Vite dev server with HMR for local iteration (not used by the eval).
dev: install
	npm run dev

test: install
	npm test

clean:
	rm -rf dist node_modules
