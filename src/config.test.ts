import { describe, it, expect } from 'vitest';
import { parseConfig, difficultyText, randomSeed } from './config';

function cfg(qs: string) {
  return parseConfig(new URLSearchParams(qs));
}

describe('difficulty echo (verbatim URL values)', () => {
  it('matches the playthrough fixture string', () => {
    const c = cfg('seed=hop-test-001&lane-speed=0&lane-density=0&deterministic=1&die-after=6&start-x=90');
    expect(difficultyText(c)).toBe('lane-speed=0|lane-density=0|seed=hop-test-001');
  });

  it('derives a daily seed from ?today and echoes raw float strings', () => {
    const c = cfg('today=2026-02-02&deterministic=1&lane-speed=0.5&lane-density=0.25');
    expect(c.seed).toBe('daily-2026-02-02');
    expect(difficultyText(c)).toBe('lane-speed=0.5|lane-density=0.25|seed=daily-2026-02-02');
  });
});

describe('deterministic-only knobs are gated', () => {
  it('honours die-after / start-x / start-lane / scripted-traffic only with deterministic=1', () => {
    const on = cfg('deterministic=1&die-after=6&start-x=90&start-lane=30&scripted-traffic=hit');
    expect(on.dieAfter).toBe(6);
    expect(on.startX).toBe(90);
    expect(on.startLane).toBe(30);
    expect(on.scriptedTraffic).toBe('hit');

    const off = cfg('die-after=6&start-x=90&start-lane=30&scripted-traffic=hit');
    expect(off.dieAfter).toBeNull();
    expect(off.startX).toBe(50);
    expect(off.startLane).toBe(0);
    expect(off.scriptedTraffic).toBeNull();
  });

  it('only accepts hit|gap for scripted-traffic', () => {
    expect(cfg('deterministic=1&scripted-traffic=boom').scriptedTraffic).toBeNull();
    expect(cfg('deterministic=1&scripted-traffic=gap').scriptedTraffic).toBe('gap');
  });
});

describe('shared score landing', () => {
  it('reads ?score', () => {
    expect(cfg('score=6&seed=hop-test-001').sharedScore).toBe(6);
    expect(cfg('seed=hop-test-001').sharedScore).toBeNull();
  });
});

describe('defaults', () => {
  it('falls back to lane-speed 1 / density 0.5 and a random hop- seed', () => {
    const c = cfg('');
    expect(c.laneSpeed).toBe(1);
    expect(c.laneDensity).toBe(0.5);
    expect(c.seed.startsWith('hop-')).toBe(true);
  });
  it('randomSeed is RFC-friendly', () => {
    expect(randomSeed(() => 0.5)).toMatch(/^hop-[a-z0-9]{4}$/);
  });
  it('clamps density to [0,1] for simulation but keeps raw for echo', () => {
    const c = cfg('lane-density=9');
    expect(c.laneDensity).toBe(1);
    expect(c.laneDensityRaw).toBe('9');
  });
});
