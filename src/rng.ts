// Deterministic seeded RNG. Lane layout / obstacle placement is a pure function
// of (seed, absolute lane index) so a given seed renders identically every time.

export function hashStr(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** mulberry32 PRNG: returns a function yielding floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stable per-lane RNG derived from the seed and the absolute lane index. */
export function laneRng(seed: string, absIndex: number): () => number {
  const mixed = (hashStr(seed) ^ Math.imul(absIndex | 0, 374761393)) >>> 0;
  return mulberry32(mixed);
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
