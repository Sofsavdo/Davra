/** `1000000,3000000` -> [1000000, 3000000]; junk, duplicates and non-positive values are dropped. */
export function parseThresholds(value: string): number[] {
  const seen = new Set<number>();
  for (const part of value.split(',')) {
    const n = Number(part.trim());
    if (Number.isInteger(n) && n > 0 && n <= 2_000_000_000) seen.add(n);
  }
  return [...seen].sort((a, b) => a - b);
}
