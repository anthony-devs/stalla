export type Point = { x: number; y: number };

export type Tier = "courtside" | "lower" | "upper";

export interface Seat {
  id: string;
  sectionId: string;
  row: string;
  number: number;
  x: number;
  y: number;
  /** Angle around the bowl in radians (0 = right end, PI/2 = bottom sideline). */
  angle: number;
  /** 0 = front row of the section, 1 = back row. */
  depth: number;
}

export interface Section {
  id: string;
  label: string;
  tier: Tier;
  /** Closed outline in world units. */
  outline: Point[];
  center: Point;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  price: number;
  rows: string[];
  seats: Seat[];
}

export type Floor = "court" | "stage" | "pitch" | "open";

export interface Venue {
  /** What the view from a seat looks down on. Default "court". */
  floor?: Floor;
  id: string;
  name: string;
  /** Playing surface rectangle in world units, centred on 0,0. */
  court: { width: number; height: number };
  sections: Section[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

export type SeatState =
  | { kind: "open" }
  | { kind: "sold" }
  | { kind: "held"; holdId: string; sessionId: string; expiresAt: number };

export interface Hold {
  id: string;
  sessionId: string;
  seatIds: string[];
  expiresAt: number;
}

export type HoldResult =
  | { ok: true; hold: Hold }
  | { ok: false; reason: "unavailable" | "too_many" | "empty"; seatIds: string[] };

export type SeatChange = { seatId: string; state: SeatState };

/**
 * What the widget needs from a seat source. LocalHoldService (offline demo) and
 * RemoteHoldService (Stalla API) both implement it; hold/release/confirm may be async.
 */
export interface SeatBackend {
  readonly maxSeats: number;
  readonly holdMs: number;
  state(seatId: string): SeatState;
  isAvailableTo(seatId: string, sessionId: string): boolean;
  activeHold(sessionId: string): Hold | undefined;
  hold(sessionId: string, seatIds: string[]): HoldResult | Promise<HoldResult>;
  release(holdId: string): void | Promise<void>;
  confirm(holdId: string): boolean | Promise<boolean>;
  sweep(): void;
  subscribe(fn: (changes: SeatChange[]) => void): () => void;
}
