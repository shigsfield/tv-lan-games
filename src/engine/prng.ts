/**
 * Deterministic 32-bit Mulberry32 PRNG.
 * All calls return the updated rngState so reducers stay 100% pure.
 */

export function nextUint32(state: number): { value: number; rngState: number } {
  let t = (state + 0x6d2b79f5) | 0;
  const nextState = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = (t ^ (t >>> 14)) >>> 0;
  return { value, rngState: nextState >>> 0 };
}

export function nextFloat(state: number): { value: number; rngState: number } {
  const { value, rngState } = nextUint32(state);
  return { value: value / 0x100000000, rngState };
}

export function nextInt(state: number, maxExclusive: number): { value: number; rngState: number } {
  if (maxExclusive <= 0) {
    return { value: 0, rngState: state >>> 0 };
  }
  const { value, rngState } = nextUint32(state);
  return { value: value % maxExclusive, rngState };
}

export function shuffle<T>(state: number, items: readonly T[]): { items: T[]; rngState: number } {
  const arr = [...items];
  let rngState = state >>> 0;
  for (let i = arr.length - 1; i > 0; i--) {
    const step = nextInt(rngState, i + 1);
    rngState = step.rngState;
    const j = step.value;
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return { items: arr, rngState };
}
