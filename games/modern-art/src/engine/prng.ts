/**
 * Deterministic 32-bit Mulberry32 PRNG stored directly inside AuthoritativeGameState.
 */
export function nextRandom(prngState: number): { value: number; nextState: number } {
  const nextState = (prngState + 0x6d2b79f5) | 0;
  let t = Math.imul(nextState ^ (nextState >>> 15), 1 | nextState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const value = ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
  return { value, nextState };
}

export function shuffleWithSeed<T>(items: readonly T[], prngState: number): { result: T[]; nextState: number } {
  const result = items.slice();
  let s = prngState;
  for (let i = result.length - 1; i > 0; i--) {
    const r = nextRandom(s);
    s = r.nextState;
    const j = Math.floor(r.value * (i + 1));
    const tmp = result[i]!;
    result[i] = result[j]!;
    result[j] = tmp;
  }
  return { result, nextState: s };
}

export function createProductionSeed(): number {
  const arr = new Uint32Array(1);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(arr);
    return (arr[0] ?? Date.now()) | 0;
  }
  return (Date.now() ^ 0x9e3779b9) | 0;
}
