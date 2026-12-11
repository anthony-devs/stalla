import type { Hold, HoldResult, Seat, SeatBackend, SeatChange, SeatState, Section, Tier, Venue } from "@stalla/core";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * fetch that waits out a sleeping database. The API answers 503 "waking_up" before it
 * has touched anything, so retrying is safe even for a hold request.
 */
async function fetchAwake(url: string, init: RequestInit, onWaiting?: () => void): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, init);
    if (res.status !== 503 || attempt >= 30) return res;
    const body = await res.clone().json().catch(() => ({}));
    if (body?.error?.code !== "waking_up") return res;
    onWaiting?.();
    await sleep(3000);
  }
}

export interface RemoteOptions {
  /** API base URL, e.g. https://stalla.askpinda.com/api */
  api: string;
  /** Public key (pk_…). Safe to ship in the browser. */
  key: string;
  eventId: string;
  /** Called each time the API says its database is still waking up. */
  onWaiting?: () => void;
  /**
   * "demo": the widget confirms holds itself via the demo endpoint.
   * "external" (default for real events): it fires `checkout:ready` and the
   * business confirms from its own server after taking payment.
   */
  checkout?: "demo" | "external";
}

interface Bundle {
  event: { id: string; name: string; startsAt: string; holdSeconds: number; maxSeats: number };
  venue: {
    id: string;
    name: string;
    court: Venue["court"];
    bounds: Venue["bounds"];
    sections: (Omit<Section, "seats"> & { seats: [string, number, number, number, number, number][] })[];
  };
}

type Wire = { seatId: string; status: "open" | "held" | "sold"; holdId?: string };

class HttpError extends Error {
  constructor(
    public status: number,
    public body: { error?: { code?: string; details?: { seatIds?: string[] } } },
  ) {
    super(`HTTP ${status}`);
  }
}

/**
 * Seat source backed by the Stalla API: holds go through HTTP, and every
 * browser watching the event gets seat changes live over Server-Sent Events.
 */
export class RemoteHoldService implements SeatBackend {
  readonly maxSeats: number;
  readonly holdMs: number;
  private states = new Map<string, { status: "sold" } | { status: "held"; holdId: string }>();
  private listeners = new Set<(c: SeatChange[]) => void>();
  private mine: Hold | undefined;
  private pending: { sessionId: string; seatIds: Set<string> } | undefined;
  private es: EventSource | undefined;

  private constructor(
    private opts: RemoteOptions,
    bundle: Bundle,
  ) {
    this.maxSeats = bundle.event.maxSeats;
    this.holdMs = bundle.event.holdSeconds * 1000;
  }

  static async load(opts: RemoteOptions) {
    const api = opts.api.replace(/\/$/, "");
    const res = await fetchAwake(`${api}/v1/events/${opts.eventId}`, { headers: { authorization: `Bearer ${opts.key}` } }, opts.onWaiting);
    if (!res.ok) throw new Error(`Couldn't load the event (HTTP ${res.status})`);
    const bundle = (await res.json()) as Bundle;
    const service = new RemoteHoldService({ ...opts, api }, bundle);
    service.connect();
    return { venue: toVenue(bundle), service, event: bundle.event };
  }

  // ---- reads

  state(seatId: string): SeatState {
    const s = this.states.get(seatId);
    if (!s) return { kind: "open" };
    if (s.status === "sold") return { kind: "sold" };
    // While our own hold request is in flight, the live stream can report our seats
    // as held before the HTTP response tells us the hold id. Count those as ours.
    const ours = this.mine?.id === s.holdId || (!this.mine && this.pending?.seatIds.has(seatId));
    return {
      kind: "held",
      holdId: s.holdId,
      sessionId: ours ? (this.mine?.sessionId ?? this.pending!.sessionId) : "other",
      expiresAt: ours && this.mine ? this.mine.expiresAt : 0,
    };
  }

  isAvailableTo(seatId: string, sessionId: string) {
    const s = this.state(seatId);
    return s.kind === "open" || (s.kind === "held" && s.sessionId === sessionId);
  }

  activeHold(sessionId: string) {
    return this.mine && this.mine.sessionId === sessionId && this.mine.expiresAt > Date.now() ? this.mine : undefined;
  }

  subscribe(fn: (c: SeatChange[]) => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  // ---- writes

  async hold(sessionId: string, seatIds: string[]): Promise<HoldResult> {
    this.pending = { sessionId, seatIds: new Set(seatIds) };
    try {
      const h = await this.call<{ id: string; seatIds: string[]; expiresAt: string }>("POST", "/v1/holds", {
        eventId: this.opts.eventId,
        sessionId,
        seatIds,
      });
      this.mine = { id: h.id, sessionId, seatIds: h.seatIds, expiresAt: Date.parse(h.expiresAt) };
      this.apply(h.seatIds.map((seatId) => ({ seatId, status: "held", holdId: h.id })));
      return { ok: true, hold: this.mine };
    } catch (e) {
      if (e instanceof HttpError) {
        const code = e.body.error?.code;
        if (code === "seats_unavailable") return { ok: false, reason: "unavailable", seatIds: e.body.error?.details?.seatIds ?? [] };
        if (code === "too_many_seats") return { ok: false, reason: "too_many", seatIds };
      }
      throw e;
    } finally {
      this.pending = undefined;
    }
  }

  async release(holdId: string) {
    const h = this.mine?.id === holdId ? this.mine : undefined;
    this.mine = undefined;
    if (h) this.apply(h.seatIds.map((seatId) => ({ seatId, status: "open" })));
    await this.call("DELETE", `/v1/holds/${holdId}?sessionId=${encodeURIComponent(h?.sessionId ?? "")}`).catch(() => {});
  }

  async confirm(holdId: string) {
    if (this.opts.checkout !== "demo") return false;
    try {
      await this.call("POST", `/v1/demo/holds/${holdId}/confirm`, { sessionId: this.mine?.sessionId });
      if (this.mine?.id === holdId) {
        this.apply(this.mine.seatIds.map((seatId) => ({ seatId, status: "sold" })));
        this.mine = undefined;
      }
      return true;
    } catch {
      return false;
    }
  }

  sweep() {
    // The server owns expiry; locally we just forget our own hold when its time is up.
    if (this.mine && this.mine.expiresAt <= Date.now()) this.mine = undefined;
  }

  close() {
    this.es?.close();
  }

  // ---- internals

  private connect() {
    const url = `${this.opts.api}/v1/events/${this.opts.eventId}/stream?key=${encodeURIComponent(this.opts.key)}`;
    const es = new EventSource(url);
    es.addEventListener("snapshot", (e) => {
      const snap = JSON.parse((e as MessageEvent).data) as { sold: string[]; held: [string, string][] };
      const next = new Map<string, { status: "sold" } | { status: "held"; holdId: string }>();
      snap.sold.forEach((id) => next.set(id, { status: "sold" }));
      snap.held.forEach(([id, holdId]) => next.set(id, { status: "held", holdId }));
      // On reconnect, tell the widget about anything that changed while we were away.
      const changed = new Set([...this.states.keys(), ...next.keys()]);
      this.states = next;
      this.emit([...changed].map((seatId) => ({ seatId, state: this.state(seatId) })));
    });
    es.addEventListener("changes", (e) => this.apply(JSON.parse((e as MessageEvent).data) as Wire[]));
    this.es = es;
  }

  private apply(changes: Wire[]) {
    for (const c of changes) {
      if (c.status === "open") this.states.delete(c.seatId);
      else if (c.status === "sold") this.states.set(c.seatId, { status: "sold" });
      else this.states.set(c.seatId, { status: "held", holdId: c.holdId ?? "" });
    }
    this.emit(changes.map((c) => ({ seatId: c.seatId, state: this.state(c.seatId) })));
  }

  private emit(changes: SeatChange[]) {
    if (changes.length) for (const fn of this.listeners) fn(changes);
  }

  private async call<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetchAwake(`${this.opts.api}${path}`, {
      method,
      headers: { authorization: `Bearer ${this.opts.key}`, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new HttpError(res.status, json);
    return json as T;
  }
}

function toVenue(b: Bundle): Venue {
  return {
    id: b.venue.id,
    name: b.venue.name,
    court: b.venue.court,
    bounds: b.venue.bounds,
    sections: b.venue.sections.map((s) => ({
      ...s,
      tier: s.tier as Tier,
      seats: s.seats.map(
        ([row, number, x, y, angle, depth]): Seat => ({ id: `${s.id}-${row}-${number}`, sectionId: s.id, row, number, x, y, angle, depth }),
      ),
    })),
  };
}

/** "Sat 14 Feb · 7:30 PM" in the visitor's own time zone. */
export function formatEventDate(iso: string) {
  const d = new Date(iso);
  const day = d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }).replace(",", "");
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return `${day} · ${time}`;
}
