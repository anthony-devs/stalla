import { ARENA_LIMITS, generateArena, type ArenaOptions } from "./venue";

/** Seats per row for each tier on this template, measured once from the default arena. */
let perRow: { lower: number; upper: number } | undefined;
function rowCapacity() {
  if (!perRow) {
    const v = generateArena("probe");
    const count = (tier: string) => v.sections.filter((s) => s.tier === tier).reduce((n, s) => n + s.seats.length, 0);
    perRow = { lower: count("lower") / 10, upper: count("upper") / 12 };
  }
  return perRow;
}

export const clampTo = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, Math.round(v)));

/** Largest capacity the arena template can reach, roughly. */
export function maxCapacity() {
  const p = rowCapacity();
  return Math.round(p.lower * ARENA_LIMITS.lower.rows[1] + p.upper * ARENA_LIMITS.upper.rows[1] + 200);
}

/**
 * Picks sections and rows so the arena lands near a target capacity.
 * This fits the built-in arena template; it does not trace custom shapes.
 */
export function fitArena(target: number, opts: { courtside?: boolean; maxPrice?: number } = {}): ArenaOptions {
  const p = rowCapacity();
  const t = Math.max(600, Math.min(target, maxCapacity()));
  const lowerShare = 0.4;
  const top = opts.maxPrice ?? 420;
  return {
    courtside: opts.courtside === false ? null : { price: Math.round((top * 3.3) / 50) * 50 },
    lower: {
      sections: clampTo(t / 210, ARENA_LIMITS.lower.sections),
      rows: clampTo((t * lowerShare) / p.lower, ARENA_LIMITS.lower.rows),
      minPrice: Math.round((top * 0.44) / 5) * 5,
      maxPrice: top,
    },
    upper: {
      sections: clampTo(t / 150, ARENA_LIMITS.upper.sections),
      rows: clampTo((t * (1 - lowerShare)) / p.upper, ARENA_LIMITS.upper.rows),
      minPrice: Math.round((top * 0.13) / 5) * 5,
      maxPrice: Math.round((top * 0.36) / 5) * 5,
    },
  };
}
