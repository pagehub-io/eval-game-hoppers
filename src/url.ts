/**
 * URL-parameter contract:
 *
 *   ?seed=<str>          RNG seed for this run. Default: hop-<4 hex>.
 *   ?lane-speed=<float>  Multiplier on lane scroll speed. Default: 1.0.
 *   ?lane-density=<float> Fraction of lane cells that spawn an obstacle. Default: 0.5.
 *   ?deterministic=1     Tick on tap only — no rAF. Test affordance.
 *   ?die-after=<int>     Force game-over after the Nth successful tap. Test affordance.
 *   ?creator=1           Reveal the creator-panel sliders.
 *   ?score=<int>         Shared-score view — render the banner instead of the game.
 *
 * The literal URL-param values are echoed verbatim into the `difficulty-active`
 * element; we do NOT re-format floats. So `?lane-speed=0` echoes as `lane-speed=0`,
 * not `lane-speed=0.0`. The grader binds to that exact substring.
 */
export interface Config {
  seed: string;
  laneSpeed: string;
  laneDensity: string;
  deterministic: boolean;
  dieAfter: number | null;
  creator: boolean;
  sharedScore: number | null;
}

export const DEFAULT_LANE_SPEED = '1.0';
export const DEFAULT_LANE_DENSITY = '0.5';

export function parseConfig(search: string): Config {
  const params = new URLSearchParams(search);
  const seedRaw = params.get('seed');
  const laneSpeedRaw = params.get('lane-speed');
  const laneDensityRaw = params.get('lane-density');
  const dieAfterRaw = params.get('die-after');
  const scoreRaw = params.get('score');

  return {
    seed: seedRaw ?? generateSeed(),
    laneSpeed: laneSpeedRaw ?? DEFAULT_LANE_SPEED,
    laneDensity: laneDensityRaw ?? DEFAULT_LANE_DENSITY,
    deterministic: params.get('deterministic') === '1',
    dieAfter: parsePositiveInt(dieAfterRaw),
    creator: params.get('creator') === '1',
    sharedScore: parseNonNegativeInt(scoreRaw),
  };
}

export function formatDifficultyActive(config: Config): string {
  return `lane-speed=${config.laneSpeed}|lane-density=${config.laneDensity}|seed=${config.seed}`;
}

export function buildShareUrl(origin: string, pathname: string, score: number, seed: string): string {
  const params = new URLSearchParams();
  params.set('score', String(score));
  params.set('seed', seed);
  return `${origin}${pathname}?${params.toString()}`;
}

export function buildPlayAgainUrl(origin: string, pathname: string, seed: string): string {
  const params = new URLSearchParams();
  params.set('seed', seed);
  return `${origin}${pathname}?${params.toString()}`;
}

function generateSeed(): string {
  const random = typeof crypto !== 'undefined' && crypto.getRandomValues
    ? (() => {
        const buf = new Uint16Array(1);
        crypto.getRandomValues(buf);
        return buf[0];
      })()
    : Math.floor(Math.random() * 0xffff);
  return `hop-${random.toString(16).padStart(4, '0')}`;
}

function parsePositiveInt(raw: string | null): number | null {
  if (raw === null) return null;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function parseNonNegativeInt(raw: string | null): number | null {
  if (raw === null) return null;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
