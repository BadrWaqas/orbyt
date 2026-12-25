import type { Finding } from "./types";

// The numbers behind the small diagrams of the method drawer. Nothing in them is made up for the
// picture: each comes from the facility's own published files.

/** `count` items spread evenly over a list, first one included. */
export function spread<T>(items: readonly T[], count: number): T[] {
  const n = Math.min(count, items.length);
  return Array.from({ length: n }, (_, i) => items[Math.floor((i * items.length) / n)]);
}

export interface Range {
  lo: number;
  hi: number;
}

/**
 * The two intervals of an estimate in tonnes: sampling noise alone, and the wider one the verdict
 * rests on. The second is published as a ratio to the reported figure, so without a comparison
 * (a US test site) there is none.
 */
export function intervals({ observed, claimed, ratio }: Finding): { sampling: Range; full: Range | null } | null {
  if (!observed) return null;
  return {
    sampling: { lo: observed.lo, hi: observed.hi },
    full: claimed && ratio ? { lo: ratio.lo * claimed.value, hi: ratio.hi * claimed.value } : null,
  };
}
