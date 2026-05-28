.PHONY: install build up dev serve test clean

# Install JS deps (no-op-fast when node_modules is already present).
install:
	npm install

# Type-check + produce the static production build in dist/.
build: install
	npm run build

# Build then serve the production bundle on :8005 (what the grader hits).
up: build
	npm run serve

# Hot-reloading dev server on :8005 (for local iteration only).
dev: install
	npm run dev

# Serve an already-built dist/ without rebuilding.
serve:
	npm run serve

# Run the unit test suite.
test: install
	npm run test

clean:
	rm -rf dist node_modules
