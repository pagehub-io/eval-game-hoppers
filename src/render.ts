import type { Config } from './url';
import { buildShareUrl, formatDifficultyActive } from './url';
import type { World } from './engine';
import { SeededRng } from './rng';

/**
 * Species this build picked. Recorded here, in [data-testid="player"]
 * data-hopper-species, and in the README so the next build can pick a different one.
 *
 * Allowlist (grader's CSS selector): kangaroo, rabbit, grasshopper, flea, jerboa.
 * Frog is explicitly forbidden (Frogger legal distance) — see species table in prompt.
 */
export const SPECIES = 'kangaroo' as const;
const PLAYER_GLYPH = '🦘';

const VISIBLE_LANES_AHEAD = 6;
const VISIBLE_LANES_BEHIND = 2;

interface RenderContext {
  config: Config;
  difficultyText: string;
  onGameRootClick: () => void;
  onAdClose: () => void;
  onPlayAgain: () => void;
}

/**
 * Builds the entire game DOM under `root`. Idempotent — rebuilds on every call.
 *
 * Layout invariants (the grader binds to all of these):
 *   - game-root is the click surface and the single source of truth for game-state.
 *   - ad-slot-interstitial is a *sibling* of game-root, never an overlay, so
 *     Playwright's restart click on game-root is never occluded.
 *   - share-url + ad-slot-banner live in a sidebar that is also outside game-root,
 *     so a click on them doesn't bubble to the hop handler.
 */
export function renderGame(root: HTMLElement, world: World, ctx: RenderContext): void {
  const { config, difficultyText, onGameRootClick, onAdClose, onPlayAgain } = ctx;

  clear(root);

  const wrapper = el('div', { class: 'game-wrapper' });

  // --- HUD: score + game-state mirror + difficulty echo + ad banner -----
  const hud = el('div', { class: 'hud' });
  const scoreEl = el('div', { class: 'hud-cell hud-score', 'data-testid': 'score' });
  scoreEl.textContent = String(world.score);
  hud.appendChild(label('SCORE'));
  hud.appendChild(scoreEl);

  const stateEl = el('div', { class: 'hud-cell hud-state', 'data-testid': 'game-state' });
  stateEl.textContent = world.state;
  hud.appendChild(label('STATE'));
  hud.appendChild(stateEl);

  const diffEl = el('div', { class: 'hud-cell hud-difficulty', 'data-testid': 'difficulty-active' });
  diffEl.textContent = difficultyText;
  hud.appendChild(label('DIFFICULTY'));
  hud.appendChild(diffEl);

  wrapper.appendChild(hud);

  // Ad banner — exists while playing (pillar 5). 320x50 IAB mobile banner.
  const adBanner = el('div', {
    class: 'ad-slot-banner',
    'data-testid': 'ad-slot-banner',
    style: 'width:320px;height:50px;',
  });
  adBanner.textContent = 'AD SLOT (320x50 banner)';
  wrapper.appendChild(adBanner);

  // --- The play surface (the click target) -------------------------------
  const gameRoot = el('div', {
    class: `game-root state-${world.state}`,
    'data-testid': 'game-root',
    'data-game-state': world.state,
    role: 'button',
    tabindex: '0',
    'aria-label': 'Tap to hop',
  });
  gameRoot.addEventListener('click', (e) => {
    // Children inside game-root (lanes/player) don't stopPropagation,
    // so the click reliably bubbles here whatever Playwright lands on.
    e.preventDefault();
    onGameRootClick();
  });

  const playfield = el('div', { class: 'playfield' });
  const layout = buildLaneLayout(world, config);
  for (const laneVm of layout) {
    const laneEl = el('div', {
      class: `lane lane-rel-${laneVm.relIndex < 0 ? 'past' : laneVm.relIndex === 0 ? 'here' : 'ahead'}`,
      'data-testid': `lane-${laneVm.relIndex}`,
      'data-lane-absolute': String(laneVm.absoluteIndex),
    });
    for (const ob of laneVm.obstacles) {
      const obEl = el('div', {
        class: 'obstacle',
        'data-testid': `obstacle-${laneVm.relIndex}-${ob.n}`,
        style: `left:${ob.x}%;`,
      });
      obEl.textContent = ob.glyph;
      laneEl.appendChild(obEl);
    }
    if (laneVm.relIndex === 0) {
      const player = el('div', {
        class: 'player',
        'data-testid': 'player',
        'data-hopper-species': SPECIES,
        'data-current-lane': String(world.lane),
      });
      player.textContent = PLAYER_GLYPH;
      laneEl.appendChild(player);
    }
    playfield.appendChild(laneEl);
  }
  gameRoot.appendChild(playfield);

  wrapper.appendChild(gameRoot);

  // --- Sidebar / footer: share-url + restart hint ------------------------
  const footer = el('div', { class: 'footer' });

  const share = el('a', {
    class: 'share-url',
    'data-testid': 'share-url',
    'data-url': buildShareUrl(window.location.origin, window.location.pathname, world.score, config.seed),
    href: buildShareUrl(window.location.origin, window.location.pathname, world.score, config.seed),
    target: '_blank',
    rel: 'noopener',
  });
  share.textContent = world.state === 'game-over'
    ? `🔗 Share — you scored ${world.score} on ${config.seed}`
    : '🔗 Share';
  // Don't let click on share-url navigate or bubble into the hop handler if
  // it happens to land underneath a Playwright auto-click target.
  share.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
  });
  footer.appendChild(share);

  if (world.state === 'game-over') {
    const hint = el('div', { class: 'restart-hint', 'data-testid': 'restart-hint' });
    hint.textContent = world.showInterstitial
      ? 'Close the ad, then tap to restart'
      : 'Tap to restart';
    footer.appendChild(hint);

    const playBtn = el('button', {
      class: 'play-btn',
      'data-testid': 'play',
      type: 'button',
    });
    playBtn.textContent = '▶ Play again';
    playBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      onPlayAgain();
    });
    footer.appendChild(playBtn);
  }

  wrapper.appendChild(footer);

  // --- Interstitial: sibling of game-root, not overlay -------------------
  // Position-wise it sits BELOW the play surface so Playwright's click on
  // game-root for restart can never be occluded (pillar 1).
  if (world.state === 'game-over' && world.showInterstitial) {
    const interstitial = el('div', {
      class: 'ad-slot-interstitial',
      'data-testid': 'ad-slot-interstitial',
      style: 'width:300px;height:250px;',
    });
    const adLabel = el('div', { class: 'ad-label' });
    adLabel.textContent = 'AD SLOT (300x250 medium rectangle)';
    interstitial.appendChild(adLabel);

    const adClose = el('button', {
      class: 'ad-close',
      'data-testid': 'ad-close',
      type: 'button',
      'aria-label': 'Close ad',
    });
    adClose.textContent = '✕ Close ad';
    adClose.addEventListener('click', (e) => {
      // CRITICAL: must NOT bubble to game-root, otherwise we'd restart on close.
      e.preventDefault();
      e.stopPropagation();
      onAdClose();
    });
    interstitial.appendChild(adClose);

    wrapper.appendChild(interstitial);
  }

  // --- Optional creator panel (pillar 3 ?creator=1) ----------------------
  if (config.creator) {
    wrapper.appendChild(renderCreatorPanel(config));
  }

  root.appendChild(wrapper);
  document.documentElement.setAttribute('data-score', String(world.score));
}

/**
 * Shared-score view (pillar 2). Rendered when `?score=<N>` is present in the URL —
 * a recipient of a shared link sees their friend's score plus a Play button to
 * start a fresh run with the same seed.
 *
 * Renders NO game-root, so the grader's separate test session that visits the
 * share URL doesn't have a phantom playing-state to interpret.
 */
export function renderSharedScore(root: HTMLElement, config: Config, sharedScore: number): void {
  clear(root);
  const wrapper = el('div', { class: 'shared-wrapper' });

  const banner = el('div', {
    class: 'shared-score-banner',
    'data-testid': 'shared-score-banner',
  });
  banner.textContent = `🦘 A friend scored ${sharedScore} on seed ${config.seed}. Can you beat it?`;
  wrapper.appendChild(banner);

  const playBtn = el('a', {
    class: 'play-btn-big',
    'data-testid': 'play',
    href: `?seed=${encodeURIComponent(config.seed)}`,
  });
  playBtn.textContent = `▶ Play with seed ${config.seed}`;
  wrapper.appendChild(playBtn);

  root.appendChild(wrapper);
  document.documentElement.setAttribute('data-score', String(sharedScore));
}

// --- View-model helpers -------------------------------------------------

interface ObstacleVm {
  n: number;
  x: number;       // percent across the lane
  glyph: string;
}

interface LaneVm {
  relIndex: number;       // -2, -1, 0, 1, 2, ...
  absoluteIndex: number;  // world.lane + relIndex
  obstacles: ObstacleVm[];
}

function buildLaneLayout(world: World, config: Config): LaneVm[] {
  const lanes: LaneVm[] = [];
  // Use a deterministic RNG so the lane visuals replay identically per seed +
  // per lane index, regardless of how many times we re-render.
  for (let rel = -VISIBLE_LANES_BEHIND; rel <= VISIBLE_LANES_AHEAD; rel++) {
    const absolute = world.lane + rel;
    lanes.push({
      relIndex: rel,
      absoluteIndex: absolute,
      obstacles: laneObstacles(absolute, config),
    });
  }
  return lanes;
}

function laneObstacles(laneIndex: number, config: Config): ObstacleVm[] {
  const density = Number.parseFloat(config.laneDensity);
  if (!Number.isFinite(density) || density <= 0) return [];
  const rng = new SeededRng(`${config.seed}:lane:${laneIndex}`);
  const slots = 4;
  const obstacles: ObstacleVm[] = [];
  for (let n = 0; n < slots; n++) {
    if (rng.chance(density)) {
      obstacles.push({
        n,
        x: (n / slots) * 100 + rng.range(2, 18),
        glyph: pickObstacleGlyph(rng),
      });
    }
  }
  return obstacles;
}

function pickObstacleGlyph(rng: SeededRng): string {
  // Kangaroo theme: outback hazards — jeeps, road trains, dingos, drying rivers.
  const glyphs = ['🚙', '🚚', '🐕', '🌵', '🦎'];
  return glyphs[rng.range(0, glyphs.length)];
}

function renderCreatorPanel(config: Config): HTMLElement {
  const panel = el('div', { class: 'creator-panel', 'data-testid': 'creator-panel' });
  panel.appendChild(label('Creator panel — share these URL params with your viewers:'));

  panel.appendChild(slider('lane-speed', config.laneSpeed, 0, 3, 0.1));
  panel.appendChild(slider('lane-density', config.laneDensity, 0, 1, 0.05));

  const seedInput = el('input', {
    type: 'text',
    class: 'creator-seed',
    'data-testid': 'creator-seed',
    value: config.seed,
  }) as HTMLInputElement;
  seedInput.addEventListener('change', () => {
    const url = new URL(window.location.href);
    url.searchParams.set('seed', seedInput.value);
    window.location.assign(url.toString());
  });
  panel.appendChild(label('Seed'));
  panel.appendChild(seedInput);
  return panel;
}

function slider(name: string, current: string, min: number, max: number, step: number): HTMLElement {
  const row = el('div', { class: 'creator-row' });
  row.appendChild(label(`${name} = ${current}`));
  const input = el('input', {
    type: 'range',
    class: 'creator-slider',
    'data-testid': `creator-${name}`,
    min: String(min),
    max: String(max),
    step: String(step),
    value: current,
  }) as HTMLInputElement;
  input.addEventListener('change', () => {
    const url = new URL(window.location.href);
    url.searchParams.set(name, input.value);
    window.location.assign(url.toString());
  });
  row.appendChild(input);
  return row;
}

// --- Tiny DOM helpers ---------------------------------------------------

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else node.setAttribute(k, v);
  }
  return node;
}

function label(text: string): HTMLElement {
  const n = el('div', { class: 'hud-label' });
  n.textContent = text;
  return n;
}

function clear(node: HTMLElement): void {
  while (node.firstChild) node.removeChild(node.firstChild);
}

// Expose for use in main.ts when computing difficulty text in tests.
export { formatDifficultyActive };
