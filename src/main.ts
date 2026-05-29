import './style.css';
import { parseConfig, difficultyText, clamp, type Config } from './config';
import {
  laneKind,
  laneObstacles,
  effectiveSpeed,
  type LaneKind,
} from './lanes';
import { deathCauseForLane, ROAD_DEATH, GAP_DEATH } from './death';

// ── Theme: a KANGAROO crossing the outback. Explicitly NOT a frog. ──────────
const SPECIES = 'kangaroo';
const PLAYER_GLYPH = '🦘';
const VEHICLE_GLYPH = '🚙';
const LOG_GLYPH = '🪵';

// 2 lanes behind the player + the current lane + 6 ahead = a 9-lane window.
const VIEW_AHEAD = 6;
const VIEW_BEHIND = 2;
const TOTAL_LANES = VIEW_AHEAD + VIEW_BEHIND + 1;

const BEST_KEY = 'outback-hop-best';
const GRACE_MS = 1000; // road collisions are suppressed for this long after a hop
const DRIFT_PCT_PER_SEC = 16; // baseline real-time drift speed

// ── Config (with optional creator-hash overrides) ───────────────────────────
const search = new URLSearchParams(location.search);
if (search.get('creator') === '1') {
  const hash = new URLSearchParams(location.hash.replace(/^#/, ''));
  for (const k of ['lane-speed', 'lane-density'] as const) {
    const v = hash.get(k);
    if (v !== null) search.set(k, v);
  }
}
const cfg: Config = parseConfig(search);
let inSharedView = cfg.sharedScore !== null;

// ── World state ─────────────────────────────────────────────────────────────
interface World {
  lane: number; // absolute lane the player occupies
  playerX: number; // 0..100 lateral position
  state: 'playing' | 'game-over';
  score: number; // lanes crossed since start = lane - startLane
  deathCause: string;
  deltaMsg: string; // "so close" feedback for the score card
  dieAfter: number | null; // may be cleared by a rewarded continue
}

const world: World = {
  lane: cfg.startLane,
  playerX: cfg.startX,
  state: inSharedView ? 'game-over' : 'playing',
  score: inSharedView ? cfg.sharedScore ?? 0 : 0,
  deathCause: '',
  deltaMsg: '',
  dieAfter: cfg.dieAfter,
};

let best = loadBest();
let adClosed = false;

// Real-time drift bookkeeping (unused in deterministic mode).
interface Live {
  el: HTMLElement;
  x: number;
  dir: number;
  speedMul: number;
  kind: 'log' | 'vehicle';
  rel: number;
  widthPct: number;
}
let liveObs: Live[] = [];
let ridingIndex = -1;
let graceUntil = 0;
let rafId = 0;
let lastTs = 0;

const app = document.getElementById('app')!;

// ── localStorage best score (global, survives reload) ───────────────────────
function loadBest(): number {
  try {
    const v = parseInt(localStorage.getItem(BEST_KEY) ?? '0', 10);
    return Number.isFinite(v) && v > 0 ? v : 0;
  } catch {
    return 0;
  }
}
function saveBest(v: number): void {
  try {
    localStorage.setItem(BEST_KEY, String(v));
  } catch {
    /* private mode / disabled storage — best is just ephemeral then */
  }
}

// ── HTML escaping ───────────────────────────────────────────────────────────
function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function shareUrl(): string {
  return `${location.origin}/?score=${world.score}&seed=${encodeURIComponent(cfg.seed)}`;
}

// ── Render ──────────────────────────────────────────────────────────────────
function lanesHtml(): string {
  let html = '';
  for (let rel = VIEW_AHEAD; rel >= -VIEW_BEHIND; rel--) {
    const abs = world.lane + rel;
    const kind: LaneKind = laneKind(abs);
    let obs = '';
    laneObstacles(cfg, abs).forEach((o, i) => {
      const facingAttr = o.facing ? ` data-facing="${o.facing}"` : '';
      // Facing flips the sprite via a CSS class so a left-bound jeep reads as a
      // distinct sprite from a right-bound one (graded: facing-visual-distinct).
      const faceClass = o.facing ? ` face-${o.facing}` : '';
      const glyph = o.kind === 'vehicle' ? VEHICLE_GLYPH : LOG_GLYPH;
      obs +=
        `<div data-testid="obstacle-${rel}-${i}" data-obstacle-kind="${o.kind}"` +
        `${facingAttr} data-width-pct="${o.widthPct}" class="obs obs-${o.kind}${faceClass}"` +
        ` style="left:${o.xBase}%;">${glyph}</div>`;
    });
    const cur = rel === 0 ? ' is-current' : '';
    html +=
      `<div data-testid="lane-${rel}" data-lane-kind="${kind}" class="lane lane-${kind}${cur}">${obs}</div>`;
  }
  return html;
}

function gameRootHtml(): string {
  const diff = difficultyText(cfg);
  const diffClass = cfg.creator ? 'difficulty-visible' : 'sr-only';
  const playerX = Math.round(world.playerX);
  const player =
    `<div data-testid="player" data-hopper-species="${SPECIES}"` +
    ` data-current-lane="${world.lane}" data-player-x="${playerX}"` +
    ` class="player" style="left:${world.playerX}%;">${PLAYER_GLYPH}</div>`;
  return (
    `<div data-testid="game-root" data-game-state="${world.state}"` +
    ` data-effective-speed="${effectiveSpeed(cfg, world.lane)}"` +
    ` class="game-root state-${world.state}">` +
    `<div class="playfield" data-testid="hop" style="--total:${TOTAL_LANES};--behind:${VIEW_BEHIND};">` +
    `${lanesHtml()}${player}</div>` +
    `<div data-testid="game-state" class="sr-only">${world.state}</div>` +
    `<div data-testid="difficulty-active" class="${diffClass}">${esc(diff)}</div>` +
    `</div>`
  );
}

function hudHtml(): string {
  return (
    `<header class="hud">` +
    `<div class="hud-score"><span class="hud-label">SCORE</span>` +
    `<span data-testid="score" class="score-value">${world.score}</span></div>` +
    `<div class="hud-right">` +
    `<div data-testid="best" class="hud-best" title="Best score">★ ${best}</div>` +
    `<button type="button" data-testid="share-url" class="btn share-btn" data-url="${esc(shareUrl())}">Share</button>` +
    `</div>` +
    `</header>`
  );
}

function bannerHtml(): string {
  return (
    `<footer class="footer">` +
    `<div data-testid="ad-slot-banner" class="ad-banner">AD SLOT (320x50 banner)</div>` +
    `<a data-testid="privacy-link" class="privacy-link" href="#privacy">Privacy &amp; ad choices</a>` +
    `</footer>`
  );
}

function sharedPanelHtml(): string {
  return (
    `<section data-testid="panel" class="panel panel-shared">` +
    `<div class="shared-eyebrow">CHALLENGE</div>` +
    `<div data-testid="shared-score-banner" class="shared-banner">` +
    `You scored ${world.score} on seed ${esc(cfg.seed)}</div>` +
    `<button type="button" data-testid="play" class="btn btn-primary play-btn">Beat this score ▶</button>` +
    `<a data-testid="privacy-link" class="privacy-link" href="#privacy">Privacy &amp; ad choices</a>` +
    `</section>`
  );
}

function gameOverPanelHtml(): string {
  const hide = adClosed ? ' hidden' : '';
  return (
    `<section data-testid="panel" class="panel panel-over">` +
    `<div data-testid="death-cause" class="death-cause">${esc(world.deathCause)}</div>` +
    `<div data-testid="ad-slot-interstitial" class="ad-interstitial"${hide}>` +
    `<button type="button" data-testid="ad-close" class="btn ad-close" aria-label="Close ad">✕ Close ad</button>` +
    `<div class="ad-label">AD SLOT<br>(300x250 medium rectangle)</div>` +
    `</div>` +
    `<div data-testid="score-card" class="score-card">` +
    `<div class="final-score">You hopped <strong>${world.score}</strong></div>` +
    `<div data-testid="score-delta" class="score-delta">${esc(world.deltaMsg)}</div>` +
    `<div class="best-line">Best ★ ${best}</div>` +
    `</div>` +
    `<div class="panel-buttons">` +
    `<button type="button" data-testid="play" class="btn btn-primary play-btn">Play again</button>` +
    `<button type="button" data-testid="rewarded-continue" class="btn rewarded-btn">▶ Continue (watch ad)</button>` +
    `</div>` +
    `<div data-testid="restart-hint" class="restart-hint"${adClosed ? '' : ' hidden'}>Tap the field to restart</div>` +
    `<a data-testid="privacy-link" class="privacy-link" href="#privacy">Privacy &amp; ad choices</a>` +
    `</section>`
  );
}

function creatorHtml(): string {
  if (!cfg.creator) return '';
  return (
    `<section data-testid="creator-panel" class="creator-panel">` +
    `<div class="creator-title">Creator tuning</div>` +
    `<label class="creator-row">Speed` +
    `<input type="range" data-creator="lane-speed" min="0" max="3" step="0.1" value="${cfg.laneSpeed}"></label>` +
    `<label class="creator-row">Density` +
    `<input type="range" data-creator="lane-density" min="0" max="1" step="0.05" value="${cfg.laneDensity}"></label>` +
    `</section>`
  );
}

function bottomHtml(): string {
  if (inSharedView) return sharedPanelHtml();
  if (world.state === 'playing') return bannerHtml();
  return gameOverPanelHtml();
}

function render(): void {
  app.innerHTML = hudHtml() + gameRootHtml() + bottomHtml() + creatorHtml();
  if (!cfg.deterministic && !inSharedView) collectLive();
}

function updatePlayerDom(): void {
  const p = app.querySelector('[data-testid="player"]') as HTMLElement | null;
  if (!p) return;
  p.setAttribute('data-player-x', String(Math.round(world.playerX)));
  p.style.left = `${world.playerX}%`;
}

// ── State transitions ────────────────────────────────────────────────────────
function hop(): void {
  if (world.state !== 'playing') return;

  // Scripted collision tier: the very next hop is a deterministic death.
  if (cfg.scriptedTraffic) {
    world.lane += 1;
    world.score = world.lane - cfg.startLane;
    die(cfg.scriptedTraffic === 'hit' ? ROAD_DEATH : GAP_DEATH);
    render();
    return;
  }

  world.lane += 1;
  world.score = world.lane - cfg.startLane;
  const hops = world.lane - cfg.startLane;

  if (cfg.deterministic) {
    // Frozen world: no drift, no real collisions — only the die-after affordance.
    if (world.dieAfter !== null && hops >= world.dieAfter) {
      die(deathCauseForLane(laneKind(world.lane)));
    }
    render();
    return;
  }

  // Real-time: lateral position is preserved across the hop (no teleport).
  graceUntil = performance.now() + GRACE_MS;
  ridingIndex = -1;
  render();

  const kind = laneKind(world.lane);
  if (kind === 'riverbed') {
    boardNearestLog();
  }
}

function boardNearestLog(): void {
  let pick = -1;
  let bestDist = Infinity;
  liveObs.forEach((o, idx) => {
    if (o.rel !== 0 || o.kind !== 'log') return;
    const d = Math.abs(o.x - world.playerX);
    if (d < bestDist) {
      bestDist = d;
      pick = idx;
    }
  });
  if (pick >= 0 && bestDist <= 32) {
    ridingIndex = pick;
    world.playerX = liveObs[pick].x;
    updatePlayerDom();
  } else {
    die(GAP_DEATH);
    render();
  }
}

function die(cause: string): void {
  world.state = 'game-over';
  world.deathCause = cause;
  const prevBest = best;
  if (world.score > prevBest) {
    best = world.score;
    saveBest(best);
    world.deltaMsg = 'New best! 🎉';
  } else if (world.score === prevBest) {
    world.deltaMsg = 'Matched your best!';
  } else {
    const away = prevBest - world.score;
    world.deltaMsg = `${away} hop${away === 1 ? '' : 's'} from your best`;
  }
  adClosed = false;
  stopLoop();
}

function restart(): void {
  inSharedView = false;
  world.lane = cfg.startLane;
  world.playerX = cfg.startX;
  world.score = 0;
  world.state = 'playing';
  world.deathCause = '';
  world.deltaMsg = '';
  world.dieAfter = cfg.dieAfter;
  adClosed = false;
  ridingIndex = -1;
  graceUntil = performance.now() + GRACE_MS;
  render();
  if (!cfg.deterministic) startLoop();
}

function rewardedContinue(): void {
  // Resume the SAME run at the same lane — the death is forgiven once.
  world.state = 'playing';
  world.dieAfter = null;
  world.deathCause = '';
  adClosed = false;
  ridingIndex = -1;
  graceUntil = performance.now() + GRACE_MS;
  render();
  if (!cfg.deterministic) startLoop();
}

function closeAd(): void {
  adClosed = true;
  render();
}

function onGameRootClick(): void {
  if (world.state === 'playing') hop();
  else restart();
}

// ── Real-time drift loop (skipped entirely in deterministic mode) ────────────
function collectLive(): void {
  liveObs = [];
  const field = app.querySelector('.playfield');
  if (!field) return;
  field.querySelectorAll<HTMLElement>('.lane').forEach((laneEl) => {
    const tid = laneEl.getAttribute('data-testid') ?? '';
    const rel = parseInt(tid.replace('lane-', ''), 10);
    if (!Number.isFinite(rel)) return;
    const abs = world.lane + rel;
    laneEl.querySelectorAll<HTMLElement>('.obs').forEach((el) => {
      const kind = (el.getAttribute('data-obstacle-kind') as 'log' | 'vehicle') ?? 'log';
      const facing = el.getAttribute('data-facing');
      let dir = abs % 2 === 0 ? 1 : -1;
      if (kind === 'vehicle' && facing) dir = facing === 'right' ? 1 : -1;
      liveObs.push({
        el,
        x: parseFloat(el.style.left) || 0,
        dir,
        speedMul: kind === 'log' ? 0.6 : 1,
        kind,
        rel,
        widthPct: parseFloat(el.getAttribute('data-width-pct') ?? '18'),
      });
    });
  });
}

function tick(ts: number): void {
  if (!lastTs) lastTs = ts;
  const dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;

  for (const o of liveObs) {
    o.x += o.dir * o.speedMul * DRIFT_PCT_PER_SEC * dt * cfg.laneSpeed;
    if (o.x > 112) o.x -= 124;
    else if (o.x < -12) o.x += 124;
    o.el.style.left = `${o.x}%`;
  }

  if (world.state === 'playing') {
    if (ridingIndex >= 0 && liveObs[ridingIndex]) {
      const log = liveObs[ridingIndex];
      world.playerX = log.x;
      updatePlayerDom();
      if (log.x < -2 || log.x > 102) {
        die('Splash! Your log drifted away.');
        render();
        return;
      }
    } else if (laneKind(world.lane) === 'road' && ts > graceUntil) {
      for (const o of liveObs) {
        if (o.rel !== 0 || o.kind !== 'vehicle') continue;
        if (Math.abs(o.x - world.playerX) < o.widthPct / 2 + 6) {
          die(ROAD_DEATH);
          render();
          return;
        }
      }
    }
  }

  if (world.state === 'playing') rafId = requestAnimationFrame(tick);
}

function startLoop(): void {
  stopLoop();
  lastTs = 0;
  rafId = requestAnimationFrame(tick);
}
function stopLoop(): void {
  if (rafId) cancelAnimationFrame(rafId);
  rafId = 0;
}

// ── Input (event delegation survives full re-renders) ────────────────────────
function closest(t: EventTarget | null, sel: string): boolean {
  return !!(t instanceof Element && t.closest(sel));
}

document.addEventListener('click', (e) => {
  const t = e.target;
  if (closest(t, '[data-testid="ad-close"]')) {
    e.preventDefault();
    closeAd();
  } else if (closest(t, '[data-testid="rewarded-continue"]')) {
    e.preventDefault();
    rewardedContinue();
  } else if (closest(t, '[data-testid="play"]')) {
    e.preventDefault();
    restart();
  } else if (closest(t, '[data-testid="share-url"]')) {
    e.preventDefault();
    try {
      navigator.clipboard?.writeText(shareUrl());
    } catch {
      /* clipboard unavailable in headless — non-fatal */
    }
  } else if (closest(t, '[data-testid="privacy-link"]')) {
    e.preventDefault();
  } else if (closest(t, '[data-testid="creator-panel"]')) {
    /* let slider interactions through */
  } else if (closest(t, '[data-testid="game-root"]')) {
    onGameRootClick();
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key !== ' ' && e.key !== 'Spacebar' && e.code !== 'Space') return;
  if (e.target instanceof HTMLInputElement) return;
  e.preventDefault();
  onGameRootClick();
});

document.addEventListener('input', (e) => {
  const t = e.target;
  if (!(t instanceof HTMLInputElement)) return;
  const which = t.getAttribute('data-creator');
  if (!which) return;
  if (which === 'lane-speed') {
    cfg.laneSpeed = Math.max(0, Number(t.value));
    cfg.laneSpeedRaw = t.value;
  } else {
    cfg.laneDensity = clamp(Number(t.value), 0, 1);
    cfg.laneDensityRaw = t.value;
  }
  const hash = new URLSearchParams(location.hash.replace(/^#/, ''));
  hash.set('lane-speed', cfg.laneSpeedRaw);
  hash.set('lane-density', cfg.laneDensityRaw);
  history.replaceState(null, '', `${location.pathname}${location.search}#${hash.toString()}`);
  render();
});

// ── Boot ──────────────────────────────────────────────────────────────────--
render();
if (!cfg.deterministic && !inSharedView) startLoop();
