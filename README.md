# Hoppers — Kangaroo Crossing

A single-tap mobile hopper game built as a pure-frontend Vite + TypeScript SPA. No backend, no auth, no database — every byte of state lives in the browser. Served on **port 8005**.

This is the first build in the `eval-game-hoppers` series.

## Species pick: **kangaroo**

Setting: the Australian outback. Hop a kangaroo across roadways with drifting jeeps and dried-up riverbeds with floating logs. Pick something other than `kangaroo` for the next build (`rabbit`, `grasshopper`, `flea`, or `jerboa` — anything *but* a frog).

The chosen species is the value of `[data-testid="player"][data-hopper-species]`. The grader asserts it's one of the five species; a frog (or anything outside the allowlist) would fail.

## Running

```sh
make up           # npm install + vite dev server on :8005
make build        # type-check + production build to dist/
make preview      # serve the production build on :8005
make docker-up    # build + run via docker-compose on :8005
```

## Controls

- Tap / click **anywhere on the playfield** to hop forward.
- `Space`, `Enter`, or `↑` also hop (desktop convenience).
- After game-over, the next tap restarts. Or tap **Play again** / **Watch ad → Continue from here**.

## Single-tap, no install

- The page is interactive within ~500 ms of load. No menu, no modal, no permission prompt.
- There are zero email, password, sign-in, sign-up, or login surfaces anywhere in the DOM. This is anonymous play.

## URL parameters (creator + test surface)

| param              | default              | notes                                                       |
|--------------------|----------------------|-------------------------------------------------------------|
| `?seed`            | random `hop-xxxxxx`  | RNG seed for lane layout and obstacle placement.            |
| `?lane-speed`      | `1.0`                | Scroll-speed multiplier.                                    |
| `?lane-density`    | `0.5`                | Per-slot probability that a road lane spawns a vehicle.     |
| `?today=YYYY-MM-DD`| —                    | Overrides seed to `daily-<date>` for a "daily challenge".   |
| `?creator=1`       | off                  | Reveals a slider panel that two-way-binds to the URL.       |
| `?score=N&seed=S`  | —                    | Shared-score URL. Shows a banner instead of auto-playing.   |

### Deterministic test surface (test-only — ignored in normal play)

When `?deterministic=1` is set, the game runs **entirely click-driven** — no `requestAnimationFrame`, no timer, no collision physics. Obstacles render at their `xBase` positions and stay there. The world only advances on tap.

| param                   | meaning                                                                          |
|-------------------------|----------------------------------------------------------------------------------|
| `?deterministic=1`      | Turn on the deterministic, click-driven sim. Required for all params below.      |
| `?die-after=N`          | Force game-over right after the Nth successful tap.                              |
| `?start-x=0..100`       | Initial lateral position of the hopper (percent).                                |
| `?start-lane=N`         | Initial lane the hopper occupies.                                                |
| `?clock=ms`             | Pin the world clock so obstacle positions are a pure function of `(seed, lane, idx, clock, speed)`. |
| `?scripted-traffic=hit` | First hop dies from a road collision (deterministic death-cause).                |
| `?scripted-traffic=gap` | First hop dies from a splash (deterministic death-cause).                        |

Deterministic mode is a **test affordance**, not the default behavior. All other modes (real-time play, creator panel, sharing, daily seeds) still work without it.

## Ads

Ad slots are **placeholders** in v1:
- `[data-testid="ad-slot-banner"]` — 320×50 banner shown during play (anchored to the bottom).
- `[data-testid="ad-slot-interstitial"]` — 300×250 medium rectangle shown on game-over.
- `[data-testid="rewarded-continue"]` — opt-in resume-at-same-lane after death (no real ad watched in v1).

Real ad-provider integration (Google AdSense / IronSource / AdMob web SDK / etc.) is a documented v2 follow-up. v1 proves the integration points and DOM shape are present at the right sizes and lifecycle moments.

## Best score & daily seed

- The best score persists in `localStorage` under the key `hop-best-v1` and survives reloads.
- The game-over card shows score, best, and a "so close" / "new best" delta line.
- `?today=YYYY-MM-DD` forces `seed=daily-<date>`, so everyone on the same calendar day plays the same layout.

## Architecture & files

- `index.html` — viewport meta with `viewport-fit=cover`, PWA manifest link.
- `src/main.ts` — boot, state machine (`playing` ↔ `game-over`), rendering, rAF loop.
- `src/url.ts` — URL-param parsing (one source of truth for all knobs above).
- `src/lanes.ts` — `laneKind()`, deterministic obstacle generation, pure-function obstacle positions.
- `src/styles.css` — full-viewport mobile layout, ≥44 px tap targets, `safe-area-inset` padding, vehicle facing.
- `public/manifest.webmanifest` — PWA manifest (native-readiness audit checks for this).

## What's graded

The grader (pagehub-evals via pagehub-browser at a 390×844 viewport) runs 79 assertions covering:

- The 5 DOM-contract pillars (instant restart, shareable score, creator-friendly difficulty, zero install, ad slots).
- Gameplay shape (player species, lane-kind cadence, log-per-riverbed count, vehicle facing).
- Deterministic playthrough (6 taps under `die-after=6`).
- Native-readiness (`viewport-fit=cover`, `touch-action`, safe-area, PWA manifest, privacy link).
- Best-score persistence across reloads.
- Scripted collision tier (`scripted-traffic=hit|gap`).
- Rewarded-continue resume.
- Reachable-log invariant (riverbed always has at least one log within ±32 of center).
- Move-consistency under a pinned animation clock (hop must not "teleport" the world).

## Tests

`make test` runs `tsc --noEmit` (the project's only test surface — the grading battery is the real test suite).
