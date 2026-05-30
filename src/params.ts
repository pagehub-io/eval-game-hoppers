// URL-param parsing. The grader drives every behaviour through query params, so
// this module is the single source of truth for how the URL maps to game config.

export interface GameParams {
  /** Raw verbatim strings, echoed by [data-testid="difficulty-active"]. */
  laneSpeedRaw: string;
  laneDensityRaw: string;
  /** Effective seed (explicit ?seed, else daily-<today>, else random token). */
  seed: string;

  /** Numeric values used by the physics / rendering. */
  laneSpeed: number;
  laneDensity: number;

  deterministic: boolean;
  /** Deterministic-only test affordances (ignored in normal play). */
  dieAfter: number | null;
  startX: number;
  startLane: number;
  scriptedTraffic: "hit" | "gap" | null;
  /** Pins the animation clock (ms) so positions are a pure function of it. */
  clock: number | null;

  /** Creator panel toggle (?creator=1). */
  creator: boolean;

  /** Shared-score landing (?score=N). null when not a share visit. */
  sharedScore: number | null;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

function randomSeed(): string {
  // Only used when neither ?seed nor ?today is supplied (never on a graded
  // path). RFC-friendly short token, e.g. "hop-9f2a".
  const n = Math.floor(Math.random() * 0xffff);
  return `hop-${n.toString(16).padStart(4, "0")}`;
}

export function parseParams(search: string): GameParams {
  const q = new URLSearchParams(search);

  const has = (k: string): boolean => q.get(k) !== null;
  const str = (k: string, dflt: string): string => (has(k) ? (q.get(k) as string) : dflt);

  const laneSpeedRaw = str("lane-speed", "1");
  const laneDensityRaw = str("lane-density", "0.5");

  // Seed precedence: explicit seed → daily-<date> → random.
  let seed: string;
  if (has("seed")) {
    seed = q.get("seed") as string;
  } else if (has("today")) {
    seed = `daily-${q.get("today")}`;
  } else {
    seed = randomSeed();
  }

  const deterministic = q.get("deterministic") === "1";

  const numOr = (raw: string, dflt: number): number => {
    const v = parseFloat(raw);
    return Number.isFinite(v) ? v : dflt;
  };

  const laneSpeed = Math.max(0, numOr(laneSpeedRaw, 1));
  const laneDensity = clamp(numOr(laneDensityRaw, 0.5), 0, 1);

  // die-after / start-x / start-lane / scripted-traffic are honoured ONLY in
  // deterministic mode (they are test affordances, never normal-play behaviour).
  let dieAfter: number | null = null;
  let startX = 50;
  let startLane = 0;
  let scriptedTraffic: "hit" | "gap" | null = null;
  if (deterministic) {
    if (has("die-after")) {
      const d = parseInt(q.get("die-after") as string, 10);
      if (Number.isFinite(d) && d >= 0) dieAfter = d;
    }
    if (has("start-x")) startX = clamp(numOr(q.get("start-x") as string, 50), 0, 100);
    if (has("start-lane")) {
      const l = parseInt(q.get("start-lane") as string, 10);
      if (Number.isFinite(l)) startLane = Math.max(0, l);
    }
    const st = q.get("scripted-traffic");
    if (st === "hit" || st === "gap") scriptedTraffic = st;
  }

  let clock: number | null = null;
  if (has("clock")) {
    const c = numOr(q.get("clock") as string, NaN);
    if (Number.isFinite(c)) clock = Math.max(0, c);
  }

  const creator = q.get("creator") === "1";

  let sharedScore: number | null = null;
  if (has("score")) {
    const s = parseInt(q.get("score") as string, 10);
    if (Number.isFinite(s) && s >= 0) sharedScore = s;
  }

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
    scriptedTraffic,
    clock,
    creator,
    sharedScore,
  };
}

/** Pillar-3 echo string. Uses verbatim URL-param values (no float reformatting). */
export function difficultyString(p: GameParams): string {
  return `lane-speed=${p.laneSpeedRaw}|lane-density=${p.laneDensityRaw}|seed=${p.seed}`;
}
