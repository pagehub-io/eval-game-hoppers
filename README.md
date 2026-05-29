# Outback Hop 🦘

A single-tap, endless **hopper** web game — pure-frontend TypeScript, no backend,
no database, no auth. Inspired by Crossy Road / Frogger but deliberately
**Frogger-distant**: the player is a **kangaroo** crossing the Australian
outback, not a frog crossing a road.

> **Species picked for this build: `kangaroo`.**
> The five allowed species are `kangaroo | rabbit | grasshopper | flea | jerboa`.
> A future build should pick a *different* one so the set stays varied. There is
> **no frog / toad / amphibian / lily-pad anywhere** — that is an intentional
> hard guardrail.

## Gameplay

- **One input, everywhere.** A tap/click anywhere on the playfield
  (`[data-testid="game-root"]`, also exposed as `[data-testid="hop"]`) **or** the
  Space key hops the kangaroo forward exactly one lane. No swipes, no arrow keys.
- The world scrolls; the kangaroo always faces forward (up the screen).
- **Score = lanes crossed since the start of the run.**
- Lanes follow a fixed cadence by absolute index:

  | index            | kind       | outback hazard                          |
  |------------------|------------|-----------------------------------------|
  | `<= 0`           | `bank`     | safe starting riverbank                  |
  | `n % 3 == 1`     | `grass`    | safe rest lane — wait as long as you like|
  | `n % 3 == 2`     | `road`     | **jeeps** drift across; collision = die  |
  | `n % 3 == 0` (>0)| `riverbed` | **logs** drift; ride one or splash       |

  Riverbeds always have **exactly 3 logs** (≈17 / 50 / 83 %), so a log is always
  within reach of lane-centre — every riverbed is fair to enter. Jeeps face the
  way they drift (mirrored sprite), alternating direction by lane parity.
- **Game over → instant restart**: the next tap on the field starts a fresh run.
  A *rewarded continue* button lets you resume the same run at the same lane.

## Running

Requires Node 20+.

```bash
make up        # install + production build + serve on http://localhost:8005
# or:
make dev       # Vite dev server with HMR on :8005
make test      # vitest unit tests (lane cadence, rng, config, death causes)
make typecheck # tsc --noEmit
```

`docker compose up` builds and serves the same production bundle on `:8005`.

Port **8005** is used because 8003 (eval-chess-backend) and 8004
(eval-chess-frontend) are reserved.

## The 5 pillars (DOM contract)

1. **Instant restart** — `data-game-state` on `[data-testid="game-root"]` is the
   single source of truth (`playing` | `game-over`); a tap on the field after
   game-over restarts within 200 ms and zeroes the score and lane.
2. **Shareable score** — on game-over `[data-testid="share-url"]` carries
   `data-url="…/?score=<N>&seed=<S>"`. Visiting that URL renders
   `[data-testid="shared-score-banner"]` (no auto-play) with a Play button that
   replays the same seed.
3. **Creator-friendly difficulty** — `?lane-speed`, `?lane-density`, `?seed`
   override defaults and are echoed verbatim in `[data-testid="difficulty-active"]`
   as `lane-speed=…|lane-density=…|seed=…` (kept visually hidden in normal play,
   surfaced under `?creator=1` with two-way-bound sliders that persist to the hash).
4. **Zero install friction** — reaches `playing` immediately; no modal, no cookie
   banner, and **zero** auth-shaped elements (no password/email inputs, no
   sign-in / sign-up / login testids).
5. **Payment via ads** — `[data-testid="ad-slot-banner"]` (320×50) while playing;
   `[data-testid="ad-slot-interstitial"]` (300×250) with a `[data-testid="ad-close"]`
   button on game-over.

### Ads are placeholders

The ad slots are **labelled placeholder divs at standard IAB dimensions** — no
real ad network is loaded. Wiring a real provider (AdSense / a mediation SDK,
consent management, frequency capping) is a documented **v2 follow-up**; v1 only
proves the integration points exist at the right shape and placement.

## Deterministic test surface

The game is a real-time arcade game, which is flaky to grade. A documented
deterministic mode exists purely as a **test surface** (it is never the default):

| param                  | effect                                                                 |
|------------------------|------------------------------------------------------------------------|
| `?deterministic=1`     | **No `requestAnimationFrame` loop.** The world only advances on tap; obstacles render at their base positions and never drift; collisions are not computed. |
| `?lane-speed=0&lane-density=0` | lanes don't scroll, no obstacles spawn — each tap = +1 lane, score = tap count (the **playthrough** sub-mode). |
| `?lane-density=0.9`    | obstacles spawn at base positions but stay frozen (the **shape** sub-mode used to count lanes / logs / vehicle facing). |
| `?die-after=N`         | forces game-over right after the Nth successful tap.                   |
| `?start-x=<0..100>`    | initial lateral position (default 50); reflected in `data-player-x`.   |
| `?start-lane=<N>`      | initial lane (default 0); reflected in `data-current-lane`.            |
| `?scripted-traffic=hit\|gap` | the next hop is a deterministic road death / splash death.       |
| `?today=YYYY-MM-DD`    | daily challenge — derives `seed=daily-<date>`.                         |

`data-player-x` is **preserved across hops** (no teleport to centre); only
boarding a riverbed log re-aligns it. Difficulty **ramps with depth**:
`data-effective-speed` on the game-root = `lane-speed × (1 + lane × 0.05)`.
Best score persists globally in `localStorage` and survives reloads.

All other modes (normal real-time play, sharing, the creator panel) work without
these params.

## Layout

```
src/
  main.ts     DOM render + state machine + rAF drift loop + input delegation
  config.ts   URL-param parsing (deterministic gating, seed/daily, difficulty echo)
  lanes.ts    lane-kind cadence, obstacle spawning, effective-speed ramp
  rng.ts      seeded mulberry32 PRNG keyed per (seed, lane)
  death.ts    death-cause strings
  style.css   mobile-first layout + outback theme
  *.test.ts   vitest unit tests
```

Native-readiness niceties: `viewport-fit=cover`, `touch-action: manipulation`,
`env(safe-area-inset-*)` padding, a PWA `manifest.webmanifest`, and a
`[data-testid="privacy-link"]`.
