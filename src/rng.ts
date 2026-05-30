// Tiny deterministic RNG utilities. Everything seed-driven so that lane
// layout / obstacle placement is a pure function of (seed, lane index) and is
// therefore identical across renders and across a hop (load-bearing for the
// move-consistency invariant).

/** xmur3 string hash → 32-bit seed generator. */
export function xmur3(str: string): () => number {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return h >>> 0;
  };
}

/** mulberry32 PRNG → deterministic float in [0, 1). */
export function mulberry32(a: number): () => number {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A fresh PRNG keyed by (seed, laneIndex). Two calls with the same arguments
 * always produce the same sequence, so a lane's obstacles never change between
 * renders — only the deterministic animation clock moves them.
 */
export function laneRng(seed: string, laneIndex: number): () => number {
  const seedNum = xmur3(`${seed}::lane::${laneIndex}`)();
  return mulberry32(seedNum);
}
