import { tx, type Db, type Tx } from "./db/pool";
import { ApiError, notFound } from "./errors";
import { enqueueWebhook } from "./webhooks";

export type SeatStatus = "open" | "held" | "sold";
export interface SeatChange {
  seatId: string;
  status: SeatStatus;
  holdId?: string;
}

export interface HoldRow {
  id: string;
  eventId: string;
  sessionId: string;
  seatIds: string[];
  status: string;
  expiresAt: string;
}

export const CHANNEL = "stalla_seats";

/** Queue seat changes for live clients. Postgres delivers them only if the transaction commits. */
export async function notifySeats(c: Tx | Db, eventId: string, changes: SeatChange[]) {
  // NOTIFY payloads max out around 8 KB, so send big batches in pieces.
  for (let i = 0; i < changes.length; i += 120) {
    await c.query("select pg_notify($1, $2)", [CHANNEL, JSON.stringify({ eventId, changes: changes.slice(i, i + 120) })]);
  }
}

const holdOut = (r: { id: string; event_id: string; session_id: string; seat_ids: string[]; status: string; expires_at: Date }): HoldRow => ({
  id: r.id,
  eventId: r.event_id,
  sessionId: r.session_id,
  seatIds: r.seat_ids,
  status: r.status,
  expiresAt: r.expires_at.toISOString(),
});

/**
 * Hold seats for one buyer session, all-or-nothing.
 *
 * Seat rows are locked in a fixed order (by seat id) so two buyers racing for
 * overlapping seats queue up instead of deadlocking. A seat can be taken if it
 * is open, already held by this session, or held by a hold that has expired
 * (expiry is enforced here, not just by the sweeper).
 */
export async function createHold(db: Db, orgId: string, input: { eventId: string; sessionId: string; seatIds: string[] }) {
  const ids = [...new Set(input.seatIds)].sort();
  return tx(db, async (c) => {
    const ev = (
      await c.query<{ id: string; hold_seconds: number; max_seats: number }>(
        "select id, hold_seconds, max_seats from events where id = $1 and org_id = $2",
        [input.eventId, orgId],
      )
    ).rows[0];
    if (!ev) throw notFound("Event");
    if (ids.length === 0) throw new ApiError(422, "no_seats", "Pick at least one seat");
    if (ids.length > ev.max_seats) throw new ApiError(422, "too_many_seats", `You can hold up to ${ev.max_seats} seats`);

    const prev = (
      await c.query<{ id: string }>(
        "select id from holds where event_id = $1 and session_id = $2 and status = 'active' for update",
        [ev.id, input.sessionId],
      )
    ).rows[0];

    const { rows } = await c.query<{
      seat_id: string;
      status: string;
      hold_id: string | null;
      session_id: string | null;
      expired: boolean | null;
    }>(
      `select es.seat_id, es.status, es.hold_id, h.session_id,
              (h.status <> 'active' or h.expires_at <= now()) as expired
         from event_seats es
         left join holds h on h.id = es.hold_id
        where es.event_id = $1 and es.seat_id = any($2::text[])
        order by es.seat_id
          for update of es`,
      [ev.id, ids],
    );

    if (rows.length !== ids.length) {
      const known = new Set(rows.map((r) => r.seat_id));
      throw new ApiError(422, "unknown_seats", "Some seats don't exist", { seatIds: ids.filter((id) => !known.has(id)) });
    }
    const blocked = rows.filter(
      (r) => !(r.status === "open" || (r.status === "held" && (r.expired || r.session_id === input.sessionId))),
    );
    if (blocked.length) {
      throw new ApiError(409, "seats_unavailable", "Some seats were just taken", { seatIds: blocked.map((r) => r.seat_id) });
    }

    const changes: SeatChange[] = [];

    // Holds that ran out but weren't swept yet: close them and free their other seats.
    const stale = [...new Set(rows.filter((r) => r.status === "held" && r.expired && r.session_id !== input.sessionId).map((r) => r.hold_id!))];
    if (stale.length) {
      const expired = await c.query(
        "update holds set status = 'expired' where id = any($1::uuid[]) and status = 'active' returning id, event_id, session_id, seat_ids, status, expires_at",
        [stale],
      );
      const freed = await c.query<{ seat_id: string }>(
        `update event_seats set status = 'open', hold_id = null, updated_at = now()
          where hold_id = any($1::uuid[]) and seat_id <> all($2::text[]) returning seat_id`,
        [stale, ids],
      );
      freed.rows.forEach((r) => changes.push({ seatId: r.seat_id, status: "open" }));
      for (const h of expired.rows) await enqueueWebhook(c, orgId, "hold.expired", holdOut(h));
    }

    const hold = holdOut(
      (
        await c.query(
          `insert into holds (event_id, session_id, seat_ids, expires_at)
           values ($1, $2, $3, now() + make_interval(secs => $4))
           returning id, event_id, session_id, seat_ids, status, expires_at`,
          [ev.id, input.sessionId, ids, ev.hold_seconds],
        )
      ).rows[0],
    );

    // One active hold per session: picking new seats replaces the old hold.
    if (prev) {
      await c.query("update holds set status = 'replaced' where id = $1", [prev.id]);
      const released = await c.query<{ seat_id: string }>(
        `update event_seats set status = 'open', hold_id = null, updated_at = now()
          where hold_id = $1 and seat_id <> all($2::text[]) returning seat_id`,
        [prev.id, ids],
      );
      released.rows.forEach((r) => changes.push({ seatId: r.seat_id, status: "open" }));
    }

    await c.query(
      "update event_seats set status = 'held', hold_id = $3, updated_at = now() where event_id = $1 and seat_id = any($2::text[])",
      [ev.id, ids, hold.id],
    );
    ids.forEach((seatId) => changes.push({ seatId, status: "held", holdId: hold.id }));

    await notifySeats(c, ev.id, changes);
    await enqueueWebhook(c, orgId, "hold.created", hold);
    return hold;
  });
}

async function lockHold(c: Tx, orgId: string, holdId: string) {
  const r = (
    await c.query(
      `select h.id, h.event_id, h.session_id, h.seat_ids, h.status, h.expires_at, (h.expires_at <= now()) as expired
         from holds h join events e on e.id = h.event_id
        where h.id = $1 and e.org_id = $2
          for update of h`,
      [holdId, orgId],
    )
  ).rows[0];
  if (!r) throw notFound("Hold");
  return r as Parameters<typeof holdOut>[0] & { expired: boolean };
}

/** Give seats back. Idempotent. With a public key the caller must own the session. */
export async function releaseHold(db: Db, orgId: string, holdId: string, sessionId?: string) {
  return tx(db, async (c) => {
    const h = await lockHold(c, orgId, holdId);
    if (sessionId !== undefined && h.session_id !== sessionId) throw new ApiError(403, "forbidden", "This hold belongs to another session");
    if (h.status !== "active") return holdOut(h);
    const updated = (await c.query("update holds set status = 'released' where id = $1 returning id, event_id, session_id, seat_ids, status, expires_at", [h.id])).rows[0];
    const freed = await c.query<{ seat_id: string }>(
      "update event_seats set status = 'open', hold_id = null, updated_at = now() where hold_id = $1 returning seat_id",
      [h.id],
    );
    await notifySeats(c, h.event_id, freed.rows.map((r) => ({ seatId: r.seat_id, status: "open" as const })));
    await enqueueWebhook(c, orgId, "hold.released", holdOut(updated));
    return holdOut(updated);
  });
}

/** Turn a hold into a booking after the business has taken payment. Idempotent per hold. */
export async function confirmHold(db: Db, orgId: string, holdId: string, externalRef?: string) {
  return tx(db, async (c) => {
    const h = await lockHold(c, orgId, holdId);
    if (h.status === "confirmed") {
      const b = (await c.query("select id, hold_id, event_id, seat_ids, external_ref, created_at from bookings where hold_id = $1", [h.id])).rows[0];
      return bookingOut(b);
    }
    if (h.status !== "active" || h.expired) throw new ApiError(410, "hold_expired", "This hold has expired or was released");

    await c.query("update holds set status = 'confirmed' where id = $1", [h.id]);
    const sold = await c.query<{ seat_id: string }>(
      "update event_seats set status = 'sold', hold_id = null, updated_at = now() where hold_id = $1 returning seat_id",
      [h.id],
    );
    const b = (
      await c.query(
        "insert into bookings (hold_id, event_id, seat_ids, external_ref) values ($1, $2, $3, $4) returning id, hold_id, event_id, seat_ids, external_ref, created_at",
        [h.id, h.event_id, h.seat_ids, externalRef ?? null],
      )
    ).rows[0];
    await notifySeats(c, h.event_id, sold.rows.map((r) => ({ seatId: r.seat_id, status: "sold" as const })));
    const booking = bookingOut(b);
    await enqueueWebhook(c, orgId, "booking.confirmed", booking);
    return booking;
  });
}

const bookingOut = (b: { id: string; hold_id: string; event_id: string; seat_ids: string[]; external_ref: string | null; created_at: Date }) => ({
  id: b.id,
  holdId: b.hold_id,
  eventId: b.event_id,
  seatIds: b.seat_ids,
  externalRef: b.external_ref,
  createdAt: b.created_at.toISOString(),
});

/** Release every expired hold. Safe to run from several instances at once. */
export async function sweepExpired(db: Db): Promise<number> {
  // Housekeeping: idempotency records only need to live a day, sessions until they expire.
  await db.query("delete from idempotency_keys where created_at < now() - interval '24 hours'");
  await db.query("delete from sessions where expires_at < now()");
  return tx(db, async (c) => {
    const { rows } = await c.query<{ hold: Parameters<typeof holdOut>[0]; org_id: string; freed: string[] | null }>(
      `with expired as (
         update holds set status = 'expired'
          where id in (select id from holds where status = 'active' and expires_at <= now() for update skip locked)
          returning id, event_id, session_id, seat_ids, status, expires_at
       ), freed as (
         update event_seats es set status = 'open', hold_id = null, updated_at = now()
           from expired x where es.hold_id = x.id
         returning es.hold_id, es.seat_id
       )
       select row_to_json(x) as hold, e.org_id,
              (select array_agg(f.seat_id) from freed f where f.hold_id = x.id) as freed
         from expired x join events e on e.id = x.event_id`,
    );
    for (const r of rows) {
      const hold = { ...r.hold, expires_at: new Date(r.hold.expires_at) };
      await notifySeats(c, hold.event_id, (r.freed ?? []).map((seatId) => ({ seatId, status: "open" as const })));
      await enqueueWebhook(c, r.org_id, "hold.expired", holdOut(hold));
    }
    return rows.length;
  });
}

/** Every seat that isn't open right now. Expired-but-unswept holds count as open. */
export async function takenSeats(db: Db, eventId: string) {
  const { rows } = await db.query<{ seat_id: string; status: SeatStatus; hold_id: string | null }>(
    `select es.seat_id, es.status, es.hold_id
       from event_seats es left join holds h on h.id = es.hold_id
      where es.event_id = $1 and es.status <> 'open'
        and not (es.status = 'held' and (h.status <> 'active' or h.expires_at <= now()))`,
    [eventId],
  );
  return {
    sold: rows.filter((r) => r.status === "sold").map((r) => r.seat_id),
    held: rows.filter((r) => r.status === "held").map((r) => [r.seat_id, r.hold_id!] as const),
  };
}
