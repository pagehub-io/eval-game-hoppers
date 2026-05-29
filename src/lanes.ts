import type { Config } from './config';
import { clamp } from './config';
import { laneRng } from './rng';

export type LaneKind = 'bank' | 'grass' | 'road' | 'riverbed';

export interface Obstacle {
  kind: 'log' | 'vehicle';
  /** Lateral position 0..100 across the lane (the rendered style.left). */
  xBase: number;
  /** Hit-box width as a percent of lane width. */
  widthPct: number;
  /** Drift direction for road vehicles; absent for logs. */
  facing?: 'left' | 'right';
  /** Per-object speed multiplier for the real-time drift loop. */
  speedMul: number;
}

/**
 * Lane kind is a pure function of the ABSOLUTE lane index, so a given lane
 * looks identical from any scroll offset and across seeds:
 *   index <= 0          -> bank      (safe starting riverbank)
 *   index % 3 === 1     -> grass     (safe rest lane)
 *   index % 3 === 2     -> road      (vehicles; collision = die)
 *   index % 3 === 0 (>0)-> riverbed  (logs; must ride one or die)
 */
export function laneKind(abs: number): LaneKind {
  if (abs <= 0) return 'bank';
  const m = abs % 3;
  if (m === 1) return 'grass';
  if (m === 2) return 'road';
  return 'riverbed';
}

const LOG_BASES = [17, 50, 83];

/**
 * Obstacles for one absolute lane.
 * - Riverbeds ALWAYS spawn exactly 3 logs near 17/50/83 (+ tiny jitter). The
 *   centre log stays within reach of lane-centre, so every riverbed is hopable.
 * - Roads spawn round(density * 4) vehicles (0..4), drifting by lane parity.
 * - Bank / grass lanes are empty (safe).
 */
export function laneObstacles(cfg: Config, abs: number): Obstacle[] {
  const kind = laneKind(abs);
  const rng = laneRng(cfg.seed, abs);

  if (kind === 'riverbed') {
    return LOG_BASES.map((base) => {
      const jitter = rng() * 8 - 4; // +/-4 keeps the centre log well within reach
      return {
        kind: 'log' as const,
        xBase: clamp(base + jitter, 3, 97),
        widthPct: 26,
        speedMul: 0.55 + rng() * 0.5,
      };
    });
  }

  if (kind === 'road') {
    const count = clamp(Math.round(cfg.laneDensity * 4), 0, 4);
    if (count === 0) return [];
    // Drift direction alternates by lane parity so adjacent roads oppose and
    // both facings are always on screen at once.
    const facing: 'left' | 'right' = abs % 2 === 0 ? 'right' : 'left';
    const out: Obstacle[] = [];
    for (let i = 0; i < count; i++) {
      const slot = ((i + 0.5) / count) * 100;
      out.push({
        kind: 'vehicle',
        xBase: clamp(slot + (rng() * 10 - 5), 4, 96),
        widthPct: 18,
        facing,
        speedMul: 0.7 + rng() * 0.8,
      });
    }
    return out;
  }

  return [];
}

/**
 * Difficulty ramps with depth: the deeper the player is, the faster lanes
 * scroll. effective = base lane-speed * (1 + lane * RAMP). Mirrored onto
 * game-root's data-effective-speed so creators can audit the ramp.
 */
const RAMP = 0.05;
export function effectiveSpeed(cfg: Config, lane: number): number {
  const v = cfg.laneSpeed * (1 + Math.max(0, lane) * RAMP);
  return Math.round(v * 1000) / 1000;
}
