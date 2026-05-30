import { describe, it, expect } from "vitest";
import {
  laneKind,
  generateObstacles,
  obstacleX,
  effectiveSpeed,
  visibleLaneIndices,
  LOG_BASES,
} from "./world";

describe("laneKind cadence", () => {
  it("treats lanes <= 0 as bank", () => {
    expect(laneKind(-2)).toBe("bank");
    expect(laneKind(-1)).toBe("bank");
    expect(laneKind(0)).toBe("bank");
  });

  it("follows grass/road/riverbed for n>0", () => {
    expect(laneKind(1)).toBe("grass");
    expect(laneKind(2)).toBe("road");
    expect(laneKind(3)).toBe("riverbed");
    expect(laneKind(4)).toBe("grass");
    expect(laneKind(5)).toBe("road");
    expect(laneKind(6)).toBe("riverbed");
  });

  it("produces the graded counts for the starting 9-lane window (-2..6)", () => {
    const kinds = visibleLaneIndices(0).map(laneKind);
    const count = (k: string) => kinds.filter((x) => x === k).length;
    expect(count("bank")).toBe(3);
    expect(count("grass")).toBe(2);
    expect(count("road")).toBe(2);
    expect(count("riverbed")).toBe(2);
  });
});

describe("visibleLaneIndices", () => {
  it("spans 2 behind through 6 ahead", () => {
    expect(visibleLaneIndices(0)).toEqual([-2, -1, 0, 1, 2, 3, 4, 5, 6]);
    expect(visibleLaneIndices(30)).toEqual([28, 29, 30, 31, 32, 33, 34, 35, 36]);
  });
});

describe("generateObstacles", () => {
  it("spawns nothing when density is 0 (deterministic playthrough mode)", () => {
    for (const lane of [-2, 0, 1, 2, 3, 5, 6]) {
      expect(generateObstacles("hop-test-001", lane, 0)).toEqual([]);
    }
  });

  it("always spawns exactly 3 logs per riverbed when density > 0", () => {
    for (const lane of [3, 6, 9, 30]) {
      const obs = generateObstacles("hop-inv", lane, 0.9);
      const logs = obs.filter((o) => o.kind === "log");
      expect(logs).toHaveLength(3);
    }
  });

  it("keeps a riverbed reachable: a log within +/-32 of lane centre", () => {
    for (const seed of ["hop-test-001", "hop-inv", "daily-2026-02-02"]) {
      for (const lane of [3, 6, 12, 33]) {
        const logs = generateObstacles(seed, lane, 0.9);
        const reachable = logs.some((l) => Math.abs(l.xBase - 50) <= 32);
        expect(reachable).toBe(true);
      }
    }
  });

  it("places log bases near 17/50/83", () => {
    const logs = generateObstacles("hop-test-001", 3, 0.9);
    logs.forEach((l, i) => {
      expect(Math.abs(l.xBase - LOG_BASES[i])).toBeLessThanOrEqual(5);
    });
  });

  it("populates every road lane at high density (facing audit needs >=1)", () => {
    for (const lane of [2, 5, 8, 32]) {
      const vehicles = generateObstacles("hop-test-001", lane, 0.9).filter(
        (o) => o.kind === "vehicle",
      );
      expect(vehicles.length).toBeGreaterThanOrEqual(1);
    }
  });

  it("alternates facing by lane parity, giving both directions on screen", () => {
    const road2 = generateObstacles("hop-test-001", 2, 0.9)[0];
    const road5 = generateObstacles("hop-test-001", 5, 0.9)[0];
    expect(road2.facing).toBe("right");
    expect(road5.facing).toBe("left");
  });

  it("is a pure function of (seed, lane): identical across calls", () => {
    const a = generateObstacles("hop-test-001", 2, 0.9);
    const b = generateObstacles("hop-test-001", 2, 0.9);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});

describe("obstacleX drift", () => {
  it("returns xBase exactly at clock 0", () => {
    const [o] = generateObstacles("hop-test-001", 2, 0.9);
    expect(obstacleX(o, 0, 1)).toBeCloseTo(o.xBase, 6);
  });

  it("drifts measurably at clock 3000 with lane-speed 1", () => {
    const obs = generateObstacles("hop-test-001", 2, 0.9);
    for (const o of obs) {
      const left = obstacleX(o, 3000, 1);
      expect(Math.abs(left - o.xBase)).toBeGreaterThan(1);
    }
  });

  it("does not drift when lane-speed is 0", () => {
    const obs = generateObstacles("hop-test-001", 2, 0.9);
    for (const o of obs) {
      expect(obstacleX(o, 9999, 0)).toBeCloseTo(o.xBase, 6);
    }
  });

  it("stays within [0,100)", () => {
    const obs = generateObstacles("hop-test-001", 5, 0.9);
    for (const o of obs) {
      for (const t of [0, 1000, 3000, 12345]) {
        const x = obstacleX(o, t, 2);
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThan(100);
      }
    }
  });
});

describe("effectiveSpeed ramp", () => {
  it("equals base at lane 0", () => {
    expect(effectiveSpeed(1, 0)).toBe(1);
  });
  it("exceeds base at a high start lane", () => {
    expect(effectiveSpeed(1, 30)).toBeGreaterThan(1);
    expect(effectiveSpeed(1, 30)).toBeCloseTo(2.5, 6);
  });
});
