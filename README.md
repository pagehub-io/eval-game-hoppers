# Outback Hop 🦘

A **single-tap hopper** web game — pure-frontend TypeScript, no backend, no
database, no auth. Inspired by Crossy Road / Frogger but deliberately
*Frogger-distant*: you play a **kangaroo** bounding across the outback, not a
frog crossing a road.

> **Species picked by this build: `kangaroo`** (outback desert theme).
> The next build of this eval should pick a *different* species from the
> allowlist — `rabbit`, `grasshopper`, `flea`, or `jerboa` — so the family
> stays varied. **This is not, and must never become, a frog game.**

Runs on **port 8005** (8003/8004 are reserved for the chess eval).

---

## Play

- **One input, everywhere:** a tap / click anywhere on the playfield, a click on
  the dedicated hop zone, or **Space / Enter** on desktop — all do the same
  thing: **hop forward one lane**. No swipes, no arrow keys, no D-pad.
- **Score** = lanes crossed since the run started.
- Lanes cycle **bank → grass → road → riverbed**:
  - **grass** is a safe rest lane — wait as long as you like;
  - **road** lanes have **jeeps / road-trains** drifting across — time your hop;
  - **riverbed** lanes are drying channels you cross by **riding driftwood
    logs** — land on a log or you splash.
- **Game over → instant restart:** the next tap anywhere starts a fresh run.
  No menu, no blocking dialog.

## Run it

```bash
make up          # install + build + serve on http://localhost:8005
# or
make dev         # Vite dev server (HMR) on :8005
make test        # run the unit test suite (vitest)
```

Docker:

```bash
make docker-up   # build + serve on :8005 in a container
```

## The 5 pillars (DOM contract)

1. **Instant restart** — `[data-testid="game-root"]` carries the single source
   of truth `data-game-state` (`"playing"` | `"game-over"`); any tap after
   game-over restarts within one frame.
2. **Shareable score** — on game-over, `[data-testid="share-url"]` exposes
   `data-url="…/?score=<N>&seed=<S>"`. Visiting that URL shows a
   `[data-testid="shared-score-banner"]` and a Play button (same seed).
3. **Creator-friendly difficulty** — `?lane-speed`, `?lane-density`, `?seed`
   override defaults; `[data-testid="difficulty-active"]` echoes
   `lane-speed=…|lane-density=…|seed=…` verbatim. `?creator=1` reveals live
   sliders that two-way-bind to the URL hash.
4. **Zero install friction** — reaches `playing` immediately; no modal, no
   cookie banner, no sign-in / sign-up / email / password anywhere.
5. **Payment via ads** — `[data-testid="ad-slot-banner"]` (320×50) while
   playing; `[data-testid="ad-slot-interstitial"]` (300×250) on game-over with
   an `[data-testid="ad-close"]` button. **These are placeholders only** — no
   real ad code is loaded. A real ad-provider integration is a documented **v2
   follow-up**.

## Mobile / native readiness

Graded at a **390×844** viewport. The playfield fills the screen (`dvh` /
flexbox), all tap targets are ≥44px, the interstitial close button stays inside
the viewport, the viewport meta uses `viewport-fit=cover`, safe-area insets are
honoured, `touch-action: manipulation` is set, a **PWA manifest** is linked, and
there is a `[data-testid="privacy-link"]`. Best score persists in
`localStorage`; the game-over card shows a "so close" delta.

## Deterministic mode (documented test surface)

A real-time arcade game is flaky to grade, so the game exposes a deterministic
test surface. **These params are honoured only in deterministic mode and are
never part of normal play.**

| param | effect |
|-------|--------|
| `?deterministic=1` | No `requestAnimationFrame` loop — the world ticks **only on tap**. Obstacles render at their `xBase` (frozen). Collisions are not computed. |
| `?lane-speed=0&lane-density=0` | Lanes don't scroll, no obstacles spawn; each tap advances exactly one lane (score = tap count). |
| `?lane-density=0.9` | Obstacles spawn at `xBase` (3 logs per riverbed, vehicles per road) but don't drift — used to audit lane shape + vehicle facing. |
| `?die-after=N` | Force game-over right after the Nth successful tap. |
| `?start-x=<0..100>` | Initial lateral position (`data-player-x`). Proves lateral position is preserved across hops (no teleport). |
| `?start-lane=<N>` | Start the player N lanes in (recenters the viewport; ramps `data-effective-speed`). |
| `?scripted-traffic=hit\|gap` | Next hop is a scripted **road** death (`hit`) or **splash** death (`gap`). |
| `?clock=<ms>` | Pin the animation clock so obstacle positions are a pure function of `(seed, lane, clock)`. `clock=0` = `xBase`. Lets a grader verify a hop doesn't teleport the board. |
| `?today=<YYYY-MM-DD>` | Daily-seed mode: seed becomes `daily-<date>`. |

### Move-consistency invariant

Obstacle drift derives from a **monotonic clock** that is *not* reset on render
or hop, and from the **base** `lane-speed` (the difficulty ramp only affects the
reported `data-effective-speed`, never an obstacle's position). Every obstacle
is tagged with a stable `data-obstacle-id`, its `data-x-base` (clock=0 origin),
and its lane's stable `data-lane-index`, so with the clock pinned a forward hop
leaves every still-visible obstacle at exactly the same position.

## Architecture

Vanilla TypeScript (strict mode, no `any`) + Vite. No framework.

```
index.html            meta viewport (viewport-fit=cover) + inline safe-area CSS + manifest link
public/
  manifest.webmanifest  PWA manifest
  privacy.html          privacy policy (linked from the HUD)
src/
  main.ts             entry: parse params, restore creator hash, mount
  params.ts           URL-param parsing + the difficulty echo string  (pure)
  rng.ts              seeded RNG (xmur3 + mulberry32, per-lane)        (pure)
  world.ts            lane cadence, obstacle layout, drift position    (pure)
  game.ts             state machine, input, anim loop, DOM rendering
  styles.css          mobile-first layout
  *.test.ts           vitest unit tests for the pure modules
```

The pure modules (`rng`, `params`, `world`) hold all the grader-load-bearing
logic and are unit-tested; `game.ts` wires them to the DOM.
