// URL-parameter parsing for the hopper game.
//
// Two distinct concerns live here:
//   * Raw verbatim strings (laneSpeedRaw / laneDensityRaw / seed) drive the
//     `difficulty-active` echo, which must reproduce the literal URL values
//     character-for-character (e.g. "0", not "0.0").
//   * Parsed numbers drive the simulation.

export interface GameParams {
  // Verbatim strings for the difficulty echo.
  laneSpeedRaw: string;
  laneDensityRaw: string;
  seed: string;

  // Parsed numeric values for the simulation.
  laneSpeed: number;
  laneDensity: number;

  // Test-surface flags (deterministic mode only, except `creator`/`score`).
  deterministic: boolean;
  dieAfter: number | null;
  startX: number;
  startLane: number;

  creator: boolean;
  /** Present only on a shared-score landing (?score=N). */
  sharedScore: number | null;
}

const DEFAULT_LANE_SPEED = "1.0";
const DEFAULT_LANE_DENSITY = "0.5";

function toFiniteNumber(value: string, fallback: number): number {
  const n = Number.parseFloat(value);
  return Number.isFinite(n) ? n : fallback;
}

function toInt(value: string | null): number | null {
  if (value === null) return null;
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? n : null;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

/** Generate an RFC-friendly random seed token, e.g. "hop-9f2a". */
export function randomSeed(rand: () => number = Math.random): string {
  const token = Math.floor(rand() * 0xffff)
    .toString(16)
    .padStart(4, "0");
  return `hop-${token}`;
}

/**
 * Parse a query string (with or without leading "?") into GameParams.
 * `seedFallback` lets callers inject a stable random seed when ?seed is absent.
 */
export function parseParams(search: string, seedFallback: string = randomSeed()): GameParams {
  const q = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);

  const deterministic = q.get("deterministic") === "1";

  const laneSpeedRaw = q.get("lane-speed") ?? DEFAULT_LANE_SPEED;
  const laneDensityRaw = q.get("lane-density") ?? DEFAULT_LANE_DENSITY;
  const seed = q.get("seed") ?? seedFallback;

  const laneSpeed = Math.max(0, toFiniteNumber(laneSpeedRaw, 1.0));
  const laneDensity = clamp(toFiniteNumber(laneDensityRaw, 0.5), 0, 1);

  // start-x / start-lane / die-after are deterministic-mode-only init params.
  const startX = deterministic ? clamp(toInt(q.get("start-x")) ?? 50, 0, 100) : 50;
  const startLane = deterministic ? toInt(q.get("start-lane")) ?? 0 : 0;
  const dieAfter = deterministic ? toInt(q.get("die-after")) : null;

  const creator = q.get("creator") === "1";
  const sharedScore = toInt(q.get("score"));

  return {
    laneSpeedRaw,
    laneDensityRaw,
    seed,
    laneSpeed,
    laneDensity,
    deterministic,
    dieAfter,
    startX,
    startLane,
    creator,
    sharedScore,
  };
}

/** The exact `difficulty-active` text contract: pipe-separated, verbatim values. */
export function difficultyString(p: GameParams): string {
  return `lane-speed=${p.laneSpeedRaw}|lane-density=${p.laneDensityRaw}|seed=${p.seed}`;
}
