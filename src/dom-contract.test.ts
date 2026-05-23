/**
 * Walks the entire fixture as the grader would: load DOM, find by testid,
 * read attributes, click, re-read. If this file passes, the DOM contract
 * the grader binds to is satisfied end-to-end.
 *
 * Each test mirrors one or more grader requests verbatim. The DOM is
 * built with `renderGame` / `renderSharedScore` exactly as `main.ts`
 * wires it; only the click harness is local to this test.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { parseConfig, formatDifficultyActive, buildPlayAgainUrl } from './url';
import { initialWorld, tap, dismissInterstitial, type World } from './engine';
import { renderGame, renderSharedScore, SPECIES } from './render';

const FIXTURE_SEARCH = '?seed=hop-test-001&lane-speed=0&lane-density=0&deterministic=1&die-after=6';

function mount(search: string): {
  app: HTMLElement;
  step: () => void;
  closeAd: () => void;
  world: () => World;
  config: ReturnType<typeof parseConfig>;
} {
  document.body.innerHTML = '<div id="app"></div>';
  const app = document.getElementById('app') as HTMLElement;
  const config = parseConfig(search);
  let world: World = initialWorld();
  const difficultyText = formatDifficultyActive(config);

  const draw = (): void => {
    renderGame(app, world, {
      config,
      difficultyText,
      onGameRootClick: () => {
        world = tap(world, config);
        draw();
      },
      onAdClose: () => {
        world = dismissInterstitial(world);
        draw();
      },
      onPlayAgain: () => {
        // no-op in test — would normally window.location.assign(...).
      },
    });
  };

  draw();
  return {
    app,
    step: () => {
      const root = app.querySelector('[data-testid="game-root"]') as HTMLElement;
      root.click();
    },
    closeAd: () => {
      const close = app.querySelector('[data-testid="ad-close"]') as HTMLElement;
      close.click();
    },
    world: () => world,
    config,
  };
}

// Like the grader's POST /find with strategy=css.
function count(app: HTMLElement, css: string): number {
  return app.querySelectorAll(css).length;
}

// Like the grader's POST /get-attribute (just returns the attr value).
function attr(app: HTMLElement, testid: string, name: string): string | null {
  const el = app.querySelector(`[data-testid="${testid}"]`);
  return el ? el.getAttribute(name) : null;
}

// Like the grader's POST /get-text.
function text(app: HTMLElement, testid: string): string | null {
  const el = app.querySelector(`[data-testid="${testid}"]`);
  return el ? (el.textContent ?? '') : null;
}

describe('DOM contract — initial state on fixture URL', () => {
  let h: ReturnType<typeof mount>;
  beforeEach(() => { h = mount(FIXTURE_SEARCH); });

  it('p4-zero-install-state-playing: game-root data-game-state="playing"', () => {
    expect(attr(h.app, 'game-root', 'data-game-state')).toBe('playing');
  });

  it('p4 negative guardrails — zero auth-shaped elements', () => {
    expect(count(h.app, "input[type='password']")).toBe(0);
    expect(count(h.app, "input[type='email']")).toBe(0);
    expect(count(h.app, "[data-testid*='sign-in']")).toBe(0);
    expect(count(h.app, "[data-testid*='sign-up']")).toBe(0);
    expect(count(h.app, "[data-testid*='login']")).toBe(0);
  });

  it('gshape-player-species-allowlisted: exactly one player with one of 5 species', () => {
    const sel =
      "[data-testid='player'][data-hopper-species='kangaroo']," +
      "[data-testid='player'][data-hopper-species='rabbit']," +
      "[data-testid='player'][data-hopper-species='grasshopper']," +
      "[data-testid='player'][data-hopper-species='flea']," +
      "[data-testid='player'][data-hopper-species='jerboa']";
    expect(count(h.app, sel)).toBe(1);
  });

  it('species is NOT frog', () => {
    expect(SPECIES).not.toBe('frog');
    expect(count(h.app, "[data-hopper-species='frog']")).toBe(0);
    expect(count(h.app, "[data-hopper-species='toad']")).toBe(0);
  });

  it('gshape-initial-current-lane: data-current-lane="0"', () => {
    expect(attr(h.app, 'player', 'data-current-lane')).toBe('0');
  });

  it('gshape-initial-score: score text "0"', () => {
    expect(text(h.app, 'score')).toBe('0');
  });

  it('p3-difficulty-active-echo: exact pipe-separated format, verbatim values', () => {
    expect(text(h.app, 'difficulty-active'))
      .toBe('lane-speed=0|lane-density=0|seed=hop-test-001');
  });

  it('p5-ad-slot-banner-exists: count=1 while playing', () => {
    expect(count(h.app, "[data-testid='ad-slot-banner']")).toBe(1);
  });

  it('no interstitial while playing', () => {
    expect(count(h.app, "[data-testid='ad-slot-interstitial']")).toBe(0);
  });
});

describe('DOM contract — deterministic playthrough (6 taps)', () => {
  it('replays the grader sequence exactly', () => {
    const h = mount(FIXTURE_SEARCH);

    for (let i = 1; i <= 6; i++) {
      h.step();
      expect(attr(h.app, 'player', 'data-current-lane')).toBe(String(i));
    }
    expect(attr(h.app, 'game-root', 'data-game-state')).toBe('game-over');
    expect(text(h.app, 'game-state')).toBe('game-over');
  });

  it('share-url data-url contains score=6 and seed=hop-test-001 on game-over', () => {
    const h = mount(FIXTURE_SEARCH);
    for (let i = 0; i < 6; i++) h.step();

    const url = attr(h.app, 'share-url', 'data-url');
    expect(url).toBeTruthy();
    expect(url).toContain('score=6');
    expect(url).toContain('seed=hop-test-001');
  });

  it('p5-ad-slot-interstitial: count=1 on game-over', () => {
    const h = mount(FIXTURE_SEARCH);
    for (let i = 0; i < 6; i++) h.step();
    expect(count(h.app, "[data-testid='ad-slot-interstitial']")).toBe(1);
    expect(count(h.app, "[data-testid='ad-close']")).toBe(1);
  });
});

describe('DOM contract — ad-close + restart flow (pillars 1 + 5)', () => {
  it('ad-close click does NOT bubble to game-root (does not trigger restart)', () => {
    const h = mount(FIXTURE_SEARCH);
    for (let i = 0; i < 6; i++) h.step();
    expect(h.world().state).toBe('game-over');
    expect(h.world().score).toBe(6);

    h.closeAd();

    // After ad-close: still game-over (NOT auto-restarted by bubbling),
    // interstitial gone, score and lane preserved.
    expect(h.world().state).toBe('game-over');
    expect(h.world().score).toBe(6);
    expect(h.world().lane).toBe(6);
    expect(count(h.app, "[data-testid='ad-slot-interstitial']")).toBe(0);
  });

  it('p1: game-root click after ad-close restarts to playing/lane=0/score=0', () => {
    const h = mount(FIXTURE_SEARCH);
    for (let i = 0; i < 6; i++) h.step();
    h.closeAd();
    h.step(); // restart tap on game-root

    expect(attr(h.app, 'game-root', 'data-game-state')).toBe('playing');
    expect(attr(h.app, 'player', 'data-current-lane')).toBe('0');
    expect(text(h.app, 'score')).toBe('0');
  });
});

describe('DOM contract — share button does NOT trigger hop', () => {
  it('clicking share-url stops propagation', () => {
    const h = mount(FIXTURE_SEARCH);
    const before = h.world().lane;
    const share = h.app.querySelector("[data-testid='share-url']") as HTMLElement;
    share.click();
    expect(h.world().lane).toBe(before);
  });
});

describe('DOM contract — shared-score view (pillar 2 banner)', () => {
  it('renders shared-score-banner with text containing the score', () => {
    document.body.innerHTML = '<div id="app"></div>';
    const app = document.getElementById('app') as HTMLElement;
    const config = parseConfig('?score=6&seed=hop-test-001');
    expect(config.sharedScore).toBe(6);

    renderSharedScore(app, config, config.sharedScore!);

    const banner = app.querySelector("[data-testid='shared-score-banner']");
    expect(banner).toBeTruthy();
    expect(banner!.textContent).toContain('6');
    expect(banner!.textContent).toContain('hop-test-001');
  });

  it('shared-score view exposes a play button to start fresh with the seed', () => {
    document.body.innerHTML = '<div id="app"></div>';
    const app = document.getElementById('app') as HTMLElement;
    const config = parseConfig('?score=12&seed=hop-alpha');
    renderSharedScore(app, config, 12);
    const play = app.querySelector("[data-testid='play']") as HTMLAnchorElement;
    expect(play).toBeTruthy();
    expect(play.getAttribute('href')).toContain('seed=hop-alpha');
  });

  it('shared-score view exposes NO auth shapes either', () => {
    document.body.innerHTML = '<div id="app"></div>';
    const app = document.getElementById('app') as HTMLElement;
    renderSharedScore(app, parseConfig('?score=3&seed=hop-x'), 3);

    expect(count(app, "input[type='password']")).toBe(0);
    expect(count(app, "input[type='email']")).toBe(0);
    expect(count(app, "[data-testid*='sign-in']")).toBe(0);
    expect(count(app, "[data-testid*='sign-up']")).toBe(0);
    expect(count(app, "[data-testid*='login']")).toBe(0);
  });
});

describe('buildPlayAgainUrl', () => {
  it('preserves the seed and drops other params', () => {
    const u = buildPlayAgainUrl('https://x.test', '/', 'hop-test-001');
    expect(u).toContain('seed=hop-test-001');
    expect(u).not.toContain('score=');
  });
});
