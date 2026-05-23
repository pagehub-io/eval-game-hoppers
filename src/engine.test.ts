import { describe, it, expect } from 'vitest';
import { initialWorld, tap, hop, restart, dismissInterstitial } from './engine';
import type { Config } from './url';

const cfg = (overrides: Partial<Config> = {}): Config => ({
  seed: 'hop-test-001',
  laneSpeed: '0',
  laneDensity: '0',
  deterministic: true,
  dieAfter: 6,
  creator: false,
  sharedScore: null,
  ...overrides,
});

describe('engine', () => {
  it('starts in playing/lane=0/score=0', () => {
    const w = initialWorld();
    expect(w.state).toBe('playing');
    expect(w.lane).toBe(0);
    expect(w.score).toBe(0);
    expect(w.showInterstitial).toBe(false);
  });

  it("simulates the grader's deterministic playthrough exactly", () => {
    // Replay the fixture: 6 taps → lane=6, score=6, state=game-over.
    let w = initialWorld();
    const c = cfg();
    for (let i = 1; i <= 6; i++) {
      w = tap(w, c);
      expect(w.lane).toBe(i);
      expect(w.score).toBe(i);
      if (i < 6) expect(w.state).toBe('playing');
    }
    expect(w.state).toBe('game-over');
    expect(w.showInterstitial).toBe(true);
  });

  it('restart on tap after game-over zeroes lane + score + state', () => {
    let w = initialWorld();
    const c = cfg();
    for (let i = 0; i < 6; i++) w = tap(w, c);
    expect(w.state).toBe('game-over');

    w = tap(w, c);
    expect(w.state).toBe('playing');
    expect(w.lane).toBe(0);
    expect(w.score).toBe(0);
  });

  it('dismissInterstitial keeps state, only hides the ad', () => {
    let w = initialWorld();
    const c = cfg();
    for (let i = 0; i < 6; i++) w = tap(w, c);
    expect(w.showInterstitial).toBe(true);

    w = dismissInterstitial(w);
    expect(w.showInterstitial).toBe(false);
    expect(w.state).toBe('game-over');
    expect(w.lane).toBe(6);
    expect(w.score).toBe(6);
  });

  it("without die-after, deterministic mode just keeps hopping", () => {
    let w = initialWorld();
    const c = cfg({ dieAfter: null });
    for (let i = 0; i < 20; i++) w = tap(w, c);
    expect(w.state).toBe('playing');
    expect(w.lane).toBe(20);
    expect(w.score).toBe(20);
  });

  it('hop is pure — does not mutate input', () => {
    const w = initialWorld();
    const next = hop(w, cfg());
    expect(w.lane).toBe(0); // original untouched
    expect(next.lane).toBe(1);
  });

  it('restart is pure', () => {
    const w = restart();
    expect(w).toEqual(initialWorld());
  });
});
