import { describe, it, expect } from "vitest";
import {
  laneKind,
  laneFacing,
  generateObstacles,
  visibleLanes,
  VISIBLE_LANES,
} from "../src/world.js";

describe("laneKind cadence", () => {
  it("treats all lanes <= 0 as bank", () => {
    expect(laneKind(0)).toBe("bank");
    expect(laneKind(-1)).toBe("bank");
    expect(laneKind(-2)).toBe("bank");
    expect(laneKind(-50)).toBe("bank");
  });

  it("cycles grass/road/riverbed for n>0", () => {
    expect(laneKind(1)).toBe("grass"); // 1 % 3 == 1
    expect(laneKind(2)).toBe("road"); // 2 % 3 == 2
    expect(laneKind(3)).toBe("riverbed"); // 3 % 3 == 0
    expect(laneKind(4)).toBe("grass");
    expect(laneKind(5)).toBe("road");
    expect(laneKind(6)).toBe("riverbed");
    expect(laneKind(7)).toBe("grass");
  });
});

describe("visible viewport at the start of a run", () => {
  const lanes = visibleLanes(0);

  it("renders exactly 9 lanes spanning abs -2..6", () => {
    expect(lanes).toHaveLength(VISIBLE_LANES);
    expect(lanes.map((l) => l.abs)).toEqual([6, 5, 4, 3, 2, 1, 0, -1, -2]);
  });

  it("matches the grader's lane-kind counts (3 bank / 2 grass / 2 road / 2 riverbed)", () => {
    const count = (k: string) => lanes.filter((l) => l.kind === k).length;
    expect(count("bank")).toBe(3);
    expect(count("grass")).toBe(2);
    expect(count("road")).toBe(2);
    expect(count("riverbed")).toBe(2);
  });

  it("places grass at rel 1 and riverbed at rel 3 (cadence, not just counts)", () => {
    expect(lanes.find((l) => l.rel === 1)?.kind).toBe("grass");
    expect(lanes.find((l) => l.rel === 3)?.kind).toBe("riverbed");
    expect(lanes.find((l) => l.rel === 6)?.kind).toBe("riverbed");
  });
});

describe("obstacle generation", () => {
  it("spawns nothing when density is 0 (deterministic playthrough)", () => {
    for (const lane of [1, 2, 3, 4, 5, 6]) {
      expect(generateObstacles("hop-test-001", lane, 0)).toEqual([]);
    }
  });

  it("always spawns exactly 3 logs on a riverbed when density > 0", () => {
    for (const seed of ["hop-test-001", "alpha", "zzz-9", "hop-9f2a"]) {
      for (const lane of [3, 6, 9, 12]) {
        const obstacles = generateObstacles(seed, lane, 0.5);
        const logs = obstacles.filter((o) => o.kind === "log");
        expect(logs).toHaveLength(3);
        expect(obstacles.every((o) => o.kind === "log")).toBe(true);
      }
    }
  });

  it("spawns at least one vehicle on a road at high density", () => {
    for (const lane of [2, 5, 8, 11]) {
      const vehicles = generateObstacles("hop-test-001", lane, 0.9).filter(
        (o) => o.kind === "vehicle",
      );
      expect(vehicles.length).toBeGreaterThanOrEqual(1);
      expect(vehicles.length).toBeLessThanOrEqual(4);
    }
  });

  it("alternates vehicle facing by lane parity, so both directions are on screen", () => {
    expect(laneFacing(2)).toBe("right");
    expect(laneFacing(5)).toBe("left");
    const lane2 = generateObstacles("hop-test-001", 2, 0.9);
    const lane5 = generateObstacles("hop-test-001", 5, 0.9);
    expect(lane2.every((o) => o.facing === "right")).toBe(true);
    expect(lane5.every((o) => o.facing === "left")).toBe(true);
  });

  it("keeps log positions within bounds", () => {
    const logs = generateObstacles("hop-test-001", 3, 0.9);
    for (const log of logs) {
      expect(log.xBase).toBeGreaterThanOrEqual(0);
      expect(log.xBase).toBeLessThanOrEqual(100);
      expect(log.currentX).toBe(log.xBase);
    }
  });

  it("is deterministic for a given seed+lane+density", () => {
    const a = generateObstacles("hop-test-001", 2, 0.9);
    const b = generateObstacles("hop-test-001", 2, 0.9);
    expect(a).toEqual(b);
  });
});
