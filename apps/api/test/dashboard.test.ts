import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { migrate } from "../src/db/migrate";
import { createPool } from "../src/db/pool";

const URL = process.env.TEST_DATABASE_URL ?? "postgres://stalla:stalla@localhost:5432/stalla_test";
const db = createPool(URL);
const app = buildApp(db);
const H = { "x-stalla-client": "dashboard" };

const owner = request.agent(app);
let keys = { publicKey: "", secretKey: "" };
let eventId = "";

beforeAll(async () => {
  await db.query("drop schema public cascade; create schema public;");
  await migrate(db, "migrations");
}, 30_000);

afterAll(() => db.end());

describe("accounts", () => {
  it("signs up an owner with a test key pair", async () => {
    const res = await owner
      .post("/v1/dash/auth/signup")
      .set(H)
      .send({ name: "Anthony", email: "Owner@Example.com", password: "a-long-password", orgName: "Kestrel Arena Ltd" })
      .expect(201);
    keys = res.body.keys;
    expect(keys.publicKey).toMatch(/^pk_test_/);
    expect(res.headers["set-cookie"]?.[0]).toMatch(/stalla_session=.*HttpOnly/i);
    const me = await owner.get("/v1/dash/me").expect(200);
    expect(me.body.user).toMatchObject({ email: "owner@example.com", role: "owner" });
  });

  it("rejects duplicate emails, weak passwords and wrong logins", async () => {
    await request(app).post("/v1/dash/auth/signup").set(H).send({ name: "X", email: "owner@example.com", password: "a-long-password", orgName: "X" }).expect(409);
    await request(app).post("/v1/dash/auth/signup").set(H).send({ name: "X", email: "x@example.com", password: "short", orgName: "X" }).expect(400);
    await request(app).post("/v1/dash/auth/login").set(H).send({ email: "owner@example.com", password: "nope-nope-nope" }).expect(401);
    await request(app).post("/v1/dash/auth/login").set(H).send({ email: "ghost@example.com", password: "nope-nope-nope" }).expect(401);
  });

  it("blocks writes without the client header (CSRF)", async () => {
    await owner.post("/v1/dash/events").send({ name: "x", startsAt: new Date().toISOString() }).expect(403);
  });

  it("requires a session", async () => {
    await request(app).get("/v1/dash/me").expect(401);
  });
});

describe("events and stats", () => {
  it("creates an event with a venue and shows it in stats", async () => {
    const res = await owner.post("/v1/dash/events").set(H).send({ name: "Hawks vs Owls", startsAt: new Date(Date.now() + 864e5).toISOString() }).expect(201);
    eventId = res.body.id;
    const list = await owner.get("/v1/dash/events").expect(200);
    expect(list.body.data[0]).toMatchObject({ name: "Hawks vs Owls", sold: 0 });
    const detail = await owner.get(`/v1/dash/events/${eventId}`).expect(200);
    expect(detail.body.sections).toHaveLength(52);
  });

  it("updates prices", async () => {
    await owner.patch(`/v1/dash/events/${eventId}/prices`).set(H).send({ prices: { CS1: 150000 } }).expect(200);
    const detail = await owner.get(`/v1/dash/events/${eventId}`);
    expect(detail.body.sections.find((s: { section_id: string }) => s.section_id === "CS1").price_cents).toBe(150000);
  });

  it("counts revenue from confirmed bookings, and confirm is idempotent", async () => {
    const hold = await request(app)
      .post("/v1/holds")
      .set({ authorization: `Bearer ${keys.publicKey}` })
      .send({ eventId, sessionId: "dash-session-1", seatIds: ["CS1-A-1", "CS1-A-2"] })
      .expect(201);
    const sk = { authorization: `Bearer ${keys.secretKey}`, "idempotency-key": "order-123" };
    const a = await request(app).post(`/v1/holds/${hold.body.id}/confirm`).set(sk).send({ externalRef: "order-123" }).expect(200);
    const b = await request(app).post(`/v1/holds/${hold.body.id}/confirm`).set(sk).send({ externalRef: "order-123" }).expect(200);
    expect(b.headers["idempotent-replayed"]).toBe("true");
    expect(b.body.id).toBe(a.body.id);
    const other = await request(app)
      .post("/v1/holds")
      .set({ authorization: `Bearer ${keys.publicKey}` })
      .send({ eventId, sessionId: "dash-session-2", seatIds: ["CS1-A-3"] })
      .expect(201);
    await request(app).post(`/v1/holds/${other.body.id}/confirm`).set(sk).send({}).expect(422);

    const o = await owner.get("/v1/dash/overview").expect(200);
    expect(o.body.totals).toMatchObject({ events: 1, seats_sold: 2, revenue_cents: 300000 });
    expect(o.body.series).toHaveLength(14);
    const bookings = await owner.get("/v1/dash/bookings").expect(200);
    expect(bookings.body.data[0].external_ref).toBe("order-123");
  });
});

describe("keys, team and audit", () => {
  it("creates and revokes keys", async () => {
    await db.query("update organizations set plan = 'growth'"); // live keys need a paid plan
    const res = await owner.post("/v1/dash/keys").set(H).send({ kind: "public", mode: "live", label: "Website" }).expect(201);
    expect(res.body.key).toMatch(/^pk_live_/);
    const list = await owner.get("/v1/dash/keys").expect(200);
    const created = list.body.data.find((k: { label: string }) => k.label === "Website");
    await owner.delete(`/v1/dash/keys/${created.id}`).set(H).expect(200);
    await request(app).get(`/v1/events/${eventId}`).set({ authorization: `Bearer ${res.body.key}` }).expect(401);
  });

  it("invites a viewer who can read but not change things", async () => {
    const inv = await owner.post("/v1/dash/team/invites").set(H).send({ email: "viewer@example.com", role: "viewer" }).expect(201);
    const viewer = request.agent(app);
    await viewer.post("/v1/dash/auth/accept-invite").set(H).send({ token: inv.body.token, name: "Vee", password: "another-long-password" }).expect(200);
    await viewer.get("/v1/dash/events").expect(200);
    await viewer.post("/v1/dash/events").set(H).send({ name: "x", startsAt: new Date().toISOString() }).expect(403);
    await viewer.get("/v1/dash/keys").expect(403);
    await viewer.post("/v1/dash/auth/accept-invite").set(H).send({ token: inv.body.token, name: "Vee", password: "another-long-password" }).expect(410);
    const team = await owner.get("/v1/dash/team").expect(200);
    expect(team.body.members.map((m: { role: string }) => m.role).sort()).toEqual(["owner", "viewer"]);
  });

  it("records an audit trail", async () => {
    const res = await owner.get("/v1/dash/audit").expect(200);
    const actions = res.body.data.map((a: { action: string }) => a.action);
    expect(actions).toEqual(
      expect.arrayContaining(["org.created", "event.created", "event.prices_updated", "booking.confirmed", "api_key.created", "api_key.revoked", "member.invited", "member.joined"]),
    );
  });

  it("logs out", async () => {
    await owner.post("/v1/dash/auth/logout").set(H).expect(200);
    await owner.get("/v1/dash/me").expect(401);
  });
});
