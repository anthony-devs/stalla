import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { createApiKey } from "../src/auth";
import { migrate } from "../src/db/migrate";
import { createPool } from "../src/db/pool";
import { sweepExpired } from "../src/holds";
import { Realtime } from "../src/realtime";
import { createArenaVenue, createEvent } from "../src/venues";
import { deliverWebhooks, sign } from "../src/webhooks";

const URL = process.env.TEST_DATABASE_URL ?? "postgres://stalla:stalla@localhost:5432/stalla_test";
const db = createPool(URL);
const realtime = new Realtime(URL);
const app = buildApp(db, realtime);

let pk = "";
let sk = "";
let eventId = "";
let seatIds: string[] = [];
let otherPk = "";

const auth = (k: string) => ({ authorization: `Bearer ${k}` });

beforeAll(async () => {
  await db.query("drop schema public cascade; create schema public;");
  await migrate(db, "migrations");
  await realtime.start();
  const org = (await db.query<{ id: string }>("insert into organizations (name) values ('Test') returning id")).rows[0]!;
  pk = await createApiKey(db, org.id, "public");
  sk = await createApiKey(db, org.id, "secret");
  const venue = await createArenaVenue(db, org.id, "Kestrel Arena");
  eventId = (await createEvent(db, org.id, { venueId: venue.id, name: "Test Game", startsAt: new Date().toISOString() })).id;
  seatIds = (await db.query<{ seat_id: string }>("select seat_id from venue_seats where venue_id = $1 order by ord limit 200", [venue.id])).rows.map(
    (r) => r.seat_id,
  );
  const other = (await db.query<{ id: string }>("insert into organizations (name) values ('Other') returning id")).rows[0]!;
  otherPk = await createApiKey(db, other.id, "public");
}, 30_000);

afterAll(async () => {
  await realtime.stop();
  await db.end();
});

const hold = (session: string, seats: string[], key = pk) =>
  request(app).post("/v1/holds").set(auth(key)).send({ eventId, sessionId: session, seatIds: seats });

describe("auth", () => {
  it("rejects missing, wrong and under-powered keys", async () => {
    await request(app).get(`/v1/events/${eventId}`).expect(401);
    await request(app).get(`/v1/events/${eventId}`).set(auth("pk_test_nope")).expect(401);
    await request(app).post("/v1/venues").set(auth(pk)).send({ name: "x" }).expect(403);
  });

  it("keeps organisations apart", async () => {
    await request(app).get(`/v1/events/${eventId}`).set(auth(otherPk)).expect(404);
  });

  it("also answers under /api for Firebase Hosting rewrites", async () => {
    await request(app).get("/api/health").expect(200);
  });
});

describe("events", () => {
  it("returns the full venue with prices and seats", async () => {
    const res = await request(app).get(`/v1/events/${eventId}`).set(auth(pk)).expect(200);
    expect(res.body.venue.sections).toHaveLength(52);
    const seats = res.body.venue.sections.reduce((n: number, s: { seats: unknown[] }) => n + s.seats.length, 0);
    expect(seats).toBeGreaterThan(3000);
    expect(res.body.venue.sections.find((s: { id: string }) => s.id === "CS1").price).toBe(1400);
  });
});

describe("holds", () => {
  it("holds seats and blocks other sessions", async () => {
    const a = await hold("session-alice", seatIds.slice(0, 2)).expect(201);
    expect(a.body.seatIds).toHaveLength(2);
    const b = await hold("session-bob", seatIds.slice(1, 3)).expect(409);
    expect(b.body.error.details.seatIds).toEqual([seatIds[1]]);
    const seats = await request(app).get(`/v1/events/${eventId}/seats`).set(auth(pk)).expect(200);
    expect(seats.body.held.map((h: string[]) => h[0])).toEqual(expect.arrayContaining(seatIds.slice(0, 2)));
  });

  it("is all-or-nothing", async () => {
    await hold("session-bob", [seatIds[0]!, seatIds[10]!]).expect(409);
    const r = await db.query("select status from event_seats where event_id = $1 and seat_id = $2", [eventId, seatIds[10]]);
    expect(r.rows[0].status).toBe("open");
  });

  it("replaces a session's previous hold", async () => {
    await hold("session-carol", [seatIds[20]!, seatIds[21]!]).expect(201);
    await hold("session-carol", [seatIds[21]!, seatIds[22]!]).expect(201);
    const r = await db.query<{ seat_id: string; status: string }>("select seat_id, status from event_seats where event_id = $1 and seat_id = any($2)", [
      eventId,
      [seatIds[20], seatIds[22]],
    ]);
    expect(Object.fromEntries(r.rows.map((x) => [x.seat_id, x.status]))).toEqual({ [seatIds[20]!]: "open", [seatIds[22]!]: "held" });
  });

  it("caps seats per hold and rejects unknown seats", async () => {
    await hold("session-dave", seatIds.slice(30, 39)).expect(422);
    await hold("session-dave", ["NOPE-A-1"]).expect(422);
  });

  it("only lets the owner release with a public key", async () => {
    const h = await hold("session-erin", [seatIds[40]!]).expect(201);
    await request(app).delete(`/v1/holds/${h.body.id}?sessionId=session-mallory`).set(auth(pk)).expect(403);
    await request(app).delete(`/v1/holds/${h.body.id}?sessionId=session-erin`).set(auth(pk)).expect(200);
    await hold("session-frank", [seatIds[40]!]).expect(201);
  });

  it("confirms with a secret key only, once", async () => {
    const h = await hold("session-gina", [seatIds[50]!, seatIds[51]!]).expect(201);
    await request(app).post(`/v1/holds/${h.body.id}/confirm`).set(auth(pk)).expect(403);
    const b1 = await request(app).post(`/v1/holds/${h.body.id}/confirm`).set(auth(sk)).send({ externalRef: "order_1" }).expect(200);
    const b2 = await request(app).post(`/v1/holds/${h.body.id}/confirm`).set(auth(sk)).expect(200);
    expect(b2.body.id).toBe(b1.body.id);
    const seats = await request(app).get(`/v1/events/${eventId}/seats`).set(auth(pk));
    expect(seats.body.sold).toEqual(expect.arrayContaining([seatIds[50], seatIds[51]]));
  });

  it("treats expired holds as open, even before the sweeper runs", async () => {
    const h = await hold("session-hank", [seatIds[60]!, seatIds[61]!]).expect(201);
    await db.query("update holds set expires_at = now() - interval '1 second' where id = $1", [h.body.id]);
    await request(app).post(`/v1/holds/${h.body.id}/confirm`).set(auth(sk)).expect(410);
    await hold("session-ivy", [seatIds[60]!]).expect(201);
    // The expired hold's other seat was freed too.
    const r = await db.query("select status from event_seats where event_id = $1 and seat_id = $2", [eventId, seatIds[61]]);
    expect(r.rows[0].status).toBe("open");
  });

  it("sweeps expired holds", async () => {
    const h = await hold("session-jo", [seatIds[70]!]).expect(201);
    await db.query("update holds set expires_at = now() - interval '1 second' where id = $1", [h.body.id]);
    expect(await sweepExpired(db)).toBeGreaterThanOrEqual(1);
    const r = await db.query("select status, hold_id from event_seats where event_id = $1 and seat_id = $2", [eventId, seatIds[70]]);
    expect(r.rows[0]).toEqual({ status: "open", hold_id: null });
  });

  it("never double-books under a rush of 300 buyers", async () => {
    const pool = seatIds.slice(100, 140);
    const results = await Promise.all(
      Array.from({ length: 300 }, (_, i) => {
        const start = (i * 7) % (pool.length - 3);
        return hold(`rush-session-${i}`, pool.slice(start, start + 3));
      }),
    );
    const odd = results.filter((r) => r.status !== 201 && r.status !== 409);
    expect(odd.map((r) => `${r.status} ${JSON.stringify(r.body)}`).slice(0, 3)).toEqual([]);
    const won = results.filter((r) => r.status === 201).map((r) => r.body as { id: string; seatIds: string[] });
    // Every seat a winner was told it has, it really has, and no seat has two owners.
    const owner = new Map<string, string>();
    for (const w of won) for (const s of w.seatIds) {
      expect(owner.has(s)).toBe(false);
      owner.set(s, w.id);
    }
    const db_ = await db.query<{ seat_id: string; hold_id: string }>("select seat_id, hold_id from event_seats where event_id = $1 and seat_id = any($2)", [
      eventId,
      pool,
    ]);
    for (const row of db_.rows) if (owner.has(row.seat_id)) expect(row.hold_id).toBe(owner.get(row.seat_id));
  }, 30_000);
});

describe("live updates", () => {
  it("streams seat changes over SSE", async () => {
    const server: Server = app.listen(0);
    const { port } = server.address() as AddressInfo;
    const ctrl = new AbortController();
    const res = await fetch(`http://localhost:${port}/v1/events/${eventId}/stream?key=${pk}`, { signal: ctrl.signal });
    const reader = res.body!.getReader();
    const seen: string[] = [];
    const read = (async () => {
      let buf = "";
      while (!buf.includes("event: changes")) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += new TextDecoder().decode(value);
      }
      seen.push(buf);
    })();
    await new Promise((r) => setTimeout(r, 150));
    await hold("session-live", [seatIds[80]!]).expect(201);
    await Promise.race([read, new Promise((r) => setTimeout(r, 3000))]);
    ctrl.abort();
    server.close();
    expect(seen[0]).toContain("event: snapshot");
    expect(seen[0]).toContain(seatIds[80]);
  });
});

describe("webhooks", () => {
  it("delivers signed events", async () => {
    const got: { sig: string; body: string }[] = [];
    const hook = createServer((req, res) => {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        got.push({ sig: String(req.headers["stalla-signature"]), body });
        res.end("ok");
      });
    }).listen(0);
    const { port } = hook.address() as AddressInfo;
    const reg = await request(app)
      .post("/v1/webhooks")
      .set(auth(sk))
      .send({ url: `http://localhost:${port}/hook`, events: ["hold.created"] })
      .expect(201);
    await hold("session-hook", [seatIds[90]!]).expect(201);
    await deliverWebhooks(db);
    hook.close();
    expect(got).toHaveLength(1);
    const t = Number(/t=(\d+)/.exec(got[0]!.sig)![1]);
    expect(got[0]!.sig).toBe(sign(reg.body.secret, got[0]!.body, t));
    expect(JSON.parse(got[0]!.body).type).toBe("hold.created");
  });
});
