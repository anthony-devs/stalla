import type { Hold, HoldResult, SeatBackend, SeatChange, SeatState, Venue } from "./types";

export interface HoldServiceOptions {
  holdMs?: number;
  maxSeats?: number;
  now?: () => number;
  sold?: Iterable<string>;
}

type Listener = (changes: SeatChange[]) => void;

/**
 * In-memory seat holds with the same rules the Postgres version will enforce:
 * a hold succeeds only if every seat is open (or already held by the same
 * session), all-or-nothing, so two buyers can never hold the same seat.
 */
export class LocalHoldService implements SeatBackend {
  readonly holdMs: number;
  readonly maxSeats: number;
  private now: () => number;
  private states = new Map<string, SeatState>();
  private holds = new Map<string, Hold>();
  private bySession = new Map<string, string>();
  private listeners = new Set<Listener>();
  private seq = 0;

  constructor(venue: Venue, opts: HoldServiceOptions = {}) {
    this.holdMs = opts.holdMs ?? 10 * 60 * 1000;
    this.maxSeats = opts.maxSeats ?? 8;
    this.now = opts.now ?? Date.now;
    for (const sec of venue.sections) for (const s of sec.seats) this.states.set(s.id, { kind: "open" });
    for (const id of opts.sold ?? []) if (this.states.has(id)) this.states.set(id, { kind: "sold" });
  }

  state(seatId: string): SeatState {
    return this.states.get(seatId) ?? { kind: "sold" };
  }

  isAvailableTo(seatId: string, sessionId: string): boolean {
    const s = this.state(seatId);
    return s.kind === "open" || (s.kind === "held" && s.sessionId === sessionId);
  }

  activeHold(sessionId: string): Hold | undefined {
    const id = this.bySession.get(sessionId);
    return id ? this.holds.get(id) : undefined;
  }

  hold(sessionId: string, seatIds: string[]): HoldResult {
    this.sweep();
    const ids = [...new Set(seatIds)];
    if (ids.length === 0) return { ok: false, reason: "empty", seatIds: [] };
    if (ids.length > this.maxSeats) return { ok: false, reason: "too_many", seatIds: ids };
    const blocked = ids.filter((id) => !this.isAvailableTo(id, sessionId));
    if (blocked.length) return { ok: false, reason: "unavailable", seatIds: blocked };

    const changes: SeatChange[] = [];
    const prev = this.activeHold(sessionId);
    if (prev) {
      for (const id of prev.seatIds) {
        if (!ids.includes(id)) {
          this.states.set(id, { kind: "open" });
          changes.push({ seatId: id, state: { kind: "open" } });
        }
      }
      this.holds.delete(prev.id);
    }
    const hold: Hold = {
      id: `hold_${++this.seq}`,
      sessionId,
      seatIds: ids,
      expiresAt: this.now() + this.holdMs,
    };
    this.holds.set(hold.id, hold);
    this.bySession.set(sessionId, hold.id);
    for (const id of ids) {
      const state: SeatState = { kind: "held", holdId: hold.id, sessionId, expiresAt: hold.expiresAt };
      this.states.set(id, state);
      changes.push({ seatId: id, state });
    }
    this.emit(changes);
    return { ok: true, hold };
  }

  release(holdId: string): void {
    const hold = this.holds.get(holdId);
    if (!hold) return;
    this.drop(hold, { kind: "open" });
  }

  /** Called after the business takes payment. Fails if the hold has expired. */
  confirm(holdId: string): boolean {
    this.sweep();
    const hold = this.holds.get(holdId);
    if (!hold) return false;
    this.drop(hold, { kind: "sold" });
    return true;
  }

  /** Releases every hold whose timer has run out. */
  sweep(): void {
    const t = this.now();
    for (const hold of [...this.holds.values()]) if (hold.expiresAt <= t) this.drop(hold, { kind: "open" });
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private drop(hold: Hold, next: SeatState) {
    this.holds.delete(hold.id);
    if (this.bySession.get(hold.sessionId) === hold.id) this.bySession.delete(hold.sessionId);
    const changes = hold.seatIds.map((seatId) => {
      this.states.set(seatId, next);
      return { seatId, state: next };
    });
    this.emit(changes);
  }

  private emit(changes: SeatChange[]) {
    if (changes.length) for (const fn of this.listeners) fn(changes);
  }
}

/**
 * Fakes other fans buying at the same time so the demo map feels live:
 * random small groups hold seats, then most of them buy and some walk away.
 */
export function simulateCrowd(
  service: LocalHoldService,
  venue: Venue,
  opts: { intervalMs?: number; rng?: () => number } = {},
): () => void {
  const rng = opts.rng ?? Math.random;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let n = 0;
  const tick = () => {
    const sec = venue.sections[Math.floor(rng() * venue.sections.length)]!;
    const start = Math.floor(rng() * sec.seats.length);
    const size = 1 + Math.floor(rng() * 4);
    const ids: string[] = [];
    for (let i = start; i < sec.seats.length && ids.length < size; i++) {
      const seat = sec.seats[i]!;
      if (ids.length && seat.row !== sec.seats[start]!.row) break;
      if (service.state(seat.id).kind === "open") ids.push(seat.id);
      else break;
    }
    if (ids.length) {
      const res = service.hold(`crowd_${++n}`, ids);
      if (res.ok) {
        const t = setTimeout(() => {
          timers.delete(t);
          if (rng() < 0.7) service.confirm(res.hold.id);
          else service.release(res.hold.id);
        }, 4000 + rng() * 9000);
        timers.add(t);
      }
    }
  };
  const iv = setInterval(tick, opts.intervalMs ?? 1400);
  return () => {
    clearInterval(iv);
    for (const t of timers) clearTimeout(t);
  };
}
