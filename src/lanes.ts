export type LaneKind = 'bank' | 'grass' | 'road' | 'riverbed';

export interface Obstacle {
  id: string;
  kind: 'vehicle' | 'log';
  xBase: number;
  speedMul: number;
  widthPct: number;
}

export function laneKind(absoluteLaneIndex: number): LaneKind {
  if (absoluteLaneIndex <= 0) return 'bank';
  const m = ((absoluteLaneIndex % 3) + 3) % 3;
  if (m === 1) return 'grass';
  if (m === 2) return 'road';
  return 'riverbed';
}

// FNV-1a-ish hash → [0, 1)
export function rng(seed: string, ...parts: (string | number)[]): number {
  let s = seed;
  for (const p of parts) s += ':' + String(p);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // Final avalanche
  h ^= h >>> 16;
  h = Math.imul(h, 0x7fb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function obstaclesForLane(
  absLane: number,
  kind: LaneKind,
  seed: string,
  density: number,
): Obstacle[] {
  if (kind === 'riverbed') {
    // Exactly 3 logs, uniformly spaced at ~17%, 50%, 83% with small jitter.
    const out: Obstacle[] = [];
    const centers = [17, 50, 83];
    for (let i = 0; i < 3; i++) {
      const jitter = (rng(seed, absLane, i, 'logjit') - 0.5) * 6;
      out.push({
        id: `obs-${absLane}-${i}`,
        kind: 'log',
        xBase: centers[i] + jitter,
        speedMul: 0.5 + rng(seed, absLane, i, 'logspd') * 0.5,
        widthPct: 22,
      });
    }
    return out;
  }
  if (kind === 'road') {
    const slotCount = 5;
    const target = Math.max(0, Math.min(slotCount, Math.round(density * slotCount)));
    const out: Obstacle[] = [];
    for (let i = 0; i < target; i++) {
      const slotCenter = (i + 0.5) * (100 / slotCount);
      const jitter = (rng(seed, absLane, i, 'vehjit') - 0.5) * 8;
      out.push({
        id: `obs-${absLane}-${i}`,
        kind: 'vehicle',
        xBase: Math.max(2, Math.min(98, slotCenter + jitter)),
        speedMul: 0.55 + rng(seed, absLane, i, 'vehspd') * 0.5,
        widthPct: 14,
      });
    }
    return out;
  }
  return [];
}

export function vehicleFacing(absLane: number): 'left' | 'right' {
  return absLane % 2 === 0 ? 'right' : 'left';
}

export function obstaclePosition(
  absLane: number,
  obs: Obstacle,
  clockMs: number,
  laneSpeed: number,
): number {
  const dir = absLane % 2 === 0 ? 1 : -1;
  // Drift in percent-per-second; tuned so a 3000ms clock-pin produces a
  // visible (>1) drift at lane-speed=1.
  const drift = (clockMs / 1000) * laneSpeed * obs.speedMul * 18 * dir;
  let x = obs.xBase + drift;
  // Wrap to a wide range so re-renders are stable and identical inputs
  // always produce identical outputs (pure function).
  const range = 160;
  x = ((x + 30) % range + range) % range - 30;
  return x;
}

export function effectiveSpeed(laneSpeed: number, currentLane: number, startLane: number): number {
  // Ramps speed up with progress — every 10 lanes adds 5% on top of base.
  const reached = Math.max(currentLane, startLane);
  return laneSpeed * (1 + reached * 0.05);
}
