import request from "supertest";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { sqlControl } from "../src/sleep";

const URL = process.env.TEST_DATABASE_URL ?? "postgres://stalla:stalla@localhost:5432/stalla_test";

/** A fake Cloud SQL Admin API that remembers the activation policy. */
function fakeGcp(initial: string) {
  const state = { policy: initial, patches: [] as string[] };
  const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    if (u.includes("metadata.google.internal")) return new Response(JSON.stringify({ access_token: "t" }));
    if (init?.method === "PATCH") {
      state.policy = JSON.parse(String(init.body)).settings.activationPolicy;
      state.patches.push(state.policy);
      return new Response("{}");
    }
    return new Response(JSON.stringify({ settings: { activationPolicy: state.policy } }));
  });
  return { state, fetchImpl: fetchImpl as unknown as typeof fetch };
}
const flush = () => new Promise((r) => setTimeout(r, 20));

describe("sqlControl", () => {
  it("is off without GCP_PROJECT and SQL_INSTANCE", () => {
    expect(sqlControl({}).enabled).toBe(false);
  });

  it("starts a stopped database once, then waits a minute before asking again", async () => {
    const { state, fetchImpl } = fakeGcp("NEVER");
    const c = sqlControl({ GCP_PROJECT: "p", SQL_INSTANCE: "i" }, fetchImpl);
    c.wake();
    c.wake();
    await flush();
    expect(state.patches).toEqual(["ALWAYS"]);
  });

  it("does not patch a database that is already running", async () => {
    const { state, fetchImpl } = fakeGcp("ALWAYS");
    sqlControl({ GCP_PROJECT: "p", SQL_INSTANCE: "i" }, fetchImpl).wake();
    await flush();
    expect(state.patches).toEqual([]);
  });

  it("stops the database", async () => {
    const { state, fetchImpl } = fakeGcp("ALWAYS");
    await sqlControl({ GCP_PROJECT: "p", SQL_INSTANCE: "i" }, fetchImpl).stop();
    expect(state.policy).toBe("NEVER");
  });
});

describe("POST /internal/idle-check", () => {
  const gcp = fakeGcp("ALWAYS");
  let app: import("express").Express;
  let db: import("../src/db/pool").Db;

  beforeAll(async () => {
    Object.assign(process.env, { GCP_PROJECT: "p", SQL_INSTANCE: "i", CRON_SECRET: "s3", IDLE_MINUTES: "30" });
    vi.stubGlobal("fetch", gcp.fetchImpl);
    vi.resetModules();
    const { buildApp } = await import("../src/app");
    const { createPool } = await import("../src/db/pool");
    const { migrate } = await import("../src/db/migrate");
    db = createPool(URL);
    await migrate(db);
    app = buildApp(db);
  });

  it("is hidden without the secret", async () => {
    expect((await request(app).post("/internal/idle-check")).status).toBe(404);
    expect((await request(app).post("/internal/idle-check").set("x-stalla-cron", "nope")).status).toBe(404);
  });

  it("leaves a recently used database running", async () => {
    await db.query("update app_activity set last_seen = now()");
    const res = await request(app).post("/internal/idle-check").set("x-stalla-cron", "s3");
    expect(res.body.action).toBe("none");
    expect(gcp.state.policy).toBe("ALWAYS");
  });

  it("stops it after 30 idle minutes, if it has also been up that long", async () => {
    await db.query("update app_activity set last_seen = now() - interval '31 minutes'");
    const up = (await db.query("select extract(epoch from now() - pg_postmaster_start_time()) / 60 as m")).rows[0].m;
    const res = await request(app).post("/internal/idle-check").set("x-stalla-cron", "s3");
    if (Number(up) >= 30) {
      expect(res.body.action).toBe("stopped");
      expect(gcp.state.policy).toBe("NEVER");
    } else {
      // A freshly started test database: the uptime guard must hold it back.
      expect(res.body.action).toBe("none");
    }
  });

  it("calls Cloud SQL to stop when both limits are passed", async () => {
    process.env.IDLE_MINUTES = "0";
    gcp.state.policy = "ALWAYS";
    const res = await request(app).post("/internal/idle-check").set("x-stalla-cron", "s3");
    process.env.IDLE_MINUTES = "30";
    expect(res.body.action).toBe("stopped");
    expect(gcp.state.policy).toBe("NEVER");
  });

  it("records real requests as activity", async () => {
    await db.query("update app_activity set last_seen = now() - interval '2 hours'");
    await request(app).get("/v1/events/00000000-0000-0000-0000-000000000000");
    await flush();
    const { rows } = await db.query("select extract(epoch from now() - last_seen) as s from app_activity");
    expect(Number(rows[0].s)).toBeLessThan(60);
  });
});
