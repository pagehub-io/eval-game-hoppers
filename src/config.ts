// URL-param parsing. Everything the grader and content creators can tune lives
// here. Deterministic-only knobs (die-after / start-x / start-lane / scripted
// traffic) are silently ignored unless ?deterministic=1, exactly like the spec.

export interface Config {
  /** Resolved RNG seed (daily-<date> when ?today is set, else ?seed, else random). */
  seed: string;
  laneSpeed: number;
  /** Verbatim ?lane-speed string for the difficulty echo (no float reformatting). */
  laneSpeedRaw: string;
  laneDensity: number;
  laneDensityRaw: string;
  deterministic: boolean;
  /** Force game-over right after the Nth successful hop (deterministic only). */
  dieAfter: number | null;
  /** Initial lateral position 0..100 (deterministic only). */
  startX: number;
  /** Initial absolute lane (deterministic only). */
  startLane: number;
  /** Scripted collision tier (deterministic only). */
  scriptedTraffic: 'hit' | 'gap' | null;
  creator: boolean;
  /** When set, render the shared-score landing instead of auto-playing. */
  sharedScore: number | null;
}

const SEED_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** A short, copy-paste-friendly random seed token, e.g. "hop-9f2a". */
export function randomSeed(rand: () => number = Math.random): string {
  let s = '';
  for (let i = 0; i < 4; i++) s += SEED_CHARS[Math.floor(rand() * SEED_CHARS.length)];
  return `hop-${s}`;
}

function num(raw: string | null, fallback: number): number {
  if (raw === null) return fallback;
  const v = Number(raw);
  return Number.isFinite(v) ? v : fallback;
}

function int(raw: string | null, fallback: number): number {
  if (raw === null) return fallback;
  const v = parseInt(raw, 10);
  return Number.isFinite(v) ? v : fallback;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function parseConfig(params: URLSearchParams): Config {
  const deterministic = params.get('deterministic') === '1';

  // Seed resolution: ?today wins (daily challenge), then ?seed, then random.
  const today = params.get('today');
  const seedParam = params.get('seed');
  const seed = today ? `daily-${today}` : seedParam ?? randomSeed();

  const laneSpeedRaw = params.get('lane-speed');
  const laneDensityRaw = params.get('lane-density');
  const laneSpeed = Math.max(0, num(laneSpeedRaw, 1));
  const laneDensity = clamp(num(laneDensityRaw, 0.5), 0, 1);

  const dieAfter =
    deterministic && params.get('die-after') !== null
      ? Math.max(0, int(params.get('die-after'), 0))
      : null;
  const startX =
    deterministic && params.get('start-x') !== null
      ? clamp(int(params.get('start-x'), 50), 0, 100)
      : 50;
  const startLane =
    deterministic && params.get('start-lane') !== null
      ? Math.max(0, int(params.get('start-lane'), 0))
      : 0;

  const st = params.get('scripted-traffic');
  const scriptedTraffic =
    deterministic && (st === 'hit' || st === 'gap') ? st : null;

  const scoreRaw = params.get('score');
  const sharedScore = scoreRaw !== null ? Math.max(0, int(scoreRaw, 0)) : null;

  return {
    seed,
    laneSpeed,
    laneSpeedRaw: laneSpeedRaw ?? '1',
    laneDensity,
    laneDensityRaw: laneDensityRaw ?? '0.5',
    deterministic,
    dieAfter,
    startX,
    startLane,
    scriptedTraffic,
    creator: params.get('creator') === '1',
    sharedScore,
  };
}

/** The exact pipe-separated telemetry string the grader reads verbatim. */
export function difficultyText(cfg: Config): string {
  return `lane-speed=${cfg.laneSpeedRaw}|lane-density=${cfg.laneDensityRaw}|seed=${cfg.seed}`;
}
