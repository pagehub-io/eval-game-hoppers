import { describe, it, expect } from 'vitest';
import { laneRng, mulberry32, hashSeed } from './rng';

describe('seeded rng', () => {
  it('is deterministic for the same seed+lane', () => {
    const a = laneRng('hop-test-001', 3);
    const b = laneRng('hop-test-001', 3);
    const seqA = [a(), a(), a()];
    const seqB = [b(), b(), b()];
    expect(seqA).toEqual(seqB);
  });

  it('differs across lanes and seeds', () => {
    expect(laneRng('s', 3)()).not.toBe(laneRng('s', 4)());
    expect(laneRng('a', 3)()).not.toBe(laneRng('b', 3)());
  });

  it('emits floats in [0,1)', () => {
    const r = mulberry32(hashSeed('x'));
    for (let i = 0; i < 200; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});
