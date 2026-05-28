// The hopper game: state machine + DOM rendering + the (test-only) deterministic
// mode and the real-time drift/collision loop.
//
// Species: KANGAROO (outback desert). Road hazards are jeeps / road-trains;
// "gap" lanes are drying riverbeds crossed by riding logs. Deliberately NOT a
// frog / Frogger clone.

import { difficultyString, type GameParams } from "./params.js";
import { buildShareUrl, sharedBannerText } from "./share.js";
import {
  generateObstacles,
  laneKind,
  visibleLanes,
  VIEW_AHEAD,
  VISIBLE_LANES,
  type Obstacle,
} from "./world.js";

const SPECIES = "kangaroo";
const PLAYER_GLYPH = "🦘";

const GRACE_MS = 1000; // lane-entry grace before road hit-boxes arm
const LOG_REACH = 32; // how far from center a log can be and still be boardable
const BASE_DRIFT = 16; // percent-of-lane per second at lane-speed 1
const PLAYER_HALF = 6; // player hit-box half-width in lane-percent

const VEHICLE_PX = 44;
const LOG_PX = 64;

const DEATH_DIE_AFTER = "The outback claimed your hop!";
const DEATH_SPLASH = "Splash! You missed the log.";
const DEATH_DRIFT = "Carried off the riverbed!";
const DEATH_ROAD = "Squashed by a road-train!";

type Status = "playing" | "game-over";

interface ActiveObstacle {
  o: Obstacle;
  el: HTMLElement;
  abs: number;
}

function must<T extends Element>(root: ParentNode, selector: string): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`missing element: ${selector}`);
  return el;
}

export class Game {
  private readonly params: GameParams;
  private readonly mount: HTMLElement;

  private status: Status = "playing";
  private worldLane: number;
  private score = 0;
  private playerX: number;
  private deathCause = "";
  private interstitialDismissed = false;
  private sharedOpen: boolean;

  private ridingLog: Obstacle | null = null;
  private graceUntil = 0;

  private readonly obstacleCache = new Map<number, Obstacle[]>();
  private activeObstacles: ActiveObstacle[] = [];

  private lastFrame = 0;

  // Cached DOM refs.
  private gameRoot!: HTMLElement;
  private lanesEl!: HTMLElement;
  private playerEl!: HTMLElement;
  private scoreEl!: HTMLElement;
  private gameStateEl!: HTMLElement;
  private difficultyEl!: HTMLElement;
  private shareBtn!: HTMLElement;
  private gameoverOverlay!: HTMLElement;
  private deathCauseEl!: HTMLElement;
  private goScoreEl!: HTMLElement;
  private interstitialEl!: HTMLElement;
  private sharedOverlay: HTMLElement | null = null;

  constructor(params: GameParams, mount: HTMLElement) {
    this.params = params;
    this.mount = mount;
    this.worldLane = params.startLane;
    this.playerX = params.deterministic ? params.startX : 50;
    this.sharedOpen = params.sharedScore !== null;

    this.buildShell();
    this.attachEvents();
    this.render();

    // Real-time drift/collision only runs outside deterministic mode.
    if (!params.deterministic) this.startLoop();
  }

  // ---- Shell ----------------------------------------------------------------

  private buildShell(): void {
    this.mount.innerHTML = `
      <div data-testid="game-root" class="game-root" data-game-state="playing">
        <div class="lanes"></div>
        <div data-testid="player" class="player" data-hopper-species="${SPECIES}"
             data-current-lane="0" data-player-x="50"><span class="player-glyph">${PLAYER_GLYPH}</span></div>
        <div data-testid="hop" class="hop-zone" aria-hidden="true">TAP TO HOP</div>
      </div>

      <div class="hud">
        <div class="hud-score-box">
          <span class="hud-label">SCORE</span>
          <span data-testid="score" class="hud-score">0</span>
        </div>
        <button type="button" data-testid="share-url" class="btn share-btn" data-url="">Share score</button>
      </div>

      <div data-testid="ad-slot-banner" class="ad-banner" style="width:320px;height:50px;">AD SLOT (320x50 banner)</div>

      <div data-testid="game-state" class="sr-only">playing</div>
      <div data-testid="difficulty-active" class="sr-only"></div>

      <div class="gameover-overlay is-hidden">
        <div class="go-head">
          <div class="go-title">Game Over</div>
          <div data-testid="death-cause" class="death-cause"></div>
          <div class="go-score">Score <b class="go-score-value">0</b></div>
          <button type="button" data-testid="play" class="btn play-btn">Play again</button>
          <div data-testid="restart-hint" class="restart-hint">…or tap anywhere to restart</div>
        </div>
        <div data-testid="ad-slot-interstitial" class="ad-interstitial" style="width:300px;height:250px;">
          <div>AD SLOT (300x250 medium rectangle)</div>
          <button type="button" data-testid="ad-close" class="btn ad-close">Close ad</button>
        </div>
      </div>
    `;

    this.gameRoot = must(this.mount, '[data-testid="game-root"]');
    this.lanesEl = must(this.mount, ".lanes");
    this.playerEl = must(this.mount, '[data-testid="player"]');
    this.scoreEl = must(this.mount, '[data-testid="score"]');
    this.gameStateEl = must(this.mount, '[data-testid="game-state"]');
    this.difficultyEl = must(this.mount, '[data-testid="difficulty-active"]');
    this.shareBtn = must(this.mount, '[data-testid="share-url"]');
    this.gameoverOverlay = must(this.mount, ".gameover-overlay");
    this.deathCauseEl = must(this.mount, '[data-testid="death-cause"]');
    this.goScoreEl = must(this.mount, ".go-score-value");
    this.interstitialEl = must(this.mount, '[data-testid="ad-slot-interstitial"]');

    // Player vertical band is fixed at relative lane 0.
    this.playerEl.style.top = `${(VIEW_AHEAD / VISIBLE_LANES) * 100}%`;
    this.playerEl.style.height = `${(1 / VISIBLE_LANES) * 100}%`;

    if (this.params.sharedScore !== null) this.buildSharedOverlay(this.params.sharedScore);
    if (this.params.creator) this.buildCreatorPanel();
  }

  private buildSharedOverlay(score: number): void {
    const overlay = document.createElement("div");
    overlay.className = "shared-overlay";

    const card = document.createElement("div");
    card.className = "shared-card";

    const banner = document.createElement("div");
    banner.className = "shared-score-banner";
    banner.setAttribute("data-testid", "shared-score-banner");
    banner.textContent = sharedBannerText(score, this.params.seed);

    const sub = document.createElement("div");
    sub.className = "shared-sub";
    sub.textContent = "Tap Play to take on this seed yourself.";

    const play = document.createElement("button");
    play.type = "button";
    play.className = "btn";
    play.setAttribute("data-testid", "play");
    play.textContent = "Play";
    play.addEventListener("click", (e) => {
      e.stopPropagation();
      this.dismissShared();
    });

    card.append(banner, sub, play);
    overlay.appendChild(card);
    this.mount.appendChild(overlay);
    this.sharedOverlay = overlay;
  }

  private buildCreatorPanel(): void {
    const panel = document.createElement("div");
    panel.className = "creator-panel";
    panel.setAttribute("data-testid", "creator-panel");
    panel.innerHTML = `
      <h2>CREATOR CONTROLS</h2>
      <div class="creator-row">
        <label>Speed</label>
        <input type="range" min="0" max="3" step="0.1" class="creator-speed" />
        <span class="creator-speed-val"></span>
      </div>
      <div class="creator-row">
        <label>Density</label>
        <input type="range" min="0" max="1" step="0.05" class="creator-density" />
        <span class="creator-density-val"></span>
      </div>
      <div class="creator-readout"></div>
    `;
    this.mount.appendChild(panel);

    const speed = must<HTMLInputElement>(panel, ".creator-speed");
    const density = must<HTMLInputElement>(panel, ".creator-density");
    const speedVal = must<HTMLElement>(panel, ".creator-speed-val");
    const densityVal = must<HTMLElement>(panel, ".creator-density-val");
    const readout = must<HTMLElement>(panel, ".creator-readout");

    speed.value = String(this.params.laneSpeed);
    density.value = String(this.params.laneDensity);

    const sync = (commit: boolean) => {
      this.params.laneSpeed = Number(speed.value);
      this.params.laneDensity = Number(density.value);
      this.params.laneSpeedRaw = speed.value;
      this.params.laneDensityRaw = density.value;
      speedVal.textContent = speed.value;
      densityVal.textContent = density.value;
      readout.textContent = difficultyString(this.params);
      // Density change re-seeds obstacle layout.
      this.obstacleCache.clear();
      this.render();
      if (commit) {
        const url = new URL(window.location.href);
        url.searchParams.set("lane-speed", speed.value);
        url.searchParams.set("lane-density", density.value);
        url.searchParams.set("seed", this.params.seed);
        url.searchParams.set("creator", "1");
        window.history.replaceState(null, "", url.toString());
      }
    };
    speed.addEventListener("input", () => sync(false));
    density.addEventListener("input", () => sync(false));
    speed.addEventListener("change", () => sync(true));
    density.addEventListener("change", () => sync(true));
    // Surface the difficulty string visibly for creators.
    this.difficultyEl.classList.remove("sr-only");
    sync(false);
  }

  // ---- Events ---------------------------------------------------------------

  private attachEvents(): void {
    this.gameRoot.addEventListener("click", () => this.onTap());
    window.addEventListener("keydown", (e) => {
      if (e.code === "Space" || e.key === " ") {
        e.preventDefault();
        this.onTap();
      }
    });

    this.shareBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const url = this.shareBtn.getAttribute("data-url") ?? "";
      if (navigator.clipboard && url) void navigator.clipboard.writeText(url).catch(() => undefined);
    });

    const playBtn = must<HTMLButtonElement>(this.gameoverOverlay, '[data-testid="play"]');
    playBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.restart();
    });

    const adClose = must<HTMLButtonElement>(this.gameoverOverlay, '[data-testid="ad-close"]');
    adClose.addEventListener("click", (e) => {
      e.stopPropagation();
      this.closeAd();
    });
  }

  private onTap(): void {
    if (this.sharedOpen) {
      this.dismissShared();
      return;
    }
    if (this.status === "playing") this.hop();
    else this.restart();
  }

  // ---- State transitions ----------------------------------------------------

  private hop(): void {
    if (this.status !== "playing") return;
    this.worldLane += 1;
    this.score = this.worldLane - this.params.startLane;

    if (this.params.deterministic) {
      // No physics: lateral position preserved, no collisions computed.
      this.pruneCache();
      if (this.params.dieAfter !== null && this.score >= this.params.dieAfter) {
        this.die(DEATH_DIE_AFTER);
        return;
      }
      this.render();
      return;
    }

    if (this.resolveLanding()) return; // died boarding a riverbed
    this.graceUntil = this.now() + GRACE_MS;
    this.pruneCache();
    this.render();
  }

  /**
   * Real-time landing resolution. Bank/grass/road preserve X; riverbed boards a
   * log. Returns true if the hop ended the run (a missed log).
   */
  private resolveLanding(): boolean {
    this.ridingLog = null;
    if (laneKind(this.worldLane) !== "riverbed") return false;
    const logs = this.obstaclesFor(this.worldLane).filter((o) => o.kind === "log");
    let best: Obstacle | null = null;
    let bestDist = Infinity;
    for (const log of logs) {
      const d = Math.abs(log.currentX - this.playerX);
      if (d < bestDist) {
        bestDist = d;
        best = log;
      }
    }
    if (!best || bestDist > LOG_REACH) {
      this.die(DEATH_SPLASH);
      return true;
    }
    this.ridingLog = best;
    this.playerX = best.currentX; // re-align onto the log we boarded
    return false;
  }

  private die(cause: string): void {
    this.status = "game-over";
    this.deathCause = cause;
    this.interstitialDismissed = false;
    this.ridingLog = null;
    this.render();
  }

  private restart(): void {
    this.worldLane = this.params.startLane;
    this.score = 0;
    this.playerX = this.params.deterministic ? this.params.startX : 50;
    this.status = "playing";
    this.deathCause = "";
    this.interstitialDismissed = false;
    this.ridingLog = null;
    this.graceUntil = this.now() + GRACE_MS;
    this.render();
  }

  private closeAd(): void {
    this.interstitialDismissed = true;
    this.render();
  }

  private dismissShared(): void {
    this.sharedOpen = false;
    this.render();
  }

  // ---- Obstacle cache -------------------------------------------------------

  private obstaclesFor(abs: number): Obstacle[] {
    let obstacles = this.obstacleCache.get(abs);
    if (!obstacles) {
      obstacles = generateObstacles(this.params.seed, abs, this.params.laneDensity);
      this.obstacleCache.set(abs, obstacles);
    }
    return obstacles;
  }

  private pruneCache(): void {
    const lo = this.worldLane - 4;
    const hi = this.worldLane + VIEW_AHEAD + 2;
    for (const key of this.obstacleCache.keys()) {
      if (key < lo || key > hi) this.obstacleCache.delete(key);
    }
  }

  // ---- Render ---------------------------------------------------------------

  private render(): void {
    this.gameRoot.dataset.gameState = this.status;
    this.gameRoot.dataset.score = String(this.score);
    this.gameStateEl.textContent = this.status;
    this.difficultyEl.textContent = difficultyString(this.params);
    this.scoreEl.textContent = String(this.score);

    this.playerEl.dataset.currentLane = String(this.worldLane);
    this.playerEl.dataset.playerX = String(Math.round(this.playerX));
    this.playerEl.style.left = `${this.playerX}%`;
    this.playerEl.style.transform = "translateX(-50%)";

    this.renderLanes();

    const origin = window.location.origin && window.location.origin !== "null"
      ? window.location.origin
      : "https://outback-hopper.example";
    this.shareBtn.setAttribute("data-url", buildShareUrl(origin, this.score, this.params.seed));

    const gameOver = this.status === "game-over";
    this.gameoverOverlay.classList.toggle("is-hidden", !gameOver);
    this.deathCauseEl.textContent = this.deathCause;
    this.goScoreEl.textContent = String(this.score);
    this.interstitialEl.classList.toggle("is-hidden", !(gameOver && !this.interstitialDismissed));

    if (this.sharedOverlay) this.sharedOverlay.classList.toggle("is-hidden", !this.sharedOpen);
  }

  private renderLanes(): void {
    this.activeObstacles = [];
    const frag = document.createDocumentFragment();

    for (const lane of visibleLanes(this.worldLane)) {
      const laneEl = document.createElement("div");
      laneEl.className = "lane";
      laneEl.setAttribute("data-testid", `lane-${lane.rel}`);
      laneEl.setAttribute("data-lane-kind", lane.kind);

      const obstacles = this.obstaclesFor(lane.abs);
      obstacles.forEach((o, i) => {
        const el = document.createElement("div");
        el.className = "obstacle";
        el.setAttribute("data-testid", `obstacle-${lane.rel}-${i}`);
        el.setAttribute("data-obstacle-kind", o.kind);
        el.setAttribute("data-width-pct", String(o.widthPct));
        el.textContent = o.glyph;
        if (o.kind === "vehicle") {
          el.setAttribute("data-facing", o.facing);
          // Distinct sprite per direction so cars never look like they drive backwards.
          el.style.transform = o.facing === "right" ? "scaleX(-1)" : "scaleX(1)";
        }
        const halfPx = (o.kind === "log" ? LOG_PX : VEHICLE_PX) / 2;
        el.style.left = `calc(${o.currentX}% - ${halfPx}px)`;
        laneEl.appendChild(el);
        this.activeObstacles.push({ o, el, abs: lane.abs });
      });

      frag.appendChild(laneEl);
    }

    this.lanesEl.replaceChildren(frag);
  }

  // ---- Real-time loop -------------------------------------------------------

  private now(): number {
    return typeof performance !== "undefined" ? performance.now() : 0;
  }

  private startLoop(): void {
    if (typeof requestAnimationFrame === "undefined") return;
    this.graceUntil = this.now() + GRACE_MS;
    const frame = (now: number): void => {
      const dt = this.lastFrame ? Math.min(0.05, (now - this.lastFrame) / 1000) : 0;
      this.lastFrame = now;
      this.tick(dt, now);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  private tick(dt: number, now: number): void {
    if (dt > 0) {
      const speed = this.params.laneSpeed;
      for (const a of this.activeObstacles) {
        const dir = a.o.facing === "right" ? 1 : -1;
        let x = a.o.currentX + dir * BASE_DRIFT * a.o.speedMul * speed * dt;
        if (x > 115) x = -15;
        else if (x < -15) x = 115;
        a.o.currentX = x;
        const halfPx = (a.o.kind === "log" ? LOG_PX : VEHICLE_PX) / 2;
        a.el.style.left = `calc(${x}% - ${halfPx}px)`;
      }
    }

    if (this.status !== "playing") return;

    if (this.ridingLog) {
      this.playerX = this.ridingLog.currentX;
      this.playerEl.style.left = `${this.playerX}%`;
      this.playerEl.dataset.playerX = String(Math.round(this.playerX));
      if (this.playerX < 0 || this.playerX > 100) {
        this.die(DEATH_DRIFT);
        return;
      }
    }

    if (now >= this.graceUntil && laneKind(this.worldLane) === "road") {
      for (const a of this.activeObstacles) {
        if (a.abs === this.worldLane && a.o.kind === "vehicle") {
          if (Math.abs(a.o.currentX - this.playerX) < a.o.widthPct / 2 + PLAYER_HALF) {
            this.die(DEATH_ROAD);
            return;
          }
        }
      }
    }
  }
}
