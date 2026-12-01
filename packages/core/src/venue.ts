import { mulberry32 } from "./random";
import type { Floor, Point, Seat, Section, Tier, Venue } from "./types";

/**
 * Procedurally builds a basketball arena: a rounded bowl (superellipse) with a
 * courtside ring, a lower bowl and an upper bowl. Everything is in world units
 * centred on the court, so the same data drives the SVG map, the Canvas seats
 * and the view-from-seat renderer.
 */

const A = 190; // bowl half-width at r = 1
const B = 118; // bowl half-height at r = 1
const N = 3.2; // superellipse exponent: 2 = ellipse, higher = squarer

const ROW_STEP = 0.042; // radial distance between rows (in r units)
const SEAT_SPACING = 7.5; // world units between seat centres
const END_PAD = 4;
const SECTION_GAP = 0.014; // radians trimmed from each side of a section

const spow = (v: number, p: number) => Math.sign(v) * Math.pow(Math.abs(v), p);

export function bowlPoint(t: number, r: number): Point {
  return { x: A * r * spow(Math.cos(t), 2 / N), y: B * r * spow(Math.sin(t), 2 / N) };
}

/** Inverse of bowlPoint: which ring radius a world point sits on. */
export function bowlRadius(x: number, y: number): number {
  return Math.pow(Math.pow(Math.abs(x) / A, N) + Math.pow(Math.abs(y) / B, N), 1 / N);
}

/** Height of a seat above the court, so the bowl rises toward the back. */
export function seatElevation(x: number, y: number): number {
  const r = bowlRadius(x, y);
  if (r < 1) return 2.5;
  if (r < 1.55) return 5 + (r - 1.04) * 62;
  return 44 + (r - 1.62) * 84;
}

function arc(t0: number, t1: number, r: number, steps: number): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i <= steps; i++) pts.push(bowlPoint(t0 + ((t1 - t0) * i) / steps, r));
  return pts;
}

interface RingSpec {
  tier: Tier;
  rIn: number;
  rOut: number;
  /** [start, end] angle ranges, one per section. */
  spans: [number, number][];
  ids: string[];
  price: (sideline: number) => number;
}

const deg = (d: number) => (d * Math.PI) / 180;

function evenSpans(count: number, offset: number): [number, number][] {
  const w = (Math.PI * 2) / count;
  return Array.from({ length: count }, (_, i) => [offset + i * w, offset + (i + 1) * w]);
}

const round5 = (v: number) => Math.round(v / 5) * 5;

export interface TierOptions {
  /** How many sections the ring is cut into. */
  sections: number;
  /** Rows deep. More rows pushes the ring's outer edge back. */
  rows: number;
  minPrice: number;
  maxPrice: number;
}

/** A venue built from the arena template. Leave a tier out (or null) to drop it. */
export interface ArenaOptions {
  /** What is in the middle: basketball court (default), concert stage, football pitch or an open floor. */
  floor?: Floor;
  courtside?: { price: number } | null;
  lower?: TierOptions | null;
  upper?: TierOptions | null;
}

export const ARENA_LIMITS = {
  lower: { sections: [8, 32], rows: [3, 12] },
  upper: { sections: [8, 40], rows: [3, 14] },
} as const;

const clampInt = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, Math.round(v)));
// Row depth plus a hair, so floor((rOut - rIn) / ROW_STEP) never loses a row to float error.
const outerFor = (rIn: number, rows: number) => rIn + (rows + 0.01) * ROW_STEP;

function ringsFor(o: ArenaOptions | undefined): RingSpec[] {
  const rings: RingSpec[] = [];
  const courtside = o ? o.courtside : { price: 1400 };
  if (courtside) {
    rings.push({
      tier: "courtside",
      rIn: 0.84,
      rOut: 0.97,
      spans: [
        [deg(242), deg(270)],
        [deg(270), deg(298)],
        [deg(62), deg(90)],
        [deg(90), deg(118)],
      ],
      ids: ["CS1", "CS2", "CS3", "CS4"],
      price: () => courtside.price,
    });
  }
  const lower = o ? o.lower : ({ sections: 20, rows: 0, minPrice: 185, maxPrice: 420 } as TierOptions);
  if (lower) {
    const n = clampInt(lower.sections, ARENA_LIMITS.lower.sections);
    rings.push({
      tier: "lower",
      rIn: 1.04,
      rOut: o ? outerFor(1.04, clampInt(lower.rows, ARENA_LIMITS.lower.rows)) : 1.5,
      spans: evenSpans(n, deg(-90) - Math.PI / n),
      ids: Array.from({ length: n }, (_, i) => String(101 + i)),
      price: (s) => round5(lower.minPrice + (lower.maxPrice - lower.minPrice) * s),
    });
  }
  const upper = o ? o.upper : ({ sections: 28, rows: 0, minPrice: 55, maxPrice: 150 } as TierOptions);
  if (upper) {
    const n = clampInt(upper.sections, ARENA_LIMITS.upper.sections);
    rings.push({
      tier: "upper",
      rIn: 1.62,
      rOut: o ? outerFor(1.62, clampInt(upper.rows, ARENA_LIMITS.upper.rows)) : 2.16,
      spans: evenSpans(n, deg(-90) - Math.PI / n),
      ids: Array.from({ length: n }, (_, i) => String(201 + i)),
      price: (s) => round5(upper.minPrice + (upper.maxPrice - upper.minPrice) * s),
    });
  }
  return rings;
}

const ROW_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";

function buildSeats(id: string, t0: number, t1: number, rIn: number, rOut: number) {
  const rowCount = Math.max(1, Math.floor((rOut - rIn) / ROW_STEP));
  const rows: string[] = [];
  const seats: Seat[] = [];
  for (let ri = 0; ri < rowCount; ri++) {
    const r = rIn + ROW_STEP * (ri + 0.5);
    const row = ROW_LETTERS[ri] ?? `R${ri + 1}`;
    rows.push(row);
    // Sample the arc to place seats at equal distances along it.
    const samples = arc(t0, t1, r, 64);
    const cum = [0];
    for (let i = 1; i < samples.length; i++) {
      const a = samples[i - 1]!;
      const b = samples[i]!;
      cum.push(cum[i - 1]! + Math.hypot(b.x - a.x, b.y - a.y));
    }
    const total = cum[cum.length - 1]!;
    const count = Math.floor((total - END_PAD * 2) / SEAT_SPACING) + 1;
    if (count < 1) continue;
    const used = (count - 1) * SEAT_SPACING;
    const start = (total - used) / 2;
    let k = 1;
    for (let si = 0; si < count; si++) {
      const s = start + si * SEAT_SPACING;
      while (k < cum.length - 1 && cum[k]! < s) k++;
      const f = (s - cum[k - 1]!) / (cum[k]! - cum[k - 1]! || 1);
      const t = t0 + ((t1 - t0) * (k - 1 + f)) / 64;
      const p = bowlPoint(t, r);
      seats.push({
        id: `${id}-${row}-${si + 1}`,
        sectionId: id,
        row,
        number: si + 1,
        x: p.x,
        y: p.y,
        angle: ((t % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2),
        depth: rowCount === 1 ? 0 : ri / (rowCount - 1),
      });
    }
  }
  return { rows, seats };
}

const TIER_LABEL: Record<Tier, string> = {
  courtside: "Courtside",
  lower: "Lower Bowl",
  upper: "Upper Level",
};

/** The front ring is "Courtside" for sports, "Front floor" at a concert, "Pitchside" at football. */
export const frontLabel = (floor: Floor = "court") => (floor === "stage" ? "Front Floor" : floor === "pitch" ? "Pitchside" : floor === "open" ? "Front Rows" : "Courtside");

export function generateArena(name = "Kestrel Arena", options?: ArenaOptions): Venue {
  const sections: Section[] = [];
  if (options && !options.courtside && !options.lower && !options.upper) throw new Error("A venue needs at least one tier");
  for (const ring of ringsFor(options)) {
    ring.spans.forEach(([s0, s1], i) => {
      const t0 = s0 + SECTION_GAP;
      const t1 = s1 - SECTION_GAP;
      const id = ring.ids[i]!;
      const outline = [...arc(t0, t1, ring.rOut, 12), ...arc(t1, t0, ring.rIn, 12)];
      const mid = (t0 + t1) / 2;
      const sideline = 1 - Math.abs(Math.cos(mid)); // 1 = centre court, 0 = behind the basket
      const xs = outline.map((p) => p.x);
      const ys = outline.map((p) => p.y);
      const { rows, seats } = buildSeats(id, t0, t1, ring.rIn, ring.rOut);
      sections.push({
        id,
        label: `${ring.tier === "courtside" ? frontLabel(options?.floor) : TIER_LABEL[ring.tier]} ${id}`,
        tier: ring.tier,
        outline,
        center: bowlPoint(mid, (ring.rIn + ring.rOut) / 2),
        bounds: { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) },
        price: ring.price(sideline),
        rows,
        seats,
      });
    });
  }
  const all = sections.map((s) => s.bounds);
  return {
    id: "kestrel-arena",
    name,
    floor: options?.floor ?? "court",
    court: { width: 280, height: 150 },
    sections,
    bounds: {
      minX: Math.min(...all.map((b) => b.minX)),
      minY: Math.min(...all.map((b) => b.minY)),
      maxX: Math.max(...all.map((b) => b.maxX)),
      maxY: Math.max(...all.map((b) => b.maxY)),
    },
  };
}

/** Seats already sold before the demo starts. Better sections sell faster. */
export function initialSoldSeats(venue: Venue, seed = 7): Set<string> {
  const rng = mulberry32(seed);
  const sold = new Set<string>();
  for (const sec of venue.sections) {
    const mid = Math.atan2(sec.center.y / B, sec.center.x / A);
    const sideline = 1 - Math.abs(Math.cos(mid));
    const rate = sec.tier === "courtside" ? 0.55 : sec.tier === "lower" ? 0.2 + 0.4 * sideline : 0.12 + 0.3 * sideline;
    // Sell in small runs so the map looks like real buying, not noise.
    let run = 0;
    for (const seat of sec.seats) {
      if (run > 0) {
        sold.add(seat.id);
        run--;
      } else if (rng() < rate / 2.5) {
        sold.add(seat.id);
        run = Math.floor(rng() * 4);
      }
    }
  }
  return sold;
}
