/**
 * Deterministic 32-bit Mulberry32 PRNG stored inside GameState.rngState.
 */
export function nextRand(rngState: number): { value: number; nextState: number } {
  const s = (rngState + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextState: s >>> 0 };
}

export function randInt(rngState: number, maxExclusive: number): { value: number; nextState: number } {
  const r = nextRand(rngState);
  return { value: Math.floor(r.value * maxExclusive), nextState: r.nextState };
}

export function shuffleWithRng<T>(items: readonly T[], rngState: number): { items: T[]; nextState: number } {
  const out = [...items];
  let s = rngState >>> 0;
  for (let i = out.length - 1; i > 0; i--) {
    const r = randInt(s, i + 1);
    s = r.nextState;
    const j = r.value;
    const tmp = out[i]!;
    out[i] = out[j]!;
    out[j] = tmp;
  }
  return { items: out, nextState: s };
}
