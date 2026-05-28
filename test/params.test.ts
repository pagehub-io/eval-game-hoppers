import { describe, it, expect } from "vitest";
import { parseParams, difficultyString } from "../src/params.js";

describe("difficulty-active echo", () => {
  it("reproduces literal URL values verbatim (the exact grader contract)", () => {
    const p = parseParams("?seed=hop-test-001&lane-speed=0&lane-density=0&deterministic=1", "hop-x");
    expect(difficultyString(p)).toBe("lane-speed=0|lane-density=0|seed=hop-test-001");
  });

  it("uses defaults 1.0 / 0.5 and the fallback seed when params are absent", () => {
    const p = parseParams("", "hop-abcd");
    expect(difficultyString(p)).toBe("lane-speed=1.0|lane-density=0.5|seed=hop-abcd");
  });

  it("does not reformat float-looking values", () => {
    const p = parseParams("?lane-speed=2.50&lane-density=0.90&seed=s", "x");
    expect(difficultyString(p)).toBe("lane-speed=2.50|lane-density=0.90|seed=s");
  });
});

describe("deterministic-only init params", () => {
  it("honors start-x / start-lane / die-after only with deterministic=1", () => {
    const det = parseParams("?deterministic=1&start-x=90&start-lane=4&die-after=6", "s");
    expect(det.deterministic).toBe(true);
    expect(det.startX).toBe(90);
    expect(det.startLane).toBe(4);
    expect(det.dieAfter).toBe(6);
  });

  it("ignores start-x / start-lane / die-after outside deterministic mode", () => {
    const live = parseParams("?start-x=90&start-lane=4&die-after=6", "s");
    expect(live.deterministic).toBe(false);
    expect(live.startX).toBe(50);
    expect(live.startLane).toBe(0);
    expect(live.dieAfter).toBe(null);
  });

  it("clamps start-x to 0..100", () => {
    expect(parseParams("?deterministic=1&start-x=180", "s").startX).toBe(100);
    expect(parseParams("?deterministic=1&start-x=-5", "s").startX).toBe(0);
  });
});

describe("numeric parsing", () => {
  it("parses lane-speed and lane-density as numbers, clamping density to [0,1]", () => {
    const p = parseParams("?lane-speed=0&lane-density=0.9", "s");
    expect(p.laneSpeed).toBe(0);
    expect(p.laneDensity).toBe(0.9);
    expect(parseParams("?lane-density=5", "s").laneDensity).toBe(1);
  });

  it("reads ?score into sharedScore", () => {
    expect(parseParams("?score=6&seed=hop-test-001", "s").sharedScore).toBe(6);
    expect(parseParams("?seed=hop-test-001", "s").sharedScore).toBe(null);
  });
});
