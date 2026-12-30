/**
 * Deterministic 32-bit Mulberry32 PRNG for reproducible shuffles and tests.
 */
export function createCryptoSeed(): number {
  const buf = new Uint32Array(1);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(buf);
    return buf[0]! >>> 0;
  }
  return (Date.now() ^ 0x9e3779b9) >>> 0;
}

export function nextRandom(state: number): { value: number; nextState: number } {
  const t0 = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(t0 ^ (t0 >>> 15), 1 | t0);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const value = ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
  return { value, nextState: t0 >>> 0 };
}

export function shuffleWithRng<T>(
  items: readonly T[],
  rngState: number
): { result: T[]; nextState: number } {
  const out = [...items];
  let s = rngState;
  for (let i = out.length - 1; i > 0; i--) {
    const step = nextRandom(s);
    s = step.nextState;
    const j = Math.floor(step.value * (i + 1));
    const tmp = out[i]!;
    out[i] = out[j]!;
    out[j] = tmp;
  }
  return { result: out, nextState: s };
}
