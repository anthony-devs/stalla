import compression from "compression";
import cors from "cors";
import express, { type RequestHandler } from "express";
import { z } from "zod";
import { requireKey } from "./auth";
import { config } from "./config";
import type { Db } from "./db/pool";
import { ApiError, errorHandler, notFound, wakingBody } from "./errors";
import { confirmHold, createHold, releaseHold, sweepExpired, takenSeats } from "./holds";
import type { Realtime } from "./realtime";
import { audit } from "./accounts";
import { paystackSignatureOk } from "./growth";
import { dashboardRouter } from "./dashboard";
import { idempotent, requestLog } from "./middleware";
import { idleMinutes, sql, touchActivity } from "./sleep";
import { createArenaVenue, createEvent, eventBundle } from "./venues";
import { WEBHOOK_EVENTS, deliverWebhooks, newWebhookSecret } from "./webhooks";

const uuid = z.string().uuid();
const sessionId = z.string().min(8).max(100);

/** Simple per-IP limit for the public hold endpoint, to slow down seat-hoarding bots. */
function rateLimit(perMinute: number): RequestHandler {
  const hits = new Map<string, { n: number; reset: number }>();
  return (req, res, next) => {
    const key = req.ip ?? "?";
    const now = Date.now();
    let h = hits.get(key);
    if (!h || h.reset < now) hits.set(key, (h = { n: 0, reset: now + 60_000 }));
    if (++h.n > perMinute) {
      res.setHeader("retry-after", Math.ceil((h.reset - now) / 1000));
      throw new ApiError(429, "rate_limited", "Too many requests, slow down");
    }
    if (hits.size > 50_000) hits.clear();
    next();
  };
}

async function ownEvent(db: Db, orgId: string, eventId: string) {
  const ok = (await db.query("select 1 from events where id = $1 and org_id = $2", [eventId, orgId])).rowCount;
  if (!ok) throw notFound("Event");
}

export function buildApp(db: Db, realtime?: Realtime, ready: () => boolean = () => true) {
  const app = express();
  app.set("trust proxy", true); // Cloud Run / Firebase sit in front of us
  app.disable("x-powered-by");
  app.use(requestLog);
  app.use((_req, res, next) => {
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("referrer-policy", "no-referrer");
    next();
  });
  // While the database is still waking up, answer quickly with a retryable 503 instead of hanging.
  // The CORS headers are added here because this runs before the CORS middleware.
  // A real visitor (not a health probe or the idle check) also wakes a stopped database.
  const internal = (p: string) => p.endsWith("/health") || p.startsWith("/internal/");
  app.use((req, res, next) => {
    if (ready() || req.method === "OPTIONS" || internal(req.path)) return next();
    sql.wake();
    const origin = req.headers.origin;
    if (origin && (config.corsOrigins.includes("*") || config.corsOrigins.includes(origin) || config.dashboardOrigins.includes(origin))) {
      res.setHeader("access-control-allow-origin", origin);
      res.setHeader("access-control-allow-credentials", "true");
      res.setHeader("vary", "origin");
    }
    res.setHeader("retry-after", "5");
    res.status(503).json(wakingBody);
  });
  app.use((req, _res, next) => {
    if (req.method !== "OPTIONS" && !internal(req.path)) touchActivity(db);
    next();
  });
  // Called by Cloud Scheduler every 15 minutes. Stops the database after IDLE_MINUTES without use.
  // It never wakes the database: if it can't be reached, it is already stopped or starting.
  app.post("/internal/idle-check", async (req, res) => {
    const secret = process.env.CRON_SECRET;
    if (!secret || req.headers["x-stalla-cron"] !== secret) return void res.status(404).end();
    if (!sql.enabled) return void res.json({ action: "none", reason: "auto sleep is off" });
    const limit = Number(process.env.IDLE_MINUTES ?? 30);
    const idle = await idleMinutes(db);
    if (!idle) return void res.json({ action: "none", reason: "database is stopped or starting" });
    if (idle.sinceUse < limit || idle.sinceStart < limit) return void res.json({ action: "none", idle });
    try {
      await sql.stop();
      console.log(`[sleep] idle ${Math.round(idle.sinceUse)} min, stopping the database`);
      res.json({ action: "stopped", idle });
    } catch (e) {
      console.error("[sleep] stop failed:", (e as Error).message);
      res.status(500).json({ action: "failed", error: (e as Error).message });
    }
  });
  // Dashboard first: it has its own strict, credentialed CORS.
  const dash = dashboardRouter(db);
  app.use("/api/v1/dash", express.json({ limit: "8mb" }), dash); // 8mb: venue import accepts a seating-chart image
  app.use("/v1/dash", express.json({ limit: "8mb" }), dash);
  app.use(cors({ origin: config.corsOrigins.includes("*") ? true : config.corsOrigins }));
  app.use(
    compression({
      // Never buffer the live stream.
      filter: (req, res) => !String(res.getHeader("content-type") ?? "").includes("text/event-stream") && compression.filter(req, res),
    }),
  );
  // Paystack signs the raw body, so this must be read before the JSON parser.
  app.post(["/v1/billing/paystack", "/api/v1/billing/paystack"], express.text({ type: "*/*", limit: "256kb" }), async (req, res) => {
    const raw = typeof req.body === "string" ? req.body : "";
    if (!paystackSignatureOk(raw, req.headers["x-paystack-signature"] as string | undefined)) throw new ApiError(401, "bad_signature", "Bad signature");
    const evt = JSON.parse(raw) as { event?: string; data?: { metadata?: { orgId?: string; plan?: string } } };
    const meta = evt.data?.metadata;
    if (evt.event === "charge.success" && meta?.orgId && meta.plan === "growth") {
      await db.query("update organizations set plan = 'growth', plan_requested = null where id = $1", [meta.orgId]);
      await audit(db, meta.orgId, { type: "system", label: "paystack" }, "billing.plan_changed", "growth");
    }
    res.json({ ok: true });
  });
  app.use(express.json({ limit: "256kb" }));

  // Firebase Hosting forwards /api/** to this service with the prefix kept.
  const r = express.Router();
  app.use("/api", r);
  app.use(r);

  const pub = requireKey(db, "public");
  const sec = requireKey(db, "secret");
  const once = idempotent(db);

  r.get("/health", (_req, res) => {
    res.json({ ok: true, realtime: realtime?.connections ?? 0 });
  });
  r.get("/ready", async (_req, res) => {
    await db.query("select 1");
    res.json({ ok: true });
  });

  // ---- venues & events (secret key: called from the business's own server or dashboard)
  r.post("/v1/venues", sec, async (req, res) => {
    const body = z.object({ name: z.string().min(1).max(120), template: z.literal("arena").default("arena") }).parse(req.body);
    res.status(201).json(await createArenaVenue(db, req.auth!.orgId, body.name));
  });

  r.post("/v1/events", sec, async (req, res) => {
    const body = z
      .object({
        venueId: uuid,
        name: z.string().min(1).max(160),
        startsAt: z.string().datetime({ offset: true }),
        prices: z.record(z.string(), z.number().int().min(0)).optional(),
        holdSeconds: z.number().int().min(30).max(3600).optional(),
        maxSeats: z.number().int().min(1).max(50).optional(),
      })
      .parse(req.body);
    res.status(201).json(await createEvent(db, req.auth!.orgId, body));
  });

  // ---- public reads (public key: safe to ship in the browser)
  r.get("/v1/events/:id", pub, async (req, res) => {
    res.setHeader("cache-control", "private, max-age=30");
    res.json(await eventBundle(db, req.auth!.orgId, uuid.parse(req.params.id)));
  });

  r.get("/v1/events/:id/seats", pub, async (req, res) => {
    const id = uuid.parse(req.params.id);
    await ownEvent(db, req.auth!.orgId, id);
    res.setHeader("cache-control", "no-store");
    res.json(await takenSeats(db, id));
  });

  r.get("/v1/events/:id/stream", pub, async (req, res) => {
    const id = uuid.parse(req.params.id);
    await ownEvent(db, req.auth!.orgId, id);
    if (!realtime) throw new ApiError(503, "unavailable", "Live updates are off");
    res.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    });
    res.write("retry: 3000\n\n");
    // Subscribe before the snapshot so nothing that happens in between is missed.
    realtime.subscribe(id, res);
    res.write(`event: snapshot\ndata: ${JSON.stringify(await takenSeats(db, id))}\n\n`);
  });

  // ---- holds
  r.post("/v1/holds", pub, rateLimit(config.holdRatePerMin), once, async (req, res) => {
    const body = z.object({ eventId: uuid, sessionId, seatIds: z.array(z.string().min(1).max(40)).min(1).max(50) }).parse(req.body);
    res.status(201).json(await createHold(db, req.auth!.orgId, body));
  });

  r.delete("/v1/holds/:id", pub, async (req, res) => {
    const id = uuid.parse(req.params.id);
    // Public keys must prove they own the hold; secret keys (the business) can release any.
    const sid = req.auth!.kind === "secret" ? undefined : sessionId.parse(req.query.sessionId ?? req.body?.sessionId);
    res.json(await releaseHold(db, req.auth!.orgId, id, sid));
  });

  r.post("/v1/holds/:id/confirm", sec, once, async (req, res) => {
    const body = z.object({ externalRef: z.string().max(200).optional() }).default({}).parse(req.body ?? {});
    const booking = await confirmHold(db, req.auth!.orgId, uuid.parse(req.params.id), body.externalRef);
    await audit(db, req.auth!.orgId, { type: "api_key", id: req.auth!.keyId }, "booking.confirmed", booking.id, { seats: booking.seatIds.length }, req.ip);
    res.json(booking);
  });

  // Demo only: lets the public demo finish checkout without a server. Off unless DEMO_CHECKOUT=true.
  r.post("/v1/demo/holds/:id/confirm", pub, async (req, res) => {
    if (!config.demoCheckout || req.auth!.mode !== "test") throw notFound("Route");
    const sid = sessionId.parse(req.body?.sessionId);
    const id = uuid.parse(req.params.id);
    const owner = (await db.query<{ session_id: string }>("select session_id from holds where id = $1", [id])).rows[0];
    if (!owner) throw notFound("Hold");
    if (owner.session_id !== sid) throw new ApiError(403, "forbidden", "This hold belongs to another session");
    res.json(await confirmHold(db, req.auth!.orgId, id, "demo"));
  });

  // ---- webhooks
  r.post("/v1/webhooks", sec, async (req, res) => {
    const body = z.object({ url: z.string().url(), events: z.array(z.enum(WEBHOOK_EVENTS)).min(1) }).parse(req.body);
    const secret = newWebhookSecret();
    const row = (
      await db.query<{ id: string }>("insert into webhook_endpoints (org_id, url, secret, events) values ($1, $2, $3, $4) returning id", [
        req.auth!.orgId,
        body.url,
        secret,
        body.events,
      ])
    ).rows[0]!;
    // The secret is shown once; the business stores it to verify signatures.
    res.status(201).json({ id: row.id, url: body.url, events: body.events, secret });
  });

  r.get("/v1/webhooks", sec, async (req, res) => {
    const { rows } = await db.query("select id, url, events, created_at from webhook_endpoints where org_id = $1 order by created_at", [req.auth!.orgId]);
    res.json({ data: rows });
  });

  // ---- internal (Cloud Scheduler backup for the in-process workers)
  r.post("/internal/tick", async (req, res) => {
    if (!config.internalToken || req.headers["x-internal-token"] !== config.internalToken) throw notFound("Route");
    res.json({ expired: await sweepExpired(db), webhooks: await deliverWebhooks(db) });
  });

  app.use((_req, _res) => {
    throw notFound("Route");
  });
  app.use(errorHandler);
  return app;
}
