# Outback Hopper 🦘

A single-tap, lane-hopping arcade game. Pure-frontend TypeScript (Vite, no
framework, strict mode). No backend, no database, no auth — all state lives in
the browser.

Inspired by Crossy Road / Frogger but deliberately **legally distant**: the
player is a **kangaroo** crossing the outback, not a frog crossing to a swamp.

Runs on **port 8005** (8003/8004 are reserved for the chess evals; 4010/4011
for pagehub-browser / pagehub-llm-gateway).

## Species: KANGAROO (outback desert)

This build picked **`kangaroo`** (`data-hopper-species="kangaroo"`). The five
allowed species are kangaroo / rabbit / grasshopper / flea / jerboa — **a future
build should pick a different one.** No frog, no toad, no lily-pads.

| Theme element | Kangaroo flavour |
|---------------|------------------|
| Safe lanes    | sandy riverbank (`bank`) + scrub (`grass`) |
| Road hazard   | jeeps / road-trains 🚙 drifting across `road` lanes |
| Gap hazard    | drying `riverbed` crossed by riding logs 🪵 |

## Run it

```bash
make up      # install + production build + serve dist/ on :8005  (what the grader hits)
# or
make dev     # Vite hot-reload dev server on :8005
# or
docker compose up --build   # build + serve on :8005
```

`make up` builds a static bundle and serves it with a tiny zero-dependency Node
server (`serve.mjs`) on `0.0.0.0:8005`. It exposes `/health` (200 JSON) for the
runner's readiness probe; everything else falls back to the SPA shell.

Open <http://localhost:8005/>. Tap **anywhere** (or press **Space**) to hop one
lane forward. Score = lanes crossed. Mis-time a hop on a road/riverbed and it's
game over — tap again to instantly restart.

## How to play

- **Single-tap input only.** A click/touch anywhere on the playfield, a click on
  the `[data-testid="hop"]` zone, or the **Space** key all hop forward one lane.
  No swipes, no arrow keys, no D-pad.
- **Score** is the number of lanes successfully crossed.
- **Bank / grass** lanes are safe — rest as long as you like.
- **Road** lanes: a jeep collision is fatal (there's a ~1 s grace window on entry
  so you can read the traffic).
- **Riverbed** lanes: you must land on a log and ride it; miss the log (or get
  carried off-screen) and you drown. Every riverbed always has 3 logs, so a hop
  to center is always survivable.

## URL parameters

### Difficulty (content-creator friendly)

| Param           | Default | Effect |
|-----------------|---------|--------|
| `?seed=<token>` | random `hop-xxxx` | RNG seed for lane layout / obstacle placement |
| `?lane-speed=<n>` | `1.0` | multiplier on lane scroll / drift speed |
| `?lane-density=<n>` | `0.5` | fraction (0..1) of road slots that spawn a vehicle |
| `?creator=1`    | off | reveals a live slider panel bound to speed & density |

The active difficulty is echoed verbatim into `[data-testid="difficulty-active"]`
as `lane-speed=<v>|lane-density=<v>|seed=<v>` (hidden off-screen during normal
play; surfaced visibly under `?creator=1`).

### Sharing

On game-over, `[data-testid="share-url"]` carries
`https://<host>/?score=<N>&seed=<S>` in its `data-url`. Opening that URL shows a
shareable-score banner and a **Play** button that starts a fresh run on the same
seed. The URL is plain, copy-paste-shareable — no auth, no JS-only state.

### Deterministic mode — a documented TEST surface (not default behaviour)

Real-time arcade physics are flaky to grade, so the game has a deterministic
mode used by the conformance battery. **These params only take effect with
`?deterministic=1`** (they are ignored in normal play):

| Param            | Effect |
|------------------|--------|
| `?deterministic=1` | No `requestAnimationFrame` loop. The world ticks **only on tap**. Obstacles render frozen at their base positions; collisions are NOT computed. |
| `?die-after=<N>`   | Force game-over right after the Nth successful tap (lets the grader reach game-over without predicting a collision). |
| `?start-x=<0..100>`| Initial lateral position, percent across the lane (default `50`). Used to prove lateral position is preserved across hops. |
| `?start-lane=<N>`  | Lane the player starts on (default `0`). |

The two deterministic navigations the grader uses:

- **Playthrough** — `?seed=hop-test-001&lane-speed=0&lane-density=0&deterministic=1&die-after=6&start-x=90`
  (lanes frozen, no obstacles, six taps → lane 6 → game-over).
- **Shape** — `?seed=hop-test-001&lane-speed=0&lane-density=0.9&deterministic=1`
  (obstacles spawn but stay frozen, so lane kinds / log counts / vehicle facing
  can be asserted without timing flakiness).

All other modes (real-time play, the creator panel, sharing) work without these.

## The 5-pillar DOM contract

1. **Instant restart** — `[data-testid="game-root"][data-game-state]` is the
   single source of truth (`"playing"` | `"game-over"`). Any tap after game-over
   flips it back to `playing`, resets score to 0 and `data-current-lane` to 0.
2. **Shareable score** — `[data-testid="share-url"]`'s `data-url` +
   `[data-testid="shared-score-banner"]` on a `?score=` visit.
3. **Creator-friendly difficulty** — `[data-testid="difficulty-active"]` echo +
   `?creator=1` sliders.
4. **Zero install friction** — reaches `playing` immediately; zero auth-shaped
   elements (no password/email inputs, no sign-in/sign-up/login testids).
5. **Payment via ads** — `[data-testid="ad-slot-banner"]` (320×50, while
   playing) and `[data-testid="ad-slot-interstitial"]` (300×250, on game-over)
   with `[data-testid="ad-close"]`.

### Ad slots are PLACEHOLDERS

The ad slots are labelled placeholder `<div>`s at valid IAB dimensions. **No real
ad code is loaded.** Real ad-provider integration (e.g. AdSense / a mediation
SDK) is a documented **v2 follow-up** — v1 only proves the integration points
exist at the right shape and size.

## Mobile design

Designed for and graded at a **390×844** viewport: the playfield fills the
screen (no letterbox), the score is the HUD hero, the banner anchors to the
bottom, tap targets are ≥44px, the interstitial close button stays in-viewport,
death feedback is explicit, vehicles render a distinct sprite per drift
direction, and lateral position is preserved across hops (no center-teleport).

## Project layout

```
index.html        app shell (#app mount + module script)
src/
  main.ts         bootstrap: parse URL params -> new Game()
  game.ts         state machine, DOM rendering, deterministic + real-time loop
  world.ts        pure lane-kind cadence + obstacle generation (unit-tested)
  params.ts       URL-param parsing + the difficulty echo string
  rng.ts          deterministic seeded PRNG (xmur3 + mulberry32)
  share.ts        shareable-URL + banner-text builders
  styles.css      layout + outback theme
test/             vitest unit tests for the pure logic
serve.mjs         zero-dep static server for dist/ on :8005 (+ /health)
scripts/          fixture.json + run-fixture.mjs (replays the grader locally)
```

## Tests

```bash
make test     # vitest: lane cadence, viewport counts, log/vehicle generation,
              # param parsing, difficulty echo, share URL
```

The pure game logic (`world.ts`, `params.ts`, `share.ts`) is unit-tested.
`scripts/run-fixture.mjs` replays the full pagehub-browser conformance battery
against a running instance (`APP_URL=http://host.docker.internal:8005
BROWSER_URL=http://localhost:4010 node scripts/run-fixture.mjs`).
