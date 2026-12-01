import { generateArena, type ArenaOptions, type Section, type Venue } from "@stalla/core";
import { tx, type Db } from "./db/pool";
import { notFound } from "./errors";

type LayoutSection = Omit<Section, "seats"> & { defaultPrice: number };
export interface StoredLayout {
  floor?: Venue["floor"];
  court: Venue["court"];
  bounds: Venue["bounds"];
  sections: LayoutSection[];
}

/** Creates a venue from the built-in arena template. A map editor will add custom layouts later. */
export async function createArenaVenue(db: Db, orgId: string, name: string, options?: ArenaOptions, source = "template") {
  const v = generateArena(name, options);
  const layout: StoredLayout = {
    floor: v.floor,
    court: v.court,
    bounds: v.bounds,
    sections: v.sections.map(({ seats: _s, price, ...rest }) => ({ ...rest, price, defaultPrice: price })),
  };
  const seats = v.sections.flatMap((s) => s.seats);
  return tx(db, async (c) => {
    const venue = (await c.query<{ id: string }>("insert into venues (org_id, name, layout, source) values ($1, $2, $3, $4) returning id", [orgId, name, layout, source])).rows[0]!;
    // One round trip for thousands of seats.
    await c.query(
      `insert into venue_seats (venue_id, seat_id, ord, section_id, row, number, x, y, angle, depth)
       select $1, * from unnest($2::text[], $3::int[], $4::text[], $5::text[], $6::int[], $7::real[], $8::real[], $9::real[], $10::real[])`,
      [
        venue.id,
        seats.map((s) => s.id),
        seats.map((_, i) => i),
        seats.map((s) => s.sectionId),
        seats.map((s) => s.row),
        seats.map((s) => s.number),
        seats.map((s) => s.x),
        seats.map((s) => s.y),
        seats.map((s) => s.angle),
        seats.map((s) => s.depth),
      ],
    );
    return { id: venue.id, name, sections: layout.sections.length, seats: seats.length };
  });
}

export interface CreateEventInput {
  venueId: string;
  name: string;
  startsAt: string;
  /** Section id → price in cents. Sections left out use the venue's default price. */
  prices?: Record<string, number>;
  holdSeconds?: number;
  maxSeats?: number;
}

export async function createEvent(db: Db, orgId: string, input: CreateEventInput) {
  return tx(db, async (c) => {
    const venue = (await c.query<{ id: string; layout: StoredLayout }>("select id, layout from venues where id = $1 and org_id = $2", [input.venueId, orgId])).rows[0];
    if (!venue) throw notFound("Venue");
    const ev = (
      await c.query<{ id: string }>(
        `insert into events (org_id, venue_id, name, starts_at, hold_seconds, max_seats)
         values ($1, $2, $3, $4, coalesce($5, 600), coalesce($6, 8)) returning id`,
        [orgId, venue.id, input.name, input.startsAt, input.holdSeconds ?? null, input.maxSeats ?? null],
      )
    ).rows[0]!;
    const secs = venue.layout.sections;
    await c.query(
      "insert into event_sections (event_id, section_id, price_cents) select $1, * from unnest($2::text[], $3::int[])",
      [ev.id, secs.map((s) => s.id), secs.map((s) => input.prices?.[s.id] ?? Math.round(s.defaultPrice * 100))],
    );
    await c.query("insert into event_seats (event_id, seat_id, section_id) select $1, seat_id, section_id from venue_seats where venue_id = $2", [
      ev.id,
      venue.id,
    ]);
    return { id: ev.id };
  });
}

/**
 * Everything the widget needs to draw an event: the venue layout, prices and
 * every seat. Seats go out as compact arrays per section to keep the payload small.
 */
export async function eventBundle(db: Db, orgId: string, eventId: string) {
  const ev = (
    await db.query<{ id: string; name: string; starts_at: Date; hold_seconds: number; max_seats: number; venue_id: string; venue_name: string; layout: StoredLayout }>(
      `select e.id, e.name, e.starts_at, e.hold_seconds, e.max_seats, v.id as venue_id, v.name as venue_name, v.layout
         from events e join venues v on v.id = e.venue_id
        where e.id = $1 and e.org_id = $2`,
      [eventId, orgId],
    )
  ).rows[0];
  if (!ev) throw notFound("Event");
  const prices = new Map(
    (await db.query<{ section_id: string; price_cents: number }>("select section_id, price_cents from event_sections where event_id = $1", [ev.id])).rows.map((r) => [
      r.section_id,
      r.price_cents,
    ]),
  );
  const seats = (
    await db.query<{ section_id: string; row: string; number: number; x: number; y: number; angle: number; depth: number }>(
      "select section_id, row, number, x, y, angle, depth from venue_seats where venue_id = $1 order by ord",
      [ev.venue_id],
    )
  ).rows;
  const bySection: Record<string, (string | number)[][]> = {};
  const r2 = (n: number) => Math.round(n * 100) / 100;
  for (const s of seats) (bySection[s.section_id] ??= []).push([s.row, s.number, r2(s.x), r2(s.y), r2(s.angle), r2(s.depth)]);

  return {
    event: { id: ev.id, name: ev.name, startsAt: ev.starts_at.toISOString(), holdSeconds: ev.hold_seconds, maxSeats: ev.max_seats },
    venue: {
      id: ev.venue_id,
      name: ev.venue_name,
      floor: ev.layout.floor ?? "court",
      court: ev.layout.court,
      bounds: ev.layout.bounds,
      sections: ev.layout.sections.map(({ defaultPrice: _d, ...s }) => ({ ...s, price: (prices.get(s.id) ?? 0) / 100, seats: bySection[s.id] ?? [] })),
    },
  };
}
