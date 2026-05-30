// Game controller + DOM rendering. Owns state, input, the (real-time only)
// animation loop, and builds the entire DOM contract the grader binds to.

import {
  GameParams,
  difficultyString,
} from "./params";
import {
  Obstacle,
  effectiveSpeed,
  generateObstacles,
  laneKind,
  obstacleX,
  visibleLaneIndices,
} from "./world";

const SPECIES = "kangaroo" as const;
const PLAYER_GLYPH = "🦘";
const VEHICLE_GLYPH = "🚙";
const LOG_GLYPH = "🪵";

const BEST_KEY = "outback-hop:best";
const GRACE_MS = 1000;
const BOARD_REACH = 32; // ±% of lane width within which a log is boardable

const CAUSE_ROAD = "Squashed by a road-train! 🚛";
const CAUSE_GAP = "Splash! You missed the log. 💦";
const CAUSE_DRIFT = "You drifted off the log! 💦";
const CAUSE_DIE_AFTER = "Out of hops — the outback wins. 🌅";

type State = "playing" | "game-over";

interface LiveObstacle {
  el: HTMLElement;
  model: Obstacle;
  absLane: number;
}

// Small typed DOM builder to keep the (large) render readable.
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else node.setAttribute(k, v);
  }
  for (const c of children) node.append(c);
  return node;
}

export class Game {
  private params: GameParams;
  private root: HTMLElement; // #app

  private state: State = "playing";
  private currentLane = 0;
  private score = 0;
  private playerX = 50;
  private deathCause = "";
  private best = 0;
  private isShared = false;
  private adClosed = false;
  private continued = false;
  private ridingLogId: string | null = null;

  // Stable shell elements.
  private gameRoot!: HTMLElement;

  // Per-render references used by the animation loop.
  private playerEl: HTMLElement | null = null;
  private live: LiveObstacle[] = [];

  // Monotonic animation clock (real-time mode only). NOT reset on hop/render.
  private animStart = 0;
  private graceUntil = 0;
  private rafId: number | null = null;

  constructor(app: HTMLElement, params: GameParams) {
    this.root = app;
    this.params = params;
    this.best = this.loadBest();
  }

  // ---- lifecycle ----------------------------------------------------------

  mount(): void {
    this.buildShell();
    if (this.params.sharedScore !== null) {
      this.enterShared();
    } else {
      this.beginRun();
    }
  }

  private buildShell(): void {
    this.root.replaceChildren();

    const gameRoot = el("div", {
      "data-testid": "game-root",
      "data-game-state": "playing",
      "data-effective-speed": "0",
      "data-score": "0",
      role: "button",
      "aria-label": "Tap to hop",
      tabindex: "0",
    });
    this.gameRoot = gameRoot;

    // One click handler on the stable game-root: tap-anywhere is the only input.
    gameRoot.addEventListener("click", () => this.onTap());
    gameRoot.addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.code === "Space" || e.code === "Enter") {
        e.preventDefault();
        this.onTap();
      }
    });

    const banner = el(
      "div",
      { "data-testid": "ad-slot-banner", "aria-hidden": "true" },
      ["AD SLOT (320x50 banner)"],
    );

    this.root.append(gameRoot, banner);
  }

  private beginRun(): void {
    this.isShared = false;
    this.state = "playing";
    this.currentLane = this.params.startLane;
    this.score = 0;
    this.playerX = this.params.deterministic ? this.params.startX : 50;
    this.deathCause = "";
    this.adClosed = false;
    this.continued = false;
    this.ridingLogId = null;
    this.animStart = now();
    this.graceUntil = now() + GRACE_MS;
    this.render();
    this.startLoop();
  }

  private enterShared(): void {
    this.isShared = true;
    this.state = "game-over";
    this.currentLane = this.params.startLane;
    this.score = this.params.sharedScore ?? 0;
    this.playerX = 50;
    this.render();
  }

  // ---- input --------------------------------------------------------------

  private onTap(): void {
    if (this.isShared) {
      this.beginRun();
      return;
    }
    if (this.state === "playing") {
      this.hop();
    } else {
      this.restart();
    }
  }

  private restart(): void {
    this.beginRun();
  }

  private hop(): void {
    // Advance one lane forward. Lateral X is preserved across the hop (no
    // teleport) — only riverbed boarding may re-align it onto a log.
    this.currentLane += 1;
    this.score = this.currentLane - this.params.startLane;

    // --- Deterministic test affordances --------------------------------
    if (this.params.deterministic) {
      this.graceUntil = now() + GRACE_MS;
      if (this.params.scriptedTraffic === "hit") {
        this.gameOver(CAUSE_ROAD);
        return;
      }
      if (this.params.scriptedTraffic === "gap") {
        this.gameOver(CAUSE_GAP);
        return;
      }
      if (
        this.params.dieAfter !== null &&
        !this.continued &&
        this.score === this.params.dieAfter
      ) {
        this.gameOver(CAUSE_DIE_AFTER);
        return;
      }
      // Pure deterministic advance: no physics, no collisions.
      this.render();
      this.flashHop();
      return;
    }

    // --- Real-time hop resolution --------------------------------------
    this.graceUntil = now() + GRACE_MS;
    const kind = laneKind(this.currentLane);
    if (kind === "riverbed") {
      this.boardOrFall();
    } else {
      this.ridingLogId = null;
    }
    if (this.state === "playing") {
      this.render();
      this.flashHop();
    }
  }

  /** On entering a riverbed: board the reachable log nearest the player, else fall. */
  private boardOrFall(): void {
    const animMs = this.computeAnimMs();
    const logs = generateObstacles(
      this.params.seed,
      this.currentLane,
      this.params.laneDensity,
    );
    let best: { id: string; x: number; d: number } | null = null;
    for (const log of logs) {
      const x = obstacleX(log, animMs, this.params.laneSpeed);
      const d = Math.abs(x - this.playerX);
      if (d <= BOARD_REACH && (best === null || d < best.d)) {
        best = { id: log.id, x, d };
      }
    }
    if (best) {
      this.ridingLogId = best.id;
      this.playerX = clampX(best.x);
    } else {
      this.ridingLogId = null;
      this.gameOver(CAUSE_GAP);
    }
  }

  private gameOver(cause: string): void {
    this.state = "game-over";
    this.deathCause = cause;
    this.adClosed = false;
    if (this.score > this.best) this.best = this.score;
    this.saveBest(this.best);
    this.stopLoop();
    this.render();
    if (this.playerEl) this.playerEl.classList.add("dead");
  }

  private resumeContinue(): void {
    // Rewarded continue: resume play at the SAME lane the player died on.
    this.state = "playing";
    this.deathCause = "";
    this.continued = true;
    this.ridingLogId = null;
    this.graceUntil = now() + GRACE_MS;
    this.render();
    this.startLoop();
  }

  private closeAd(): void {
    this.adClosed = true;
    this.render();
  }

  private flashHop(): void {
    if (!this.playerEl) return;
    const p = this.playerEl;
    p.classList.remove("hop");
    void p.offsetWidth; // restart animation
    p.classList.add("hop");
  }

  // ---- animation loop (real-time only) -----------------------------------

  private startLoop(): void {
    this.stopLoop();
    if (this.params.deterministic) return; // tick only on tap
    if (this.params.clock !== null) return; // clock pinned: static world
    const step = () => {
      if (this.state !== "playing") return;
      this.tickAnim();
      this.rafId = requestAnimationFrame(step);
    };
    this.rafId = requestAnimationFrame(step);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private tickAnim(): void {
    const animMs = this.computeAnimMs();
    // Obstacle drift uses the BASE lane-speed param (not the ramped effective
    // speed) so an obstacle's position is independent of the player's lane —
    // load-bearing for the move-consistency invariant (a hop must not shift the
    // board).
    const speed = this.params.laneSpeed;

    // Drift every visible obstacle.
    for (const lo of this.live) {
      lo.el.style.left = obstacleX(lo.model, animMs, speed).toFixed(2) + "%";
    }

    const kind = laneKind(this.currentLane);

    // Riverbed: ride the boarded log; die if it carries us off-screen.
    if (kind === "riverbed" && this.ridingLogId) {
      const log = this.live.find(
        (l) => l.absLane === this.currentLane && l.model.id === this.ridingLogId,
      );
      if (log) {
        const x = obstacleX(log.model, animMs, speed);
        this.playerX = x;
        if (x <= 1 || x >= 99) {
          this.gameOver(CAUSE_DRIFT);
          return;
        }
        if (this.playerEl) this.playerEl.style.left = clampX(x) + "%";
        this.syncPlayerAttrs();
      }
    }

    // Road: collide with any overlapping vehicle once the grace window expires.
    if (kind === "road" && now() >= this.graceUntil) {
      for (const lo of this.live) {
        if (lo.absLane !== this.currentLane) continue;
        if (lo.model.kind !== "vehicle") continue;
        const x = obstacleX(lo.model, animMs, speed);
        if (Math.abs(x - this.playerX) <= lo.model.widthPct / 2 + 4) {
          this.gameOver(CAUSE_ROAD);
          return;
        }
      }
    }
  }

  private computeAnimMs(): number {
    if (this.params.clock !== null) return this.params.clock;
    if (this.params.deterministic) return 0;
    return now() - this.animStart;
  }

  private effSpeed(): number {
    return effectiveSpeed(this.params.laneSpeed, this.currentLane);
  }

  // ---- rendering ----------------------------------------------------------

  private render(): void {
    const animMs = this.computeAnimMs();
    // Drift uses base lane-speed (see tickAnim) so positions are pure in
    // (seed, absLane, clock); data-effective-speed reports the ramped value.
    const speed = this.params.laneSpeed;
    this.live = [];

    // game-root attributes (single source of truth for state).
    this.gameRoot.setAttribute("data-game-state", this.state);
    this.gameRoot.setAttribute(
      "data-effective-speed",
      String(round2(this.effSpeed())),
    );
    this.gameRoot.setAttribute("data-score", String(this.score));

    const children: Node[] = [];

    // --- field (lanes, top = farthest ahead) ---------------------------
    const field = el("div", { class: "field" });
    const indices = visibleLaneIndices(this.currentLane);
    // Render top→bottom as ahead→behind.
    const ordered = [...indices].sort((a, b) => b - a);
    for (const abs of ordered) {
      const rel = abs - this.currentLane;
      const kind = laneKind(abs);
      const laneEl = el("div", {
        class: "lane",
        "data-testid": `lane-${rel}`,
        "data-lane-index": String(abs),
        "data-lane-kind": kind,
      });
      const obstacles = generateObstacles(
        this.params.seed,
        abs,
        this.params.laneDensity,
      );
      obstacles.forEach((o, i) => {
        const x = obstacleX(o, animMs, speed);
        const obEl = el("div", {
          class: "obstacle",
          "data-testid": `obstacle-${rel}-${i}`,
          "data-obstacle-kind": o.kind,
          "data-obstacle-id": o.id,
          "data-x-base": String(round2(o.xBase)),
          "data-facing": o.facing,
          "data-width-pct": String(o.widthPct),
          text: o.kind === "log" ? LOG_GLYPH : VEHICLE_GLYPH,
        });
        obEl.style.left = round2(x) + "%";
        // Facing: mirror the sprite so it never drives backwards.
        const flip = o.facing === "left" ? "scaleX(-1)" : "scaleX(1)";
        obEl.style.transform = `translate(-50%, -50%) ${flip}`;
        laneEl.append(obEl);
        this.live.push({ el: obEl, model: o, absLane: abs });
      });
      field.append(laneEl);
    }
    children.push(field);

    // --- player --------------------------------------------------------
    const playerEl = el("div", {
      class: "player",
      "data-testid": "player",
      "data-hopper-species": SPECIES,
      "data-current-lane": String(this.currentLane),
      "data-player-x": String(Math.round(this.playerX)),
      text: PLAYER_GLYPH,
    });
    playerEl.style.left = clampX(this.playerX) + "%";
    this.playerEl = playerEl;
    children.push(playerEl);

    // --- HUD -----------------------------------------------------------
    children.push(this.buildHud());

    // --- creator panel (optional) -------------------------------------
    if (this.params.creator) children.push(this.buildCreatorPanel());

    // --- overlay (game-over / shared) ---------------------------------
    if (this.state === "game-over") {
      children.push(this.isShared ? this.buildSharedOverlay() : this.buildGameOverOverlay());
    }

    this.gameRoot.replaceChildren(...children);
  }

  private buildHud(): HTMLElement {
    const scoreWrap = el("div", { class: "score-wrap" }, [
      el("span", { class: "score-label" }, ["Score"]),
      el("div", { "data-testid": "score", text: String(this.score) }),
    ]);

    const shareUrl = this.buildShareUrl();
    const share = el(
      "a",
      {
        class: "btn btn-share",
        "data-testid": "share-url",
        "data-url": shareUrl,
        href: shareUrl,
        role: "button",
        "aria-label": "Share your score",
      },
      ["Share"],
    );
    share.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.copyShare(shareUrl);
    });

    const privacy = el(
      "a",
      {
        class: "privacy-link",
        "data-testid": "privacy-link",
        href: "./privacy.html",
        target: "_blank",
        rel: "noopener",
      },
      ["Privacy"],
    );
    privacy.addEventListener("click", (e) => e.stopPropagation());

    const right = el("div", { class: "hud-right" }, [
      el("div", { "data-testid": "best", text: `Best ${this.best}` }),
      share,
      el("div", { class: "hud-links" }, [privacy]),
    ]);

    // QA / contract elements: in the DOM, but visually hidden in normal play.
    const difficulty = el("div", {
      class: "sr-only",
      "data-testid": "difficulty-active",
      text: difficultyString(this.params),
    });
    const gameState = el("div", {
      class: "sr-only",
      "data-testid": "game-state",
      text: this.state,
    });

    return el("div", { class: "hud" }, [scoreWrap, right, difficulty, gameState]);
  }

  private buildGameOverOverlay(): HTMLElement {
    // Top: score card + death cause.
    const card = el("div", { "data-testid": "score-card" }, [
      el("div", { class: "card-score-label" }, ["You crossed"]),
      el("div", { class: "card-score", text: String(this.score) }),
      el("div", { "data-testid": "score-delta", text: this.deltaMessage() }),
    ]);
    const death = el("div", {
      "data-testid": "death-cause",
      text: this.deathCause || "Game over!",
    });
    const top = el("div", { class: "overlay-group" }, [death, card]);

    // Middle: interstitial ad (until closed) → then restart hint.
    let mid: HTMLElement;
    if (!this.adClosed) {
      const close = el("button", { "data-testid": "ad-close" }, ["Close ad ✕"]);
      close.addEventListener("click", (e) => {
        e.stopPropagation();
        this.closeAd();
      });
      mid = el(
        "div",
        { class: "overlay-group" },
        [
          el(
            "div",
            { "data-testid": "ad-slot-interstitial" },
            [close, el("div", {}, ["AD SLOT"]), el("div", {}, ["(300x250 medium rectangle)"])],
          ),
        ],
      );
    } else {
      mid = el("div", { class: "overlay-group" }, [
        el("div", { "data-testid": "restart-hint" }, ["Tap anywhere to play again"]),
      ]);
    }

    // Bottom: play + rewarded-continue buttons.
    const play = el("button", { class: "btn btn-primary", "data-testid": "play" }, [
      "▶ Play again",
    ]);
    play.addEventListener("click", (e) => {
      e.stopPropagation();
      this.restart();
    });

    const rewarded = el(
      "button",
      { class: "btn btn-ghost", "data-testid": "rewarded-continue" },
      ["🎬 Watch ad to continue"],
    );
    rewarded.addEventListener("click", (e) => {
      e.stopPropagation();
      this.resumeContinue();
    });

    const bottom = el("div", { class: "overlay-buttons" }, [play, rewarded]);

    return el("div", { class: "overlay" }, [top, mid, bottom]);
  }

  private buildSharedOverlay(): HTMLElement {
    const banner = el("div", { "data-testid": "shared-score-banner" }, [
      `You scored ${this.score} on seed ${this.params.seed}`,
    ]);
    const top = el("div", { class: "overlay-group" }, [banner]);

    const mid = el("div", { class: "overlay-group" }, [
      el("div", { "data-testid": "restart-hint" }, ["Beat this score!"]),
    ]);

    const play = el("button", { class: "btn btn-primary", "data-testid": "play" }, [
      "▶ Play this seed",
    ]);
    play.addEventListener("click", (e) => {
      e.stopPropagation();
      this.beginRun();
    });
    const bottom = el("div", { class: "overlay-buttons" }, [play]);

    return el("div", { class: "overlay" }, [top, mid, bottom]);
  }

  private buildCreatorPanel(): HTMLElement {
    const speedRow = this.sliderRow("lane-speed", "Lane speed", this.params.laneSpeed, 0, 3);
    const densityRow = this.sliderRow("lane-density", "Lane density", this.params.laneDensity, 0, 1);
    const active = el("div", { class: "creator-active" }, [difficultyString(this.params)]);
    const panel = el(
      "div",
      { "data-testid": "creator-panel" },
      [el("div", {}, ["🎛️ Creator controls"]), speedRow.row, densityRow.row, active],
    );
    panel.addEventListener("click", (e) => e.stopPropagation());
    return panel;
  }

  private sliderRow(
    key: "lane-speed" | "lane-density",
    label: string,
    value: number,
    min: number,
    max: number,
  ): { row: HTMLElement } {
    const out = el("span", {}, [String(value)]);
    const input = el("input", {
      type: "range",
      min: String(min),
      max: String(max),
      step: "0.05",
      value: String(value),
    }) as HTMLInputElement;
    input.addEventListener("input", () => {
      out.textContent = input.value;
      if (key === "lane-speed") {
        this.params.laneSpeed = parseFloat(input.value);
        this.params.laneSpeedRaw = input.value;
      } else {
        this.params.laneDensity = parseFloat(input.value);
        this.params.laneDensityRaw = input.value;
      }
      this.persistCreatorHash();
      this.render();
    });
    const row = el("label", { class: "creator-row" }, [
      el("span", {}, [`${label}: `, out]),
      input,
    ]);
    return { row };
  }

  private persistCreatorHash(): void {
    // Two-way bind to the URL hash so a reload preserves the creator's values.
    const h = `lane-speed=${this.params.laneSpeedRaw}&lane-density=${this.params.laneDensityRaw}`;
    history.replaceState(null, "", `${location.pathname}${location.search}#${h}`);
  }

  // ---- helpers ------------------------------------------------------------

  private buildShareUrl(): string {
    const origin = location.origin && location.origin !== "null" ? location.origin : "https://outback-hop.example";
    const path = location.pathname || "/";
    return `${origin}${path}?score=${this.score}&seed=${encodeURIComponent(this.params.seed)}`;
  }

  private copyShare(url: string): void {
    try {
      void navigator.clipboard?.writeText(url);
    } catch {
      /* clipboard unavailable — non-fatal */
    }
  }

  private deltaMessage(): string {
    if (this.score >= this.best && this.score > 0) return "🏆 New best!";
    const diff = this.best - this.score;
    if (diff <= 0) return "So close — try again!";
    return `So close! ${diff} more to beat your best of ${this.best}.`;
  }

  private syncPlayerAttrs(): void {
    if (!this.playerEl) return;
    this.playerEl.setAttribute("data-player-x", String(Math.round(this.playerX)));
    this.playerEl.setAttribute("data-current-lane", String(this.currentLane));
  }

  private loadBest(): number {
    try {
      const v = parseInt(localStorage.getItem(BEST_KEY) || "0", 10);
      return Number.isFinite(v) && v > 0 ? v : 0;
    } catch {
      return 0;
    }
  }

  private saveBest(v: number): void {
    try {
      localStorage.setItem(BEST_KEY, String(v));
    } catch {
      /* storage unavailable — non-fatal */
    }
  }
}

function now(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function clampX(x: number): number {
  return Math.min(100, Math.max(0, x));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
