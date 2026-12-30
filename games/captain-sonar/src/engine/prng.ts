/**
 * Deterministic Mulberry32 32-bit PRNG for reproducible matches, demos, and tests.
 */
export function nextRngState(state: number): { value: number; state: number } {
  const s = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const value = ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
  return { value, state: s };
}

export function nextInt(state: number, maxExclusive: number): { value: number; state: number } {
  const r = nextRngState(state);
  return { value: Math.floor(r.value * maxExclusive), state: r.state };
}

export function shuffleWithRng<T>(items: readonly T[], state: number): { items: T[]; state: number } {
  const copy = [...items];
  let s = state;
  for (let i = copy.length - 1; i > 0; i--) {
    const r = nextInt(s, i + 1);
    s = r.state;
    const j = r.value;
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return { items: copy, state: s };
}
