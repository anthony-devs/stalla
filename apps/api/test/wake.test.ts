import request from "supertest";
import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { createPool } from "../src/db/pool";
import { isDbDown } from "../src/errors";

describe("waking up", () => {
  const app = buildApp(createPool(), undefined, () => false);

  it("answers 503 waking_up with a retry hint while the database is not ready", async () => {
    const res = await request(app).get("/v1/events/anything").set("origin", "http://localhost:5174");
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe("waking_up");
    expect(res.headers["retry-after"]).toBe("5");
    expect(res.headers["access-control-allow-origin"]).toBe("http://localhost:5174");
  });

  it("keeps the health check working", async () => {
    expect((await request(app).get("/health")).status).toBe(200);
  });

  it("recognises database-down errors but not ordinary ones", () => {
    expect(isDbDown({ code: "ECONNREFUSED" })).toBe(true);
    expect(isDbDown(new Error("Connection terminated unexpectedly"))).toBe(true);
    expect(isDbDown({ code: "23505", message: "duplicate key" })).toBe(false);
  });
});
