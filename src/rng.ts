// Tiny deterministic RNG so a given seed renders the same world every time.
// Layout depends only on (seed, absolute-lane-index), never on viewport scroll,
// so any lane always looks identical regardless of where the player is.

/** FNV-1a string hash → unsigned 32-bit int. */
export function hashSeed(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32 PRNG: deterministic float generator in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function next(): number {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A PRNG keyed to one absolute lane, stable across scrolling. */
export function laneRng(seed: string, absLane: number): () => number {
  return mulberry32(hashSeed(`${seed}::lane::${absLane}`));
}
