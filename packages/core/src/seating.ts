import type { Section } from "./types";

/**
 * Every run of `size` open seats next to each other in the same row.
 * Seats are adjacent when their numbers are consecutive.
 */
export function findTogether(section: Section, size: number, isOpen: (seatId: string) => boolean): string[][] {
  const runs: string[][] = [];
  if (size < 1) return runs;
  let current: string[] = [];
  let lastRow = "";
  let lastNum = -1;
  for (const seat of section.seats) {
    const contiguous = seat.row === lastRow && seat.number === lastNum + 1;
    if (!contiguous) current = [];
    if (isOpen(seat.id)) {
      current.push(seat.id);
      if (current.length >= size) runs.push(current.slice(current.length - size));
    } else {
      current = [];
    }
    lastRow = seat.row;
    lastNum = seat.number;
  }
  return runs;
}

/** The run nearest the front row and the middle of the section. */
export function bestTogether(section: Section, size: number, isOpen: (seatId: string) => boolean): string[] | undefined {
  const runs = findTogether(section, size, isOpen);
  if (!runs.length) return undefined;
  const byId = new Map(section.seats.map((s) => [s.id, s]));
  const perRow = new Map<string, number>();
  for (const s of section.seats) perRow.set(s.row, Math.max(perRow.get(s.row) ?? 0, s.number));
  let best = runs[0]!;
  let bestScore = Infinity;
  for (const run of runs) {
    const first = byId.get(run[0]!)!;
    const width = perRow.get(first.row) ?? 1;
    const mid = first.number + (run.length - 1) / 2;
    const score = first.depth * 2 + Math.abs(mid / width - 0.5);
    if (score < bestScore) {
      bestScore = score;
      best = run;
    }
  }
  return best;
}

export function openCount(section: Section, isOpen: (seatId: string) => boolean): number {
  let n = 0;
  for (const s of section.seats) if (isOpen(s.id)) n++;
  return n;
}
