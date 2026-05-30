// Pure world model: lane kinds, obstacle layout, and the drift position
// function. None of this touches the DOM, so it is unit-testable and (more
// importantly) deterministic: a lane's obstacles are a pure function of
// (seed, absolute lane index), and an obstacle's on-screen X is a pure function
// of (obstacle, animation clock, lane-speed).

import { laneRng } from "./rng";

export type LaneKind = "bank" | "grass" | "road" | "riverbed";
export type ObstacleKind = "vehicle" | "log";
export type Facing = "left" | "right";

export interface Obstacle {
  /** Stable id across renders/hops: derived from absolute lane + slot index. */
  id: string;
  kind: ObstacleKind;
  /** Clock=0 origin position (percent across the lane, 0..100). */
  xBase: number;
  /** Drift direction: +1 → right, -1 → left. */
  dir: number;
  facing: Facing;
  /** Per-object speed multiplier (variety). */
  speedMul: number;
  /** Hit-box width as a percent of lane width. */
  widthPct: number;
}

// Viewport: 2 lanes behind the player + the current lane + 6 ahead = 9 lanes.
export const LANES_BEHIND = 2;
export const LANES_AHEAD = 6;
export const VISIBLE_LANES = LANES_BEHIND + 1 + LANES_AHEAD; // 9

// Base drift rate in percent-of-lane per second (scaled by lane-speed and the
// per-object speedMul). Chosen so a few seconds of clock produces visible drift.
export const DRIFT_PCT_PER_SEC = 18;

// Logs are always evenly spaced so a riverbed is always crossable: the centre
// log sits at ~50%, guaranteeing one log within boarding reach of lane centre.
export const LOG_BASES = [17, 50, 83];

/**
 * Lane kind is a pure function of the ABSOLUTE lane index. Cadence:
 *   n <= 0           → bank      (safe start zone)
 *   n % 3 === 1      → grass     (safe rest lane)
 *   n % 3 === 2      → road      (vehicles; collision = die)
 *   n % 3 === 0,n>0  → riverbed  (logs; must be on a log = die otherwise)
 */
export function laneKind(absLane: number): LaneKind {
  if (absLane <= 0) return "bank";
  const m = absLane % 3;
  if (m === 1) return "grass";
  if (m === 2) return "road";
  return "riverbed";
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

/**
 * Obstacles for a lane, deterministic from (seed, absLane). `density` gates
 * spawning: density === 0 → an empty lane (deterministic playthrough mode).
 *
 * - riverbed: exactly 3 logs (when density > 0) at ~17/50/83 + small jitter.
 * - road:     round(density*4) vehicles, evenly spread, so a high density
 *             reliably populates every road lane (needed for the facing audit).
 * - bank/grass: never any obstacles.
 */
export function generateObstacles(seed: string, absLane: number, density: number): Obstacle[] {
  const kind = laneKind(absLane);
  if (density <= 0) return [];

  // Drift alternates by lane parity so adjacent lanes go opposite ways (and so
  // both facings are always on screen at once).
  const dir = absLane % 2 === 0 ? 1 : -1;
  const facing: Facing = dir === 1 ? "right" : "left";
  const rng = laneRng(seed, absLane);

  if (kind === "riverbed") {
    return LOG_BASES.map((base, i) => {
      const jitter = (rng() - 0.5) * 8; // ±4
      const xBase = clamp(base + jitter, 6, 94);
      return {
        id: `o-${absLane}-${i}`,
        kind: "log" as const,
        xBase,
        dir,
        facing,
        speedMul: 0.7 + rng() * 0.5,
        widthPct: 24,
      };
    });
  }

  if (kind === "road") {
    const count = clamp(Math.round(density * 4), 0, 4);
    const obs: Obstacle[] = [];
    for (let i = 0; i < count; i++) {
      const slotCenter = ((i + 0.5) / count) * 100;
      const jitterRange = (100 / count) * 0.45;
      const jitter = (rng() - 0.5) * jitterRange;
      const xBase = clamp(slotCenter + jitter, 4, 96);
      obs.push({
        id: `o-${absLane}-${i}`,
        kind: "vehicle",
        xBase,
        dir,
        facing,
        speedMul: 0.8 + rng() * 0.7,
        widthPct: 16,
      });
    }
    return obs;
  }

  return [];
}

/**
 * On-screen X (percent, 0..100) of an obstacle at a given animation time.
 * Drift derives from a monotonic clock, so this is stable across renders/hops
 * for a fixed clock — clock=0 returns exactly xBase.
 */
export function obstacleX(o: Obstacle, animMs: number, laneSpeed: number): number {
  const drift = laneSpeed * o.speedMul * o.dir * (animMs / 1000) * DRIFT_PCT_PER_SEC;
  let x = o.xBase + drift;
  x = ((x % 100) + 100) % 100; // wrap into [0, 100)
  return x;
}

/**
 * Difficulty ramp: the further the player has travelled, the faster lanes
 * scroll. Always > base for currentLane > 0.
 */
export function effectiveSpeed(laneSpeed: number, currentLane: number): number {
  return laneSpeed * (1 + Math.max(0, currentLane) * 0.05);
}

/** Absolute lane indices visible given the player's current absolute lane. */
export function visibleLaneIndices(currentLane: number): number[] {
  const out: number[] = [];
  for (let rel = -LANES_BEHIND; rel <= LANES_AHEAD; rel++) {
    out.push(currentLane + rel);
  }
  return out;
}
