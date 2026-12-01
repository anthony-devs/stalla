import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { migrate } from "../src/db/migrate";
import { createPool } from "../src/db/pool";
import { totp } from "../src/totp";

const URL = process.env.TEST_DATABASE_URL ?? "postgres://stalla:stalla@localhost:5432/stalla_test";
const db = createPool(URL);
const app = buildApp(db);
const H = { "x-stalla-client": "dashboard" };
const owner = request.agent(app);
const PW = "a-long-password";

beforeAll(async () => {
  await db.query("drop schema public cascade; create schema public;");
  await migrate(db, "migrations");
  await owner.post("/v1/dash/auth/signup").set(H).send({ name: "Ada", email: "ada@example.com", password: PW, orgName: "Ada Events" }).expect(201);
}, 30_000);
afterAll(() => db.end());

describe("password reset", () => {
  it("gives the same answer for unknown emails, and resets with a real link", async () => {
    const ghost = await request(app).post("/v1/dash/auth/forgot").set(H).send({ email: "ghost@example.com" }).expect(200);
    expect(ghost.body.devLink).toBeUndefined();
    const real = await request(app).post("/v1/dash/auth/forgot").set(H).send({ email: "ada@example.com" }).expect(200);
    const token = real.body.devLink.split("/reset/")[1];
    await request(app).post("/v1/dash/auth/reset").set(H).send({ token, password: "short" }).expect(400);
    await request(app).post("/v1/dash/auth/reset").set(H).send({ token, password: "brand-new-password" }).expect(200);
    await request(app).post("/v1/dash/auth/reset").set(H).send({ token, password: "another-new-password" }).expect(410); // single use
    await request(app).post("/v1/dash/auth/login").set(H).send({ email: "ada@example.com", password: PW }).expect(401);
    await request(app).post("/v1/dash/auth/login").set(H).send({ email: "ada@example.com", password: "brand-new-password" }).expect(200);
    await owner.get("/v1/dash/me").expect(401); // old sessions were signed out
  });
});

describe("two-factor sign in", () => {
  it("requires a code once enabled", async () => {
    const a = request.agent(app);
    await a.post("/v1/dash/auth/login").set(H).send({ email: "ada@example.com", password: "brand-new-password" }).expect(200);
    const setup = await a.post("/v1/dash/me/2fa/setup").set(H).expect(200);
    await a.post("/v1/dash/me/2fa/enable").set(H).send({ code: "000000" }).expect(422);
    await a.post("/v1/dash/me/2fa/enable").set(H).send({ code: totp(setup.body.secret) }).expect(200);

    const fresh = request.agent(app);
    const step1 = await fresh.post("/v1/dash/auth/login").set(H).send({ email: "ada@example.com", password: "brand-new-password" }).expect(200);
    expect(step1.body.twoFactor).toBe(true);
    await fresh.get("/v1/dash/me").expect(401); // password alone is not a session
    await fresh.post("/v1/dash/auth/login/2fa").set(H).send({ challenge: step1.body.challenge, code: "111111" }).expect(401);
    await fresh.post("/v1/dash/auth/login/2fa").set(H).send({ challenge: step1.body.challenge, code: totp(setup.body.secret) }).expect(200);
    const me = await fresh.get("/v1/dash/me").expect(200);
    expect(me.body.user.twoFactor).toBe(true);
  });
});

describe("demo account", () => {
  it("creates a populated org in one call", async () => {
    const d = request.agent(app);
    await d.post("/v1/dash/auth/demo").set(H).expect(201);
    const me = await d.get("/v1/dash/me").expect(200);
    expect(me.body.org.demo).toBe(true);
    const ov = await d.get("/v1/dash/overview").expect(200);
    expect(ov.body.totals.events).toBe(2);
    expect(ov.body.totals.seats_sold).toBeGreaterThan(500);
    expect(ov.body.series.some((x: { seats: number }) => x.seats > 0)).toBe(true);
    expect(ov.body.setup.event).toBe(true);
  }, 30_000);
});

describe("venues, AI import and billing", () => {
  const a = request.agent(app);
  beforeAll(async () => {
    await a.post("/v1/dash/auth/login").set(H).send({ email: "ada@example.com", password: "brand-new-password" }).expect(200).catch(() => {});
  });
  it("previews and creates a custom venue, and refuses an empty one", async () => {
    const s = request.agent(app);
    await s.post("/v1/dash/auth/signup").set(H).send({ name: "Bo", email: "bo@example.com", password: PW, orgName: "Bo Arena" }).expect(201);
    const prev = await s.post("/v1/dash/venues/preview").set(H).send({ name: "Small", options: { lower: { sections: 12, rows: 6, minPrice: 40, maxPrice: 90 } } }).expect(200);
    expect(prev.body.sections).toBe(12);
    await s.post("/v1/dash/venues/preview").set(H).send({ name: "Empty", options: {} }).expect(422);
    const v = await s.post("/v1/dash/venues").set(H).send({ name: "Small", options: { lower: { sections: 12, rows: 6, minPrice: 40, maxPrice: 90 } } }).expect(201);
    expect(v.body.seats).toBe(prev.body.seats);
    const imp = await s.post("/v1/dash/venues/import").set(H).send({ description: "A 3,000 seat arena" }).expect(200);
    expect(imp.body.source).toBe("estimate");
    expect(Math.abs(imp.body.seats - 3000)).toBeLessThan(900);
    await s.post("/v1/dash/venues/import").set(H).send({}).expect(400);
    // Sandbox plan: venue cap and no live keys.
    await s.post("/v1/dash/venues").set(H).send({ name: "Two" }).expect(201);
    await s.post("/v1/dash/venues").set(H).send({ name: "Three" }).expect(402);
    await s.post("/v1/dash/keys").set(H).send({ kind: "secret", mode: "live" }).expect(402);
    const bill = await s.get("/v1/dash/billing").expect(200);
    expect(bill.body.plan.id).toBe("trial");
    expect(bill.body.usage.venues).toBe(2);
    const req = await s.post("/v1/dash/billing/checkout").set(H).send({ plan: "growth" }).expect(200);
    expect(req.body.mode).toBe("request");
    expect((await s.get("/v1/dash/billing")).body.requested).toBe("growth");
  }, 30_000);
});
