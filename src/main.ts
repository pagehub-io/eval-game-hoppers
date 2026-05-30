import './styles.css';
import { parseURL, type URLParams } from './url';
import {
  laneKind,
  obstaclesForLane,
  obstaclePosition,
  vehicleFacing,
  effectiveSpeed,
  type Obstacle,
} from './lanes';

type GameState = 'playing' | 'game-over';

const SPECIES = 'kangaroo';
const VIEWPORT_LANES_AHEAD = 6;
const VIEWPORT_LANES_BEHIND = 2;
const BEST_KEY = 'hop-best-v1';
const GRACE_MS = 1000;

interface RuntimeGame {
  state: GameState;
  score: number;
  playerLane: number;
  playerX: number;
  ridingLogId: string | null;
  ridingLogLane: number | null;
  deathCause: string;
  scoreDelta: string;
  prevBest: number;
  bestNow: number;
  dieAfterFired: boolean;
  runStartMs: number;
  lastHopClockMs: number;
  interstitialDismissed: boolean;
  sharedDismissed: boolean;
}

let params: URLParams;
let game: RuntimeGame;
let app: HTMLElement;
let rafId: number | null = null;

function nowMs(): number {
  return performance.now();
}

function getClockMs(): number {
  if (params.clockPin !== null) return params.clockPin;
  if (params.deterministic) return 0;
  return nowMs() - game.runStartMs;
}

function readBest(): number {
  try {
    const raw = localStorage.getItem(BEST_KEY);
    if (!raw) return 0;
    const n = parseInt(raw, 10);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  } catch {
    return 0;
  }
}

function writeBest(score: number): void {
  try {
    localStorage.setItem(BEST_KEY, String(score));
  } catch {
    /* ignore */
  }
}

function initGame(): void {
  const best = readBest();
  game = {
    state: 'playing',
    score: params.startLane,
    playerLane: params.startLane,
    playerX: params.startX,
    ridingLogId: null,
    ridingLogLane: null,
    deathCause: '',
    scoreDelta: '',
    prevBest: best,
    bestNow: best,
    dieAfterFired: false,
    runStartMs: nowMs(),
    lastHopClockMs: 0,
    interstitialDismissed: false,
    sharedDismissed: false,
  };

  // If the lane the player starts on is a riverbed in non-deterministic mode,
  // try to board the nearest log.
  if (!params.deterministic && laneKind(game.playerLane) === 'riverbed') {
    boardLogOrDrown();
  }
}

function boardLogOrDrown(): void {
  const logs = obstaclesForLane(
    game.playerLane,
    'riverbed',
    params.seed,
    params.laneDensity,
  );
  const clock = getClockMs();
  let nearestDist = Infinity;
  let nearestObs: Obstacle | null = null;
  let nearestX = 50;
  for (const log of logs) {
    const x = obstaclePosition(game.playerLane, log, clock, params.laneSpeed);
    const dist = Math.abs(x - game.playerX);
    if (dist < nearestDist) {
      nearestDist = dist;
      nearestObs = log;
      nearestX = x;
    }
  }
  if (nearestObs && nearestDist <= 32) {
    game.ridingLogId = nearestObs.id;
    game.ridingLogLane = game.playerLane;
    game.playerX = nearestX;
  } else {
    triggerGameOver('Splash! Missed the log and drowned.');
  }
}

function triggerGameOver(cause: string): void {
  game.state = 'game-over';
  game.deathCause = cause;
  const prev = readBest();
  game.prevBest = prev;
  if (game.score > prev) {
    writeBest(game.score);
    game.bestNow = game.score;
    game.scoreDelta = 'New best!';
  } else if (game.score === prev) {
    game.bestNow = prev;
    game.scoreDelta = 'Tied your best!';
  } else {
    game.bestNow = prev;
    game.scoreDelta = `So close — ${prev - game.score} away from your best.`;
  }
  game.interstitialDismissed = false;
  render();
}

function hop(): void {
  if (params.sharedScore !== null && !game.sharedDismissed) {
    // Dismiss banner, start fresh; first tap clears the shared overlay.
    game.sharedDismissed = true;
    render();
    return;
  }

  if (game.state === 'game-over') {
    restart();
    return;
  }

  game.playerLane += 1;
  game.score = game.playerLane - params.startLane;
  game.lastHopClockMs = getClockMs();

  // Scripted-traffic forced deaths (deterministic test affordance).
  if (params.scriptedTraffic === 'hit') {
    triggerGameOver('Squashed by a jeep on the road!');
    return;
  }
  if (params.scriptedTraffic === 'gap') {
    triggerGameOver('Splash! You missed the log and sank.');
    return;
  }

  // die-after fires immediately after the Nth successful hop.
  if (params.dieAfter !== null && !game.dieAfterFired && game.score >= params.dieAfter) {
    game.dieAfterFired = true;
    triggerGameOver(`Your run ended after ${params.dieAfter} hops. Have another go!`);
    return;
  }

  // Riverbed log boarding (non-deterministic mode only — det mode skips collisions).
  if (!params.deterministic) {
    const kind = laneKind(game.playerLane);
    if (kind === 'riverbed') {
      boardLogOrDrown();
    } else {
      // Leaving riverbed — drop the log.
      game.ridingLogId = null;
      game.ridingLogLane = null;
    }
  }

  render();
}

function restart(): void {
  params = parseURL(window.location.search);
  // Clear shared mode on restart so a fresh run starts cleanly.
  initGame();
  game.sharedDismissed = true;
  render();
  ensureRAF();
}

function rewardedContinue(): void {
  // Resume the same run at the same lane, same score, same X.
  // dieAfterFired stays true so we don't immediately re-die.
  game.state = 'playing';
  game.deathCause = '';
  game.scoreDelta = '';
  game.interstitialDismissed = true;
  // Reset run clock so collisions/grace start from now in non-det mode.
  game.runStartMs = nowMs();
  game.lastHopClockMs = 0;
  render();
  ensureRAF();
}

function dismissInterstitial(): void {
  game.interstitialDismissed = true;
  render();
}

function tick(): void {
  rafId = null;
  if (params.deterministic) return;
  if (game.state !== 'playing') return;

  const clock = getClockMs();

  // Track log lateral position if riding.
  if (game.ridingLogId !== null && game.ridingLogLane !== null) {
    const logs = obstaclesForLane(
      game.ridingLogLane,
      'riverbed',
      params.seed,
      params.laneDensity,
    );
    const log = logs.find((l) => l.id === game.ridingLogId);
    if (log) {
      const x = obstaclePosition(game.ridingLogLane, log, clock, params.laneSpeed);
      game.playerX = x;
      if (x < -10 || x > 110) {
        triggerGameOver('Your log drifted away into the riverbed.');
        return;
      }
    }
  }

  // Road collisions after grace window.
  const elapsedSinceHop = clock - game.lastHopClockMs;
  if (elapsedSinceHop > GRACE_MS && laneKind(game.playerLane) === 'road') {
    const vehicles = obstaclesForLane(
      game.playerLane,
      'road',
      params.seed,
      params.laneDensity,
    );
    for (const v of vehicles) {
      const x = obstaclePosition(game.playerLane, v, clock, params.laneSpeed);
      if (Math.abs(x - game.playerX) < v.widthPct / 2 + 4) {
        triggerGameOver('Squashed by a jeep on the road!');
        return;
      }
    }
  }

  render();
  ensureRAF();
}

function ensureRAF(): void {
  if (params.deterministic) return;
  if (game.state !== 'playing') return;
  if (rafId !== null) return;
  rafId = requestAnimationFrame(tick);
}

// ============== Rendering ==============

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: Record<string, string>,
  text?: string,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      e.setAttribute(k, v);
    }
  }
  if (text !== undefined) e.textContent = text;
  return e;
}

function makeShareUrl(): string {
  const origin = window.location.origin || 'https://hop.local';
  return `${origin}/?score=${game.score}&seed=${encodeURIComponent(params.seed)}`;
}

function buildHud(): HTMLElement {
  const hud = el('div', { class: 'hud' });

  const scoreCol = el('div', { class: 'hud-col hud-score-col' });
  const scoreLabel = el('div', { class: 'hud-label' }, 'SCORE');
  const scoreVal = el('div', { 'data-testid': 'score', class: 'score' });
  scoreVal.textContent = String(game.score);
  scoreCol.appendChild(scoreLabel);
  scoreCol.appendChild(scoreVal);

  const bestCol = el('div', { class: 'hud-col hud-best-col' });
  const bestLabel = el('div', { class: 'hud-label' }, 'BEST');
  const bestVal = el('div', { 'data-testid': 'best', class: 'best' });
  bestVal.textContent = `Best: ${readBest()}`;
  bestCol.appendChild(bestLabel);
  bestCol.appendChild(bestVal);

  const shareBtn = el(
    'button',
    {
      'data-testid': 'share-url',
      'data-url': makeShareUrl(),
      type: 'button',
      class: 'share-btn',
      'aria-label': 'Share score',
    },
    'Share',
  );
  shareBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const url = makeShareUrl();
    shareBtn.setAttribute('data-url', url);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      void navigator.clipboard.writeText(url).catch(() => undefined);
    }
  });

  hud.appendChild(scoreCol);
  hud.appendChild(bestCol);
  hud.appendChild(shareBtn);
  return hud;
}

function buildObstacle(
  absLane: number,
  obs: Obstacle,
  relLane: number,
  obsIndex: number,
  clockMs: number,
): HTMLElement {
  const x = obstaclePosition(absLane, obs, clockMs, params.laneSpeed);
  const o = el('div', {
    'data-testid': `obstacle-${relLane}-${obsIndex}`,
    'data-obstacle-id': obs.id,
    'data-obstacle-kind': obs.kind,
    'data-x-base': String(obs.xBase),
    'data-width-pct': String(obs.widthPct),
  });
  o.style.left = `${x}%`;
  if (obs.kind === 'vehicle') {
    const facing = vehicleFacing(absLane);
    o.setAttribute('data-facing', facing);
    o.className = `obstacle vehicle vehicle-${facing}`;
    const glyph = el('span', { class: 'vehicle-glyph' }, '🚙');
    o.appendChild(glyph);
  } else {
    o.className = 'obstacle log';
    o.textContent = '🪵';
  }
  return o;
}

function buildLane(relLane: number, absLane: number, clockMs: number): HTMLElement {
  const kind = laneKind(absLane);
  const lane = el('div', {
    'data-testid': `lane-${relLane}`,
    'data-lane-kind': kind,
    'data-lane-index': String(absLane),
    class: `lane lane-${kind}`,
  });

  const obstacles = obstaclesForLane(absLane, kind, params.seed, params.laneDensity);
  obstacles.forEach((obs, idx) => {
    lane.appendChild(buildObstacle(absLane, obs, relLane, idx, clockMs));
  });

  if (relLane === 0) {
    const playerEl = el('div', {
      'data-testid': 'player',
      'data-hopper-species': SPECIES,
      'data-current-lane': String(game.playerLane),
      'data-player-x': formatX(game.playerX),
      class: game.state === 'game-over' ? 'player player-dead' : 'player',
    });
    playerEl.style.left = `${game.playerX}%`;
    playerEl.textContent = '🦘';
    lane.appendChild(playerEl);
  }

  return lane;
}

function formatX(x: number): string {
  // Keep one decimal max, but trim trailing zeros / dot so parseFloat round-trips cleanly.
  const rounded = Math.round(x * 10) / 10;
  let s = String(rounded);
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  return s;
}

function buildLanes(): HTMLElement {
  const container = el('div', { class: 'lanes' });
  const clockMs = getClockMs();
  // Render from highest (top, farthest ahead) to lowest (bottom, behind).
  for (let rel = VIEWPORT_LANES_AHEAD; rel >= -VIEWPORT_LANES_BEHIND; rel--) {
    const abs = game.playerLane + rel;
    container.appendChild(buildLane(rel, abs, clockMs));
  }
  return container;
}

function buildBanner(): HTMLElement {
  return el(
    'div',
    {
      'data-testid': 'ad-slot-banner',
      class: 'ad-banner',
      'aria-hidden': 'true',
    },
    'AD SLOT (320x50 banner)',
  );
}

function buildHiddenStrings(): DocumentFragment {
  const frag = document.createDocumentFragment();

  const diff = el('div', {
    'data-testid': 'difficulty-active',
    class: params.creator ? 'creator-readout' : 'sr-only',
  });
  diff.textContent = `lane-speed=${params.laneSpeedStr}|lane-density=${params.laneDensityStr}|seed=${params.seed}`;
  frag.appendChild(diff);

  const stateEl = el('div', { 'data-testid': 'game-state', class: 'sr-only' });
  stateEl.textContent = game.state;
  frag.appendChild(stateEl);

  return frag;
}

function buildPrivacyLink(): HTMLElement {
  const a = el(
    'a',
    {
      'data-testid': 'privacy-link',
      href: '#privacy',
      class: 'privacy-link',
      rel: 'noopener',
    },
    'Privacy',
  );
  a.addEventListener('click', (e) => {
    e.stopPropagation();
  });
  return a;
}

function buildCreatorPanel(): HTMLElement | null {
  if (!params.creator) return null;
  const panel = el('div', { 'data-testid': 'creator-panel', class: 'creator-panel' });
  const mkSlider = (
    name: string,
    label: string,
    min: number,
    max: number,
    step: number,
    value: number,
  ): HTMLElement => {
    const wrap = el('label', { class: 'creator-row' });
    wrap.appendChild(el('span', { class: 'creator-label' }, `${label}: `));
    const input = el('input', {
      type: 'range',
      min: String(min),
      max: String(max),
      step: String(step),
      value: String(value),
      'data-testid': `creator-${name}`,
    });
    input.addEventListener('input', (e) => {
      e.stopPropagation();
      const v = (e.target as HTMLInputElement).value;
      const url = new URL(window.location.href);
      url.searchParams.set(name, v);
      window.history.replaceState({}, '', url.toString());
      params = parseURL(window.location.search);
      render();
    });
    input.addEventListener('click', (e) => e.stopPropagation());
    wrap.appendChild(input);
    return wrap;
  };
  panel.appendChild(mkSlider('lane-speed', 'Lane speed', 0, 4, 0.1, params.laneSpeed));
  panel.appendChild(mkSlider('lane-density', 'Lane density', 0, 1, 0.05, params.laneDensity));
  return panel;
}

function buildGameOverOverlay(): HTMLElement {
  const overlay = el('div', { class: 'game-over-overlay' });
  // Note: no stopPropagation on the overlay itself — clicks that land on
  // empty overlay space should bubble to game-root and restart. Buttons
  // (ad-close, play, rewarded-continue) and the interstitial body each
  // stop propagation in their own handlers.

  const deathCause = el(
    'div',
    { 'data-testid': 'death-cause', class: 'death-cause' },
    game.deathCause || 'Game over.',
  );
  overlay.appendChild(deathCause);

  const card = el('div', { 'data-testid': 'score-card', class: 'score-card' });
  card.appendChild(el('div', { class: 'sc-row' }, `Score: ${game.score}`));
  card.appendChild(el('div', { class: 'sc-row' }, `Best: ${readBest()}`));
  overlay.appendChild(card);

  const delta = el(
    'div',
    { 'data-testid': 'score-delta', class: 'score-delta' },
    game.scoreDelta || '—',
  );
  overlay.appendChild(delta);

  // Interstitial ad
  if (!game.interstitialDismissed) {
    const inter = el('div', {
      'data-testid': 'ad-slot-interstitial',
      class: 'ad-interstitial',
    });
    // Clicks on the interstitial body itself shouldn't trigger restart
    // (would skip the ad). The close button has its own stopPropagation.
    inter.addEventListener('click', (e) => {
      e.stopPropagation();
    });
    inter.appendChild(el('div', { class: 'ad-inter-label' }, 'AD SLOT (300x250 medium rectangle)'));
    const adCloseBtn = el(
      'button',
      {
        'data-testid': 'ad-close',
        type: 'button',
        class: 'ad-close',
        'aria-label': 'Close ad',
      },
      'Close ad',
    );
    adCloseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      dismissInterstitial();
    });
    inter.appendChild(adCloseBtn);
    overlay.appendChild(inter);
  } else {
    const hint = el(
      'div',
      { 'data-testid': 'restart-hint', class: 'restart-hint' },
      'Tap anywhere to restart',
    );
    overlay.appendChild(hint);
  }

  const rewardedBtn = el(
    'button',
    {
      'data-testid': 'rewarded-continue',
      type: 'button',
      class: 'rewarded-btn',
    },
    'Watch ad → Continue from here',
  );
  rewardedBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    rewardedContinue();
  });
  overlay.appendChild(rewardedBtn);

  const playBtn = el(
    'button',
    {
      'data-testid': 'play',
      type: 'button',
      class: 'play-btn',
    },
    'Play again',
  );
  playBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    restart();
  });
  overlay.appendChild(playBtn);

  return overlay;
}

function buildSharedBanner(): HTMLElement {
  const banner = el('div', {
    'data-testid': 'shared-score-banner',
    class: 'shared-banner',
  });
  const sharedSeed = params.sharedSeed ?? params.seed;
  banner.textContent = `A friend scored ${params.sharedScore} on seed ${sharedSeed}. Tap to try!`;
  banner.addEventListener('click', (e) => {
    e.stopPropagation();
    game.sharedDismissed = true;
    render();
  });
  return banner;
}

function render(): void {
  if (!app) return;

  app.innerHTML = '';

  const effSpeed = effectiveSpeed(params.laneSpeed, game.playerLane, params.startLane);

  const root = el('div', {
    id: 'game-root',
    'data-testid': 'game-root',
    'data-game-state': game.state,
    'data-effective-speed': String(effSpeed.toFixed(3)),
    'data-current-lane': String(game.playerLane),
    'data-score': String(game.score),
    role: 'application',
    'aria-label': 'Hoppers game',
    tabindex: '0',
  });

  root.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    // Buttons handle themselves (stopPropagation in their handlers).
    if (target.closest('button[data-testid]')) return;
    if (target.closest('a[data-testid]')) return;
    if (target.closest('input')) return;
    if (game.state === 'game-over') {
      restart();
    } else {
      hop();
    }
  });

  root.appendChild(buildHud());
  root.appendChild(buildLanes());
  root.appendChild(buildBanner());

  const creator = buildCreatorPanel();
  if (creator) root.appendChild(creator);

  root.appendChild(buildHiddenStrings());
  root.appendChild(buildPrivacyLink());

  if (game.state === 'game-over') {
    root.appendChild(buildGameOverOverlay());
  }

  if (params.sharedScore !== null && !game.sharedDismissed) {
    root.appendChild(buildSharedBanner());
  }

  app.appendChild(root);
}

function handleKeydown(e: KeyboardEvent): void {
  if (e.code === 'Space' || e.code === 'Enter' || e.code === 'ArrowUp') {
    e.preventDefault();
    if (game.state === 'game-over') restart();
    else hop();
  }
}

function bootstrap(): void {
  app = document.getElementById('app')!;
  params = parseURL(window.location.search);
  initGame();
  render();
  ensureRAF();
  window.addEventListener('keydown', handleKeydown);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
} else {
  bootstrap();
}
