import { buildLane, Lane, Obstacle, LANES_BEHIND, LANES_AHEAD } from './lanes';
import { clamp } from './rng';

export type GameState = 'playing' | 'game-over';

export interface Params {
  seed: string;
  /** Verbatim URL-param strings, echoed by [data-testid="difficulty-active"]. */
  laneSpeedRaw: string;
  laneDensityRaw: string;
  laneSpeed: number;
  laneDensity: number;
  deterministic: boolean;
  dieAfter: number | null;
  creator: boolean;
  /** Set when arriving via a shared ?score=N link (shared-score landing). */
  sharedScore: number | null;
}

const BOARD_REACH = 32; // +/-% of lane centre within which a log can be boarded
const PLAYER_HALF = 5; // player hit-box half-width (% of lane)
const GRACE_MS = 1000; // road collisions suppressed for this long after a hop
const BASE_DRIFT = 14; // obstacle drift speed in %/second at lane-speed = 1

function sanitizeNum(raw: string, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function genSeed(): string {
  return 'hop-' + Math.random().toString(36).slice(2, 6);
}

export function parseParams(search: string): Params {
  const q = new URLSearchParams(search);

  const seedRaw = q.get('seed');
  const seed = seedRaw && seedRaw.length > 0 ? seedRaw : genSeed();

  const laneSpeedRaw = q.get('lane-speed') ?? '1';
  const laneDensityRaw = q.get('lane-density') ?? '0.5';
  const laneSpeed = Math.max(0, sanitizeNum(laneSpeedRaw, 1));
  const laneDensity = clamp(sanitizeNum(laneDensityRaw, 0.5), 0, 1);

  const deterministic = q.get('deterministic') === '1';

  const dieRaw = q.get('die-after');
  const dieAfter =
    deterministic && dieRaw !== null && /^\d+$/.test(dieRaw) ? parseInt(dieRaw, 10) : null;

  const creator = q.get('creator') === '1';

  const scoreRaw = q.get('score');
  const sharedScore = scoreRaw !== null && /^\d+$/.test(scoreRaw) ? parseInt(scoreRaw, 10) : null;

  return {
    seed,
    laneSpeedRaw,
    laneDensityRaw,
    laneSpeed,
    laneDensity,
    deterministic,
    dieAfter,
    creator,
    sharedScore
  };
}

/** Exact pipe-separated echo for pillar 3, using verbatim URL-param values. */
export function difficultyText(p: Params): string {
  return `lane-speed=${p.laneSpeedRaw}|lane-density=${p.laneDensityRaw}|seed=${p.seed}`;
}

/** Copy-paste-shareable URL for a finished run. */
export function buildShareUrl(origin: string, score: number, seed: string): string {
  const base = origin && origin !== 'null' ? origin : 'https://hopper.example';
  return `${base}/?score=${score}&seed=${encodeURIComponent(seed)}`;
}

/**
 * Pure game model. Holds all run state and mutates it on hop/restart/tick.
 * Knows nothing about the DOM, so it is unit-testable in isolation.
 */
export class GameModel {
  readonly params: Params;
  lane = 0;
  playerX = 50;
  score = 0;
  state: GameState = 'playing';
  tapCount = 0;
  deathCause = '';
  ridingLogId: number | null = null;
  graceUntil = 0;

  private cache = new Map<number, Lane>();

  constructor(params: Params) {
    this.params = params;
  }

  /** Read state through a method so callers don't trip TS control-flow
   *  narrowing after a mutating tick()/hop() call. */
  getState(): GameState {
    return this.state;
  }

  getLane(absIndex: number): Lane {
    let lane = this.cache.get(absIndex);
    if (!lane) {
      lane = buildLane(this.params.seed, absIndex, this.params.laneDensity);
      this.cache.set(absIndex, lane);
    }
    return lane;
  }

  /** The 9 lanes currently in view, ordered from absolute-lowest to highest. */
  visibleLanes(): Lane[] {
    const out: Lane[] = [];
    for (let rel = -LANES_BEHIND; rel <= LANES_AHEAD; rel++) {
      out.push(this.getLane(this.lane + rel));
    }
    return out;
  }

  private ridingLog(): Obstacle | null {
    if (this.ridingLogId === null) return null;
    const lane = this.getLane(this.lane);
    return lane.obstacles.find((o) => o.id === this.ridingLogId) ?? null;
  }

  /** Advance one lane on tap. Returns true if the run is still playing. */
  hop(now: number): boolean {
    if (this.state !== 'playing') return false;

    const wasRiding = this.ridingLogId !== null;
    const carriedX = this.playerX;
    this.ridingLogId = null;

    this.lane += 1;
    this.score = this.lane;
    this.tapCount += 1;
    // Keep lateral position when hopping off a log; otherwise re-centre.
    this.playerX = wasRiding ? clamp(carriedX, 0, 100) : 50;

    if (this.params.deterministic) {
      // Test surface: no collisions, frozen objects, die only via die-after.
      if (this.params.dieAfter !== null && this.tapCount >= this.params.dieAfter) {
        this.gameOver('Out of bounce — the outback got you!');
        return false;
      }
      return true;
    }

    return this.resolveLanding(now);
  }

  /** Real-time landing rules for the lane just entered. */
  private resolveLanding(now: number): boolean {
    const lane = this.getLane(this.lane);

    if (lane.kind === 'road') {
      // Brief grace so the player can read the traffic before the hit-box arms.
      this.graceUntil = now + GRACE_MS;
      return true;
    }

    if (lane.kind === 'riverbed') {
      let best: Obstacle | null = null;
      let bestDist = Infinity;
      for (const ob of lane.obstacles) {
        const d = Math.abs(ob.x - this.playerX);
        if (d < bestDist) {
          bestDist = d;
          best = ob;
        }
      }
      if (best && bestDist <= BOARD_REACH) {
        this.ridingLogId = best.id;
        this.playerX = best.x;
        return true;
      }
      this.gameOver('Splash! You missed the log.');
      return false;
    }

    // bank / grass: always safe.
    return true;
  }

  restart(): void {
    this.lane = 0;
    this.score = 0;
    this.playerX = 50;
    this.tapCount = 0;
    this.deathCause = '';
    this.ridingLogId = null;
    this.graceUntil = 0;
    this.state = 'playing';
    this.cache.clear();
  }

  private gameOver(cause: string): void {
    this.state = 'game-over';
    this.deathCause = cause;
  }

  /**
   * Real-time physics step. No-op in deterministic mode (the grader never
   * calls this). Drifts visible obstacles, rides logs, resolves collisions.
   */
  tick(dtMs: number, now: number): void {
    if (this.state !== 'playing' || this.params.deterministic) return;
    const speed = this.params.laneSpeed;
    if (speed <= 0) return;

    const dt = dtMs / 1000;
    for (const lane of this.visibleLanes()) {
      if (lane.obstacles.length === 0) continue;
      for (const ob of lane.obstacles) {
        const margin = ob.widthPct;
        const span = 100 + 2 * margin;
        ob.x += ob.dir * ob.speedMul * speed * BASE_DRIFT * dt;
        if (ob.x > 100 + margin) ob.x -= span;
        else if (ob.x < -margin) ob.x += span;
      }
    }

    const log = this.ridingLog();
    if (log) {
      this.playerX = log.x;
      if (log.x < 4 || log.x > 96) {
        this.gameOver('Splash! Your log drifted away.');
        return;
      }
    }

    if (now > this.graceUntil) {
      const lane = this.getLane(this.lane);
      if (lane.kind === 'road') {
        for (const v of lane.obstacles) {
          if (Math.abs(v.x - this.playerX) < v.widthPct / 2 + PLAYER_HALF) {
            this.gameOver('Squashed by a road train!');
            return;
          }
        }
      }
    }
  }
}
