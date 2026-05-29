import { describe, it, expect } from 'vitest';
import { laneKind, laneObstacles, effectiveSpeed } from './lanes';
import { parseConfig } from './config';

function cfg(qs: string) {
  return parseConfig(new URLSearchParams(qs));
}

describe('laneKind cadence', () => {
  it('classifies the absolute lane index', () => {
    expect(laneKind(-2)).toBe('bank');
    expect(laneKind(-1)).toBe('bank');
    expect(laneKind(0)).toBe('bank');
    expect(laneKind(1)).toBe('grass');
    expect(laneKind(2)).toBe('road');
    expect(laneKind(3)).toBe('riverbed');
    expect(laneKind(4)).toBe('grass');
    expect(laneKind(5)).toBe('road');
    expect(laneKind(6)).toBe('riverbed');
  });

  it('produces the graded viewport counts at world.lane=0 (-2..6)', () => {
    const counts = { bank: 0, grass: 0, road: 0, riverbed: 0 };
    for (let abs = -2; abs <= 6; abs++) counts[laneKind(abs)]++;
    expect(counts).toEqual({ bank: 3, grass: 2, road: 2, riverbed: 2 });
  });
});

describe('riverbed logs', () => {
  const c = cfg('seed=hop-test-001&lane-density=0.9');

  it('always spawns exactly 3 logs regardless of density', () => {
    for (const density of ['0', '0.5', '0.9']) {
      const cc = cfg(`seed=hop-test-001&lane-density=${density}`);
      for (const abs of [3, 6, 9]) {
        const logs = laneObstacles(cc, abs).filter((o) => o.kind === 'log');
        expect(logs).toHaveLength(3);
      }
    }
  });

  it('keeps a log within reach of lane centre (|x-50| <= 32) on every riverbed', () => {
    for (const abs of [3, 6, 9, 12, 15]) {
      const logs = laneObstacles(c, abs);
      expect(logs.some((o) => Math.abs(o.xBase - 50) <= 32)).toBe(true);
    }
  });
});

describe('road vehicles', () => {
  it('scales count with density and spawns none at density 0', () => {
    expect(laneObstacles(cfg('seed=s&lane-density=0'), 2)).toHaveLength(0);
    expect(laneObstacles(cfg('seed=s&lane-density=0.5'), 2)).toHaveLength(2);
    expect(laneObstacles(cfg('seed=s&lane-density=0.9'), 2)).toHaveLength(4);
  });

  it('tags every vehicle with a facing and alternates by lane parity', () => {
    const c = cfg('seed=s&lane-density=0.9');
    const lane2 = laneObstacles(c, 2);
    const lane5 = laneObstacles(c, 5);
    expect(lane2.every((o) => o.facing === 'right')).toBe(true);
    expect(lane5.every((o) => o.facing === 'left')).toBe(true);
    // both facings present on the two visible roads => facing-both-present
    expect(lane2.length).toBeGreaterThan(0);
    expect(lane5.length).toBeGreaterThan(0);
  });
});

describe('bank / grass are safe (no obstacles)', () => {
  it('returns nothing', () => {
    const c = cfg('seed=s&lane-density=0.9');
    expect(laneObstacles(c, 0)).toHaveLength(0); // bank
    expect(laneObstacles(c, 1)).toHaveLength(0); // grass
    expect(laneObstacles(c, 4)).toHaveLength(0); // grass
  });
});

describe('effectiveSpeed ramp', () => {
  it('exceeds the base speed at a high start lane', () => {
    const c = cfg('lane-speed=1');
    expect(effectiveSpeed(c, 0)).toBe(1);
    expect(effectiveSpeed(c, 30)).toBeGreaterThan(1);
  });
  it('is finite and zero when base speed is zero', () => {
    const c = cfg('lane-speed=0');
    expect(effectiveSpeed(c, 6)).toBe(0);
    expect(Number.isFinite(effectiveSpeed(c, 6))).toBe(true);
  });
});
