import { describe, it, expect } from "vitest";
import { laneRng, mulberry32, xmur3 } from "./rng";

describe("seeded RNG", () => {
  it("is deterministic for the same seed", () => {
    const a = mulberry32(xmur3("hop-test-001")());
    const b = mulberry32(xmur3("hop-test-001")());
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  it("produces floats in [0,1)", () => {
    const r = laneRng("hop-test-001", 3);
    for (let i = 0; i < 1000; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it("varies across lanes", () => {
    const a = laneRng("seed", 2)();
    const b = laneRng("seed", 3)();
    expect(a).not.toBe(b);
  });

  it("laneRng is reproducible per (seed, lane)", () => {
    const a = laneRng("seed", 5);
    const b = laneRng("seed", 5);
    expect([a(), a()]).toEqual([b(), b()]);
  });
});
