import { describe, expect, it } from "vitest";
import { LocalHoldService, bestTogether, findTogether, generateArena, initialSoldSeats } from "./index";

const venue = generateArena();
const seatIds = venue.sections[5]!.seats.slice(0, 4).map((s) => s.id);

function service(start = 0) {
  let t = start;
  const svc = new LocalHoldService(venue, { now: () => t, holdMs: 1000 });
  return { svc, advance: (ms: number) => (t += ms) };
}

describe("arena", () => {
  it("builds three tiers with thousands of unique seats", () => {
    const tiers = new Set(venue.sections.map((s) => s.tier));
    expect(tiers).toEqual(new Set(["courtside", "lower", "upper"]));
    const ids = venue.sections.flatMap((s) => s.seats.map((x) => x.id));
    expect(ids.length).toBeGreaterThan(3000);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("prices centre court above behind the basket", () => {
    const lower = venue.sections.filter((s) => s.tier === "lower").map((s) => s.price);
    expect(Math.max(...lower)).toBeGreaterThan(Math.min(...lower) + 100);
  });

  it("is deterministic", () => {
    expect([...initialSoldSeats(venue)].slice(0, 20)).toEqual([...initialSoldSeats(generateArena())].slice(0, 20));
  });
});

describe("holds", () => {
  it("never lets two sessions hold the same seat", () => {
    const { svc } = service();
    expect(svc.hold("alice", seatIds).ok).toBe(true);
    const bob = svc.hold("bob", [seatIds[2]!, "x"]);
    expect(bob.ok).toBe(false);
    if (!bob.ok) expect(bob.seatIds).toContain(seatIds[2]);
  });

  it("is all-or-nothing", () => {
    const { svc } = service();
    svc.hold("alice", [seatIds[0]!]);
    svc.hold("bob", seatIds);
    expect(svc.state(seatIds[1]!).kind).toBe("open");
  });

  it("releases seats when the timer runs out", () => {
    const { svc, advance } = service();
    svc.hold("alice", seatIds);
    advance(1001);
    svc.sweep();
    expect(svc.state(seatIds[0]!).kind).toBe("open");
    expect(svc.hold("bob", seatIds).ok).toBe(true);
  });

  it("refuses to confirm an expired hold", () => {
    const { svc, advance } = service();
    const res = svc.hold("alice", seatIds);
    advance(1001);
    expect(res.ok && svc.confirm(res.hold.id)).toBe(false);
  });

  it("replaces a session's previous hold", () => {
    const { svc } = service();
    svc.hold("alice", seatIds.slice(0, 2));
    svc.hold("alice", seatIds.slice(1, 3));
    expect(svc.state(seatIds[0]!).kind).toBe("open");
    expect(svc.state(seatIds[2]!).kind).toBe("held");
  });

  it("caps the number of seats per hold", () => {
    const { svc } = service();
    const many = venue.sections[5]!.seats.slice(0, 9).map((s) => s.id);
    const res = svc.hold("alice", many);
    expect(res.ok).toBe(false);
  });

  it("survives a rush of buyers on the same seats", () => {
    const { svc } = service();
    const pool = venue.sections[8]!.seats.slice(0, 50).map((s) => s.id);
    const owner = new Map<string, string>();
    for (let i = 0; i < 500; i++) {
      const start = (i * 7) % 48;
      const res = svc.hold(`buyer_${i}`, pool.slice(start, start + 2));
      if (res.ok) for (const id of res.hold.seatIds) {
        expect(owner.has(id)).toBe(false);
        owner.set(id, `buyer_${i}`);
      }
    }
  });
});

describe("seats together", () => {
  it("finds adjacent open seats in one row", () => {
    const sec = venue.sections[10]!;
    const runs = findTogether(sec, 3, () => true);
    for (const run of runs) {
      const seats = run.map((id) => sec.seats.find((s) => s.id === id)!);
      expect(new Set(seats.map((s) => s.row)).size).toBe(1);
      expect(seats[2]!.number - seats[0]!.number).toBe(2);
    }
    expect(bestTogether(sec, 3, () => true)?.[0]).toMatch(/-A-/);
  });
});

import { fitArena, maxCapacity } from "./fit";
import { generateArena as gen } from "./venue";

describe("custom arenas", () => {
  it("default options reproduce the built-in arena exactly", () => {
    const a = gen("x");
    const b = gen("x", { courtside: { price: 1400 }, lower: { sections: 20, rows: 10, minPrice: 185, maxPrice: 420 }, upper: { sections: 28, rows: 12, minPrice: 55, maxPrice: 150 } });
    expect(b.sections.length).toBe(a.sections.length);
    expect(b.sections.flatMap((s) => s.seats).length).toBe(a.sections.flatMap((s) => s.seats).length);
  });
  it("drops tiers and respects section and row counts", () => {
    const v = gen("small", { lower: { sections: 12, rows: 6, minPrice: 50, maxPrice: 120 } });
    expect(v.sections.every((s) => s.tier === "lower")).toBe(true);
    expect(v.sections).toHaveLength(12);
    expect(v.sections.every((s) => s.rows.length === 6)).toBe(true);
  });
  it("refuses an empty venue", () => {
    expect(() => gen("none", { courtside: null, lower: null, upper: null })).toThrow();
  });
  it("fits a target capacity within 30%", () => {
    for (const target of [1500, 3000, 4500]) {
      const v = gen("fit", fitArena(target));
      const n = v.sections.reduce((s, x) => s + x.seats.length, 0);
      expect(Math.abs(n - target) / target).toBeLessThan(0.3);
    }
    expect(maxCapacity()).toBeGreaterThan(4000);
  });
});
