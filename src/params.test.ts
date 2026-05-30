import { describe, it, expect } from "vitest";
import { parseParams, difficultyString } from "./params";

describe("parseParams", () => {
  it("echoes verbatim values in the difficulty string (playthrough)", () => {
    const p = parseParams("?seed=hop-test-001&lane-speed=0&lane-density=0&deterministic=1&die-after=6&start-x=90");
    expect(difficultyString(p)).toBe("lane-speed=0|lane-density=0|seed=hop-test-001");
    expect(p.deterministic).toBe(true);
    expect(p.dieAfter).toBe(6);
    expect(p.startX).toBe(90);
    expect(p.laneSpeed).toBe(0);
    expect(p.laneDensity).toBe(0);
  });

  it("derives a daily seed from ?today and keeps verbatim difficulty values", () => {
    const p = parseParams("?today=2026-02-02&deterministic=1&lane-speed=0.5&lane-density=0.25");
    expect(p.seed).toBe("daily-2026-02-02");
    expect(difficultyString(p)).toBe("lane-speed=0.5|lane-density=0.25|seed=daily-2026-02-02");
  });

  it("prefers an explicit seed over ?today", () => {
    const p = parseParams("?seed=hop-x&today=2026-02-02");
    expect(p.seed).toBe("hop-x");
  });

  it("ignores die-after / start-x / start-lane / scripted-traffic outside deterministic mode", () => {
    const p = parseParams("?die-after=6&start-x=90&start-lane=30&scripted-traffic=hit");
    expect(p.dieAfter).toBeNull();
    expect(p.startX).toBe(50);
    expect(p.startLane).toBe(0);
    expect(p.scriptedTraffic).toBeNull();
  });

  it("honours deterministic-only init params when deterministic=1", () => {
    const p = parseParams("?deterministic=1&start-lane=30&lane-speed=1");
    expect(p.startLane).toBe(30);
    const r = parseParams("?deterministic=1&scripted-traffic=gap");
    expect(r.scriptedTraffic).toBe("gap");
  });

  it("parses the clock pin", () => {
    const p = parseParams("?deterministic=1&clock=3000");
    expect(p.clock).toBe(3000);
    expect(parseParams("?seed=x").clock).toBeNull();
  });

  it("reads the shared-score landing param", () => {
    const p = parseParams("?score=6&seed=hop-test-001");
    expect(p.sharedScore).toBe(6);
    expect(parseParams("?seed=x").sharedScore).toBeNull();
  });

  it("applies sensible defaults", () => {
    const p = parseParams("?seed=hop-x");
    expect(p.laneSpeedRaw).toBe("1");
    expect(p.laneDensityRaw).toBe("0.5");
    expect(p.laneSpeed).toBe(1);
    expect(p.laneDensity).toBe(0.5);
    expect(p.deterministic).toBe(false);
  });
});
