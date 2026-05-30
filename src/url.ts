export type ScriptedTraffic = 'hit' | 'gap' | null;

export interface URLParams {
  seed: string;
  rawSeedParam: string | null;
  today: string | null;
  laneSpeedStr: string;
  laneSpeed: number;
  laneDensityStr: string;
  laneDensity: number;
  deterministic: boolean;
  dieAfter: number | null;
  startX: number;
  startLane: number;
  clockPin: number | null;
  scriptedTraffic: ScriptedTraffic;
  creator: boolean;
  sharedScore: number | null;
  sharedSeed: string | null;
}

const DEFAULT_LANE_SPEED = '1.0';
const DEFAULT_LANE_DENSITY = '0.5';

function genSeed(): string {
  const hex = Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0');
  return `hop-${hex}`;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function parseNum(value: string | null, def: number): number {
  if (value === null) return def;
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : def;
}

function parseInteger(value: string | null, def: number): number {
  if (value === null) return def;
  const n = parseInt(value, 10);
  return Number.isFinite(n) ? n : def;
}

export function parseURL(search: string): URLParams {
  const p = new URLSearchParams(search);

  const today = p.get('today');
  const rawSeedParam = p.get('seed');
  const seed = today ? `daily-${today}` : (rawSeedParam ?? genSeed());

  const laneSpeedStr = p.get('lane-speed') ?? DEFAULT_LANE_SPEED;
  const laneDensityStr = p.get('lane-density') ?? DEFAULT_LANE_DENSITY;

  const deterministic = p.get('deterministic') === '1';

  const dieAfterRaw = p.get('die-after');
  const dieAfter = deterministic && dieAfterRaw !== null
    ? parseInteger(dieAfterRaw, 0)
    : null;

  const startXRaw = p.get('start-x');
  const startX = deterministic && startXRaw !== null
    ? clamp(parseNum(startXRaw, 50), 0, 100)
    : 50;

  const startLaneRaw = p.get('start-lane');
  const startLane = deterministic && startLaneRaw !== null
    ? Math.max(0, parseInteger(startLaneRaw, 0))
    : 0;

  const clockRaw = p.get('clock');
  const clockPin = clockRaw !== null ? parseNum(clockRaw, 0) : null;

  const stRaw = p.get('scripted-traffic');
  const scriptedTraffic: ScriptedTraffic = stRaw === 'hit'
    ? 'hit'
    : stRaw === 'gap'
      ? 'gap'
      : null;

  const creator = p.get('creator') === '1';

  const scoreRaw = p.get('score');
  const sharedScore = scoreRaw !== null ? parseInteger(scoreRaw, 0) : null;
  const sharedSeed = sharedScore !== null ? (rawSeedParam ?? seed) : null;

  return {
    seed,
    rawSeedParam,
    today,
    laneSpeedStr,
    laneSpeed: parseNum(laneSpeedStr, 1),
    laneDensityStr,
    laneDensity: clamp(parseNum(laneDensityStr, 0.5), 0, 1),
    deterministic,
    dieAfter,
    startX,
    startLane,
    clockPin,
    scriptedTraffic,
    creator,
    sharedScore,
    sharedSeed,
  };
}
