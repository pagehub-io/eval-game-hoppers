.PHONY: help install up dev build preview test typecheck clean docker-up docker-down

PORT ?= 8005

help:
	@echo "Hoppers — Kangaroo Crossing"
	@echo ""
	@echo "Targets:"
	@echo "  make install      Install npm dependencies"
	@echo "  make up           Run Vite dev server on :$(PORT)"
	@echo "  make dev          Alias for 'up'"
	@echo "  make build        Type-check and build production bundle to dist/"
	@echo "  make preview      Serve the production build on :$(PORT)"
	@echo "  make test         Run type-checks (project's only test surface)"
	@echo "  make typecheck    Run TypeScript type-checker"
	@echo "  make docker-up    docker compose up --build"
	@echo "  make docker-down  docker compose down"
	@echo "  make clean        Remove node_modules and dist"

install:
	npm install

up: install
	npm run dev -- --host 0.0.0.0 --port $(PORT)

dev: up

build: install
	npm run build

preview: build
	npm run preview -- --host 0.0.0.0 --port $(PORT)

test: install
	npm run test

typecheck: install
	npm run typecheck

docker-up:
	docker compose up --build

docker-down:
	docker compose down

clean:
	rm -rf node_modules dist
