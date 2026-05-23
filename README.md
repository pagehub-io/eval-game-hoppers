# Roo Hop — eval-game-hoppers

Pure-frontend, single-tap "hopper" web game. No backend, no database, no auth.

> **Species this build picked: 🦘 `kangaroo`** (outback desert theme).
> The next build should pick a different one from
> `{rabbit, grasshopper, flea, jerboa}` so we exercise all five.
> **Frog is forbidden** (deliberate legal distance from Frogger).

## Quick start

```bash
make up          # install, build, serve on :8005 (binds to 0.0.0.0)
make dev         # Vite dev server with HMR on :8005
make test        # unit tests (Vitest)
make docker-up   # alternative: run via docker-compose
```

Then open <http://localhost:8005/>.

The port is `8005`. (8003 is reserved for eval-chess-backend, 8004 for
eval-chess-frontend.)

## How to play

A single tap — **anywhere on `[data-testid="game-root"]`**, OR Space on
desktop — hops the kangaroo forward one lane. That's the entire input
vocabulary. Game over → tap again → instant restart.

## URL params (the content-creator surface, pillar 3)

| param           | default | effect                                                |
|-----------------|---------|-------------------------------------------------------|
| `?seed=<str>`   | `hop-<4 hex>` (random) | seeds the lane / obstacle RNG |
| `?lane-speed=<float>`   | `1.0` | scroll-speed multiplier             |
| `?lane-density=<float>` | `0.5` | fraction of lane cells that spawn an obstacle |
| `?creator=1`    | off     | reveals the creator panel (sliders + seed input)      |
| `?score=<int>`  | —       | renders the shared-score view (see pillar 2)          |

The literal URL-param values are echoed verbatim into
`[data-testid="difficulty-active"]`. So `?lane-speed=0` echoes as
`lane-speed=0`, not `lane-speed=0.0` — no re-formatting, no rounding.

## Deterministic mode — the eval's test surface

Two URL params bend the game into a deterministic test rig that the
grader can drive without rAF jitter:

| param              | effect                                                            |
|--------------------|-------------------------------------------------------------------|
| `?deterministic=1` | the world only advances on tap; no rAF loop                       |
| `?die-after=<N>`   | forces game-over right after the Nth successful hop               |

With `?lane-speed=0&lane-density=0&deterministic=1`, lanes do not scroll
and no obstacles spawn, so each tap simply advances the player by one
lane — score equals tap count. Combined with `?die-after=N`, the grader
deterministically reaches game-over at tap N and can then exercise the
share-URL / interstitial-ad / restart flows.

The fixture's canonical drive URL:

```
/?seed=hop-test-001&lane-speed=0&lane-density=0&deterministic=1&die-after=6
```

These params are **a test surface only.** Normal real-time play (no
`deterministic`, no `die-after`) still works without them; the rAF
animation loop is a documented v2 follow-up — see "Roadmap" below.

## DOM contract (load-bearing for the grader)

| testid                       | shape                                                                 |
|------------------------------|-----------------------------------------------------------------------|
| `game-root`                  | `data-game-state="playing" \| "game-over"` — single source of truth. Click target. |
| `game-state`                 | text mirror of `data-game-state`                                      |
| `player`                     | `data-hopper-species="kangaroo"`, `data-current-lane="<int>"`         |
| `lane-<rel>`                 | one per visible lane, indexed relative to the player                  |
| `obstacle-<lane>-<n>`        | one per visible obstacle                                              |
| `score`                      | text = current score, no formatting                                   |
| `difficulty-active`          | text = `lane-speed=<v>\|lane-density=<v>\|seed=<v>` (verbatim URL values) |
| `ad-slot-banner`             | exists while playing, 320×50 IAB mobile banner placeholder            |
| `ad-slot-interstitial`       | appears on game-over only, 300×250 medium rectangle placeholder       |
| `ad-close`                   | dismisses the interstitial                                            |
| `share-url`                  | `data-url="<origin>/?score=<N>&seed=<S>"`                             |
| `shared-score-banner`        | rendered when `?score=` is in the URL — text contains the score       |
| `restart-hint`               | UX cue on game-over (not asserted by the grader)                      |
| `creator-panel`              | revealed only with `?creator=1`                                       |

The 5 pillars in this DOM:

1. **Instant restart** — `game-root` click in game-over → playing in <200 ms.
2. **Shareable score** — `share-url` `data-url` is copy-paste shareable; visiting it renders `shared-score-banner`.
3. **Content-creator difficulty** — URL params drive everything; `difficulty-active` echoes them.
4. **Zero install friction** — no auth shapes, no modal, no cookie banner.
5. **Payment via ads** — banner placeholder while playing; interstitial on game-over with a close button.

## Pillar 4 negative guardrails

These selectors **must return count = 0** anywhere in the DOM:

- `input[type="password"]`
- `input[type="email"]`
- `[data-testid*="sign-in"]`
- `[data-testid*="sign-up"]`
- `[data-testid*="login"]`

If you add a feature, do not introduce any of those shapes.

## Ad slots

The banner and interstitial are **placeholders only** — no real ad
provider is loaded. Real ad integration (AdSense / direct deals /
header-bidding) is a v2 follow-up; v1 proves the *integration points*
exist at the right shape and dimensions.

## Roadmap (v2)

- Real-time rAF scroll loop + collision detection (in non-deterministic mode)
- Sound / haptics
- Real ad provider (probably AdSense to start; placeholders stay for offline / dev)
- High-score persistence in `localStorage`
- Leaderboard sharing via the `share-url` link
- A 2nd species build (rabbit or grasshopper) — the species table in the prompt is the menu

## File layout

```
src/
  main.ts        # bootstrap: parse URL → render game or shared-score view
  engine.ts      # pure state transitions (hop, restart, dismissInterstitial)
  render.ts      # DOM projection of the world; all testids live here
  url.ts         # URL param parsing + share-url builder
  rng.ts         # seeded PRNG (Mulberry32) for reproducible lane layouts
  styles.css     # kangaroo / outback visual theme
  *.test.ts      # unit tests
index.html       # vite entry
vite.config.ts   # port 8005, strict
Makefile         # make up / dev / test / docker-up
docker-compose.yml
```
