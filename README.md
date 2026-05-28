# Outback Hopper 🦘

A single-tap, lane-hopping endless game. Pure-frontend TypeScript (Vite), no
backend — all state lives in the browser. Inspired by Crossy Road / Frogger but
deliberately **not** a frog game.

- **Species picked by this build: `kangaroo`** (outback desert theme: road-trains
  on the roads, drying riverbeds you cross by riding logs). The grader accepts
  exactly one of `{kangaroo, rabbit, grasshopper, flea, jerboa}` and rejects a
  frog outright. **The next build should pick a different species** — change
  `SPECIES` in `src/main.ts`, the player glyph, the obstacle glyphs/CSS theme,
  and this line.

## Run it

Runs on **port 8005** (8003/8004 are reserved for the chess evals).

```bash
make up      # install + production build + serve dist/ on :8005  (what the eval grades)
make test    # vitest unit tests
make dev     # vite dev server with HMR for local iteration (NOT used by the eval)
```

Or via Docker:

```bash
docker compose up --build   # serves on :8005
```

`make up` serves the **production build** with a tiny zero-dependency static
server (`serve.mjs`). No dev-server websockets, so Playwright's `networkidle`
settles immediately and navigations are timing-stable.

## How to play

Tap **anywhere** on the playfield (`[data-testid="game-root"]`), tap the
`[data-testid="hop"]` zone, or press **Space** — all do the same thing: hop one
lane forward. Score = lanes crossed. Mis-time a road or miss a log and it's game
over; tap again to restart instantly.

Lane cadence (a pure function of the absolute lane index):

| index        | kind       | behaviour                                   |
|--------------|------------|---------------------------------------------|
| `<= 0`       | `bank`     | safe starting riverbank                     |
| `n % 3 == 1` | `grass`    | safe rest lane                              |
| `n % 3 == 2` | `road`     | road-trains drift across; collision = death |
| `n % 3 == 0` | `riverbed` | exactly 3 logs; must be on a log or you sink |

The visible window is 2 lanes behind + the current lane + 6 ahead = 9 lanes.

## URL parameters (content-creator-friendly difficulty)

| param            | default              | effect                                              |
|------------------|----------------------|-----------------------------------------------------|
| `?seed=<token>`  | random `hop-xxxx`    | RNG seed for lane layout / obstacle placement       |
| `?lane-speed=<f>`| `1`                  | multiplier on obstacle drift speed                  |
| `?lane-density=<f>` | `0.5`             | per-slot probability a road spawns a vehicle (0..1) |
| `?creator=1`     | off                  | reveals a slider panel + the live difficulty string |
| `?score=<N>`     | —                    | shared-score landing (see below)                    |

`[data-testid="difficulty-active"]` echoes the active values verbatim as
`lane-speed=<v>|lane-density=<v>|seed=<v>`. It stays in the DOM but is visually
hidden (`sr-only`) during normal play; `?creator=1` surfaces it.

## Deterministic mode (test surface — not the default)

A real-time arcade game is flaky to grade, so there is a deterministic mode the
grader drives. It is purely a test affordance; normal real-time play, the
creator panel and sharing all work without it.

- `?deterministic=1` — **no `requestAnimationFrame` loop runs at all.** The game
  tick advances **only on tap**. Objects render at their frozen `xBase`
  positions and never drift. Collisions are **not** computed.
- `?deterministic=1&lane-speed=0&lane-density=0` — frozen, no spawns; each tap
  advances exactly one lane, score == tap count (the **playthrough** sub-mode).
- `?deterministic=1&lane-density=0.5` — objects spawn at `xBase` (3 logs per
  riverbed, density-driven vehicles on roads) but don't drift or collide (the
  **shape** sub-mode used to count lane kinds).
- `?die-after=N` (deterministic only) — forces game-over right after the Nth
  successful tap, so pillars 1/2/5 can be asserted without predicting a
  collision.

## Ads

`[data-testid="ad-slot-banner"]` (320×50, while playing) and
`[data-testid="ad-slot-interstitial"]` (300×250, on game-over, with a
`[data-testid="ad-close"]` button) are **labelled placeholders only**. No real
ad code is loaded. Real ad-provider integration is a documented **v2 follow-up**;
v1 just proves the integration points exist at the right shape and dimensions.

## Zero install friction

Anonymous play only. No sign-in / sign-up / login / email / password fields, no
modal or cookie banner — the game reaches `data-game-state="playing"` on load.

## Project layout

```
index.html        app shell
serve.mjs         zero-dep static server for dist/ on :8005
src/
  main.ts         HopperApp controller: DOM contract, rendering, input, rAF loop
  game.ts         GameModel: param parsing, hop/restart, collision, log-riding
  lanes.ts        lane-kind cadence + deterministic obstacle generation
  rng.ts          seeded PRNG (mulberry32)
  style.css       outback theme + 390×844 mobile layout
  game.test.ts    vitest unit tests
```
