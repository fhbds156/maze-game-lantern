// Deterministic seeded randomness: the same seed always builds the same
// maze, so a run can be replayed, screenshotted and compared fairly.

/** Hash a string or number seed into a 32-bit integer. */
export function hashSeed(seed) {
  const text = String(seed);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** A mulberry32 generator: fast, small, and good enough for maze carving. */
export function makeRng(seed) {
  let state = hashSeed(seed) || 0x9e3779b9;
  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  return {
    next,
    /** Uniform float in [lo, hi). */
    range(lo, hi) { return lo + next() * (hi - lo); },
    /** Uniform integer in [lo, hi] inclusive. */
    int(lo, hi) { return lo + Math.floor(next() * (hi - lo + 1)); },
    /** True with probability p. */
    chance(p) { return next() < p; },
    /** A random element of a non-empty array. */
    pick(list) { return list[Math.floor(next() * list.length)]; },
    /** In-place Fisher-Yates shuffle, returned for chaining. */
    shuffle(list) {
      for (let i = list.length - 1; i > 0; i -= 1) {
        const j = Math.floor(next() * (i + 1));
        const tmp = list[i]; list[i] = list[j]; list[j] = tmp;
      }
      return list;
    },
  };
}

/** A stable per-cell hash in [0, 1), for speckles and moss that never move. */
export function cellHash(x, y, salt = 0) {
  let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(salt + 1, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
