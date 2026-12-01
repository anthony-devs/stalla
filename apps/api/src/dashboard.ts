import cors from "cors";
import express from "express";
import { z } from "zod";
import { generateArena, type ArenaOptions } from "@stalla/core";
import { acceptInvite, atLeast, audit, createInvite, login, logout, requireUser, signup, userActor } from "./accounts";
import { importVenue } from "./ai";
import { completeTwoFactor, confirmTotp, createDemoAccount, disableTotp, requestPasswordReset, resetPassword, startTotpSetup } from "./growth";
import { PLANS, planById } from "./plans";
import { createApiKey } from "./auth";
import { config } from "./config";
import type { Db } from "./db/pool";
import { ApiError, notFound } from "./errors";
import { sendMail } from "./mail";
import { createArenaVenue, createEvent } from "./venues";
import { WEBHOOK_EVENTS, newWebhookSecret } from "./webhooks";

const uuid = z.string().uuid();
const page = z.coerce.number().int().min(1).max(200).default(50);

/**
 * Routes for the business dashboard, under /v1/dash. Session-cookie auth,
 * strict CORS (only the dashboard's own origins, with credentials) and roles:
 * viewer < developer < admin < owner.
 */
export function dashboardRouter(db: Db) {
  const r = express.Router();
  r.use(cors({ origin: config.dashboardOrigins, credentials: true }));

  const viewer = requireUser(db, "viewer");
  const developer = requireUser(db, "developer");
  const admin = requireUser(db, "admin");
  const owner = requireUser(db, "owner");
  const clientHeader: express.RequestHandler = (req, _res, next) => {
    if (req.headers["x-stalla-client"] !== "dashboard") throw new ApiError(403, "csrf", "Missing client header");
    next();
  };

  // Slows brute force on the unauthenticated endpoints: 20 requests per IP per 10 minutes.
  const hits = new Map<string, { n: number; reset: number }>();
  const slow: express.RequestHandler = (req, res, next) => {
    const now = Date.now();
    let h = hits.get(req.ip ?? "?");
    if (!h || h.reset < now) hits.set(req.ip ?? "?", (h = { n: 0, reset: now + 600_000 }));
    if (++h.n > (process.env.NODE_ENV === "test" || process.env.VITEST ? 10_000 : 20)) {
      res.setHeader("retry-after", Math.ceil((h.reset - now) / 1000));
      throw new ApiError(429, "rate_limited", "Too many attempts, wait a few minutes");
    }
    if (hits.size > 20_000) hits.clear();
    next();
  };

  // ---- auth
  const password = z.string().min(10, "Use at least 10 characters").max(200);

  r.post("/auth/signup", clientHeader, async (req, res) => {
    const b = z.object({ name: z.string().min(1).max(100), email: z.string().email(), password, orgName: z.string().min(1).max(120) }).parse(req.body);
    const out = await signup(db, req, res, b);
    // Keys are shown once, at signup; after that only their prefixes are visible.
    res.status(201).json({ orgId: out.orgId, keys: out.keys });
  });

  r.post("/auth/login", clientHeader, async (req, res) => {
    const b = z.object({ email: z.string().email(), password: z.string().min(1) }).parse(req.body);
    res.json({ ok: true, ...(await login(db, req, res, b.email, b.password)) });
  });

  r.post("/auth/login/2fa", clientHeader, slow, async (req, res) => {
    const b = z.object({ challenge: z.string().min(10), code: z.string().min(6).max(8) }).parse(req.body);
    await completeTwoFactor(db, req, res, b.challenge, b.code);
    res.json({ ok: true });
  });

  r.post("/auth/forgot", clientHeader, slow, async (req, res) => {
    const b = z.object({ email: z.string().email() }).parse(req.body);
    res.json({ ok: true, ...(await requestPasswordReset(db, b.email)) });
  });

  r.post("/auth/reset", clientHeader, slow, async (req, res) => {
    const b = z.object({ token: z.string().min(20), password }).parse(req.body);
    await resetPassword(db, b.token, b.password);
    res.json({ ok: true });
  });

  r.post("/auth/demo", clientHeader, slow, async (req, res) => {
    if (!config.demoAccounts) throw new ApiError(403, "demo_off", "Demo accounts are switched off");
    res.status(201).json(await createDemoAccount(db, req, res));
  });

  r.post("/auth/logout", clientHeader, async (req, res) => {
    await logout(db, req, res);
    res.json({ ok: true });
  });

  r.post("/auth/accept-invite", clientHeader, async (req, res) => {
    const b = z.object({ token: z.string().min(10), name: z.string().min(1).max(100), password }).parse(req.body);
    await acceptInvite(db, req, res, b);
    res.json({ ok: true });
  });

  r.get("/me", viewer, async (req, res) => {
    const u = req.user!;
    const x = (await db.query<{ totp_enabled: boolean; is_demo: boolean; plan: string }>("select usr.totp_enabled, o.is_demo, o.plan from users usr, organizations o where usr.id = $1 and o.id = $2", [u.userId, u.orgId])).rows[0]!;
    res.json({ user: { id: u.userId, email: u.email, name: u.name, role: u.role, twoFactor: x.totp_enabled }, org: { id: u.orgId, name: u.orgName, plan: x.plan, demo: x.is_demo } });
  });

  r.post("/me/2fa/setup", viewer, async (req, res) => {
    res.json(await startTotpSetup(db, req.user!.userId, req.user!.email));
  });
  r.post("/me/2fa/enable", viewer, async (req, res) => {
    await confirmTotp(db, req.user!.orgId, req.user!.userId, z.object({ code: z.string().min(6).max(8) }).parse(req.body).code);
    res.json({ ok: true });
  });
  r.post("/me/2fa/disable", viewer, async (req, res) => {
    await disableTotp(db, req.user!.orgId, req.user!.userId, z.object({ code: z.string().min(6).max(8) }).parse(req.body).code);
    res.json({ ok: true });
  });

  // ---- overview
  r.get("/overview", viewer, async (req, res) => {
    const org = req.user!.orgId;
    const [totals, series, recent] = await Promise.all([
      db.query(
        `select
           (select count(*) from events where org_id = $1) as events,
           (select count(*) from event_seats es join events e on e.id = es.event_id where e.org_id = $1 and es.status = 'sold') as seats_sold,
           (select count(*) from holds h join events e on e.id = h.event_id where e.org_id = $1 and h.status = 'active' and h.expires_at > now()) as active_holds,
           (select coalesce(sum(p.price_cents), 0)
              from bookings b join events e on e.id = b.event_id
              cross join lateral unnest(b.seat_ids) as s(seat_id)
              join event_seats es on es.event_id = b.event_id and es.seat_id = s.seat_id
              join event_sections p on p.event_id = b.event_id and p.section_id = es.section_id
             where e.org_id = $1) as revenue_cents`,
        [org],
      ),
      db.query(
        `select to_char(d, 'YYYY-MM-DD') as day, coalesce(sum(cardinality(b.seat_ids)), 0) as seats
           from generate_series(current_date - 13, current_date, interval '1 day') d
           left join bookings b on b.created_at::date = d::date and b.event_id in (select id from events where org_id = $1)
          group by d order by d`,
        [org],
      ),
      db.query(
        `select b.id, b.created_at, cardinality(b.seat_ids) as seats, e.name as event
           from bookings b join events e on e.id = b.event_id where e.org_id = $1 order by b.created_at desc limit 6`,
        [org],
      ),
    ]);
    const setup = (
      await db.query(
        `select (select count(*) > 0 from events where org_id = $1) as event,
                (select count(*) > 0 from api_keys where org_id = $1 and kind = 'public' and last_used_at is not null) as embed,
                (select count(*) > 0 from webhook_endpoints where org_id = $1) as webhook,
                (select count(*) > 1 from memberships where org_id = $1) as teammate,
                (select count(*) > 0 from bookings b join events e on e.id = b.event_id where e.org_id = $1) as booking`,
        [org],
      )
    ).rows[0];
    res.json({ totals: totals.rows[0], series: series.rows, recent: recent.rows, setup });
  });

  // ---- events & venues
  r.get("/events", viewer, async (req, res) => {
    const { rows } = await db.query(
      `select e.id, e.name, e.starts_at, v.name as venue,
              count(es.*) as seats,
              count(es.*) filter (where es.status = 'sold') as sold,
              count(es.*) filter (where es.status = 'held') as held
         from events e join venues v on v.id = e.venue_id
         left join event_seats es on es.event_id = e.id
        where e.org_id = $1
        group by e.id, v.name order by e.starts_at desc`,
      [req.user!.orgId],
    );
    res.json({ data: rows });
  });

  r.post("/events", admin, async (req, res) => {
    const u = req.user!;
    const b = z
      .object({
        name: z.string().min(1).max(160),
        startsAt: z.string().datetime({ offset: true }),
        venueId: uuid.optional(),
        venueName: z.string().min(1).max(120).optional(),
        holdSeconds: z.number().int().min(60).max(3600).optional(),
        maxSeats: z.number().int().min(1).max(20).optional(),
      })
      .parse(req.body);
    const venueId = b.venueId ?? (await createArenaVenue(db, u.orgId, b.venueName ?? "Main Arena")).id;
    const ev = await createEvent(db, u.orgId, { venueId, name: b.name, startsAt: b.startsAt, holdSeconds: b.holdSeconds, maxSeats: b.maxSeats });
    await audit(db, u.orgId, userActor(u), "event.created", b.name, { eventId: ev.id }, req.ip);
    res.status(201).json(ev);
  });

  r.get("/events/:id", viewer, async (req, res) => {
    const id = uuid.parse(req.params.id);
    const org = req.user!.orgId;
    const ev = (
      await db.query("select e.id, e.name, e.starts_at, e.hold_seconds, e.max_seats, v.name as venue from events e join venues v on v.id = e.venue_id where e.id = $1 and e.org_id = $2", [id, org])
    ).rows[0];
    if (!ev) throw notFound("Event");
    const sections = (
      await db.query(
        `select p.section_id, p.price_cents,
                count(es.*) as seats,
                count(es.*) filter (where es.status = 'sold') as sold,
                count(es.*) filter (where es.status = 'held') as held
           from event_sections p left join event_seats es on es.event_id = p.event_id and es.section_id = p.section_id
          where p.event_id = $1 group by p.section_id, p.price_cents order by p.section_id`,
        [id],
      )
    ).rows;
    // A public test key so the dashboard can show the live widget for this event.
    const pk = (await db.query<{ id: string }>("select id from api_keys where org_id = $1 and kind = 'public' and revoked_at is null order by created_at limit 1", [org])).rows[0];
    res.json({ event: ev, sections, hasPublicKey: !!pk });
  });

  // A throwaway public test key so the dashboard can show the live widget. Each call replaces the last one.
  r.post("/events/:id/preview", developer, async (req, res) => {
    const u = req.user!;
    const id = uuid.parse(req.params.id);
    if (!(await db.query("select 1 from events where id = $1 and org_id = $2", [id, u.orgId])).rowCount) throw notFound("Event");
    await db.query("update api_keys set revoked_at = now() where org_id = $1 and label = 'Dashboard preview' and revoked_at is null", [u.orgId]);
    res.json({ key: await createApiKey(db, u.orgId, "public", "test", "Dashboard preview") });
  });

  r.patch("/events/:id/prices", admin, async (req, res) => {
    const u = req.user!;
    const id = uuid.parse(req.params.id);
    const b = z.object({ prices: z.record(z.string(), z.number().int().min(0).max(10_000_000)) }).parse(req.body);
    const ok = (await db.query("select 1 from events where id = $1 and org_id = $2", [id, u.orgId])).rowCount;
    if (!ok) throw notFound("Event");
    const ids = Object.keys(b.prices);
    await db.query(
      `update event_sections p set price_cents = v.price from unnest($2::text[], $3::int[]) as v(section_id, price)
        where p.event_id = $1 and p.section_id = v.section_id`,
      [id, ids, ids.map((k) => b.prices[k]!)],
    );
    await audit(db, u.orgId, userActor(u), "event.prices_updated", id, { sections: ids.length }, req.ip);
    res.json({ ok: true });
  });

  r.get("/venues", viewer, async (req, res) => {
    const { rows } = await db.query(
      "select v.id, v.name, v.source, v.created_at, (select count(*) from venue_seats s where s.venue_id = v.id) as seats, (select jsonb_array_length(v.layout->'sections')) as sections from venues v where v.org_id = $1 order by v.created_at desc",
      [req.user!.orgId],
    );
    res.json({ data: rows });
  });

  const tier = z.object({ sections: z.number().int(), rows: z.number().int(), minPrice: z.number().min(0).max(100000), maxPrice: z.number().min(0).max(100000) });
  const arenaOptions = z.object({ floor: z.enum(["court", "stage", "pitch", "open"]).optional(), courtside: z.object({ price: z.number().min(0).max(100000) }).nullable().optional(), lower: tier.nullable().optional(), upper: tier.nullable().optional() });
  const summarize = (name: string, options: ArenaOptions) => {
    const v = generateArena(name, options);
    return { sections: v.sections.length, seats: v.sections.reduce((n, x) => n + x.seats.length, 0) };
  };

  r.post("/venues/preview", admin, async (req, res) => {
    const b = z.object({ name: z.string().min(1).max(120), options: arenaOptions }).parse(req.body);
    try {
      res.json(summarize(b.name, b.options));
    } catch (e) {
      throw new ApiError(422, "bad_venue", (e as Error).message);
    }
  });

  r.post("/venues", admin, async (req, res) => {
    const u = req.user!;
    const b = z.object({ name: z.string().min(1).max(120), options: arenaOptions.optional(), source: z.enum(["template", "ai"]).default("template") }).parse(req.body);
    const plan = planById((await db.query<{ plan: string }>("select plan from organizations where id = $1", [u.orgId])).rows[0]!.plan);
    const count = (await db.query<{ n: number }>("select count(*) as n from venues where org_id = $1", [u.orgId])).rows[0]!.n;
    if (plan.venues !== null && count >= plan.venues) throw new ApiError(402, "plan_limit", `The ${plan.name} plan includes ${plan.venues} venues. Upgrade to add more.`);
    let v;
    try {
      v = await createArenaVenue(db, u.orgId, b.name, b.options, b.source);
    } catch (e) {
      if (e instanceof ApiError) throw e;
      throw new ApiError(422, "bad_venue", (e as Error).message);
    }
    await audit(db, u.orgId, userActor(u), "venue.created", b.name, { seats: v.seats, source: b.source }, req.ip);
    res.status(201).json(v);
  });

  // AI import. Returns a preview; nothing is saved until the user confirms with POST /venues.
  const aiHits = new Map<string, number[]>();
  r.post("/venues/import", admin, async (req, res) => {
    const u = req.user!;
    const recent = (aiHits.get(u.orgId) ?? []).filter((t) => Date.now() - t < 3_600_000);
    if (recent.length >= 20) throw new ApiError(429, "rate_limited", "20 imports an hour is the limit. Try again later.");
    aiHits.set(u.orgId, [...recent, Date.now()]);
    const b = z
      .object({
        description: z.string().max(4000).optional(),
        image: z.object({ mediaType: z.enum(["image/png", "image/jpeg", "image/webp"]), data: z.string().max(5_500_000) }).optional(),
      })
      .refine((v) => v.description?.trim() || v.image, "Describe the venue or attach a seating chart")
      .parse(req.body);
    const out = await importVenue(b);
    res.json({ ...out, ...summarize(out.name, out.options) });
  });

  // ---- bookings
  r.get("/bookings", viewer, async (req, res) => {
    const q = z.object({ eventId: uuid.optional(), limit: page, before: z.string().datetime().optional() }).parse(req.query);
    const { rows } = await db.query(
      `select b.id, b.created_at, b.seat_ids, b.external_ref, e.id as event_id, e.name as event
         from bookings b join events e on e.id = b.event_id
        where e.org_id = $1 and ($2::uuid is null or e.id = $2) and ($3::timestamptz is null or b.created_at < $3)
        order by b.created_at desc limit $4`,
      [req.user!.orgId, q.eventId ?? null, q.before ?? null, q.limit],
    );
    res.json({ data: rows, next: rows.length === q.limit ? rows.at(-1)!.created_at : null });
  });

  // ---- developers: keys
  r.get("/keys", developer, async (req, res) => {
    const { rows } = await db.query(
      "select id, kind, mode, prefix, label, created_at, last_used_at, revoked_at from api_keys where org_id = $1 order by revoked_at nulls first, created_at desc",
      [req.user!.orgId],
    );
    res.json({ data: rows });
  });

  r.post("/keys", admin, async (req, res) => {
    const u = req.user!;
    const b = z.object({ kind: z.enum(["public", "secret"]), mode: z.enum(["test", "live"]), label: z.string().max(60).optional() }).parse(req.body);
    if (b.mode === "live" && !atLeast(u.role, "owner")) throw new ApiError(403, "forbidden", "Only the owner can create live keys");
    if (b.mode === "live") {
      const plan = planById((await db.query<{ plan: string }>("select plan from organizations where id = $1", [u.orgId])).rows[0]!.plan);
      if (!plan.live) throw new ApiError(402, "plan_limit", "Live keys need the Growth plan. Upgrade in Billing.");
    }
    const key = await createApiKey(db, u.orgId, b.kind, b.mode, b.label);
    await audit(db, u.orgId, userActor(u), "api_key.created", key.slice(0, 14), { kind: b.kind, mode: b.mode }, req.ip);
    res.status(201).json({ key });
  });

  r.delete("/keys/:id", admin, async (req, res) => {
    const u = req.user!;
    const row = (
      await db.query<{ prefix: string }>("update api_keys set revoked_at = now() where id = $1 and org_id = $2 and revoked_at is null returning prefix", [uuid.parse(req.params.id), u.orgId])
    ).rows[0];
    if (!row) throw notFound("Key");
    await audit(db, u.orgId, userActor(u), "api_key.revoked", row.prefix, {}, req.ip);
    res.json({ ok: true });
  });

  // ---- developers: webhooks
  r.get("/webhooks", developer, async (req, res) => {
    const { rows } = await db.query(
      `select w.id, w.url, w.events, w.created_at,
              count(d.*) filter (where d.delivered_at is not null and d.created_at > now() - interval '7 days') as ok_7d,
              count(d.*) filter (where d.delivered_at is null and d.attempts > 0 and d.created_at > now() - interval '7 days') as failing_7d
         from webhook_endpoints w left join webhook_deliveries d on d.endpoint_id = w.id
        where w.org_id = $1 group by w.id order by w.created_at`,
      [req.user!.orgId],
    );
    res.json({ data: rows });
  });

  r.post("/webhooks", developer, async (req, res) => {
    const u = req.user!;
    const b = z.object({ url: z.string().url().startsWith("https://", "Use an https:// URL").or(z.string().url().startsWith("http://localhost")), events: z.array(z.enum(WEBHOOK_EVENTS)).min(1) }).parse(req.body);
    const secret = newWebhookSecret();
    const row = (await db.query<{ id: string }>("insert into webhook_endpoints (org_id, url, secret, events) values ($1, $2, $3, $4) returning id", [u.orgId, b.url, secret, b.events])).rows[0]!;
    await audit(db, u.orgId, userActor(u), "webhook.created", b.url, { events: b.events }, req.ip);
    res.status(201).json({ id: row.id, secret });
  });

  r.delete("/webhooks/:id", developer, async (req, res) => {
    const u = req.user!;
    const row = (await db.query<{ url: string }>("delete from webhook_endpoints where id = $1 and org_id = $2 returning url", [uuid.parse(req.params.id), u.orgId])).rows[0];
    if (!row) throw notFound("Webhook");
    await audit(db, u.orgId, userActor(u), "webhook.deleted", row.url, {}, req.ip);
    res.json({ ok: true });
  });

  r.get("/webhooks/:id/deliveries", developer, async (req, res) => {
    const { rows } = await db.query(
      `select d.id, d.event_type, d.attempts, d.delivered_at, d.last_error, d.next_attempt_at, d.created_at
         from webhook_deliveries d join webhook_endpoints w on w.id = d.endpoint_id
        where w.id = $1 and w.org_id = $2 order by d.created_at desc limit 50`,
      [uuid.parse(req.params.id), req.user!.orgId],
    );
    res.json({ data: rows });
  });

  r.post("/webhooks/deliveries/:id/retry", developer, async (req, res) => {
    const n = (
      await db.query(
        `update webhook_deliveries d set attempts = 0, next_attempt_at = now(), delivered_at = null
           from webhook_endpoints w where w.id = d.endpoint_id and d.id = $1 and w.org_id = $2`,
        [uuid.parse(req.params.id), req.user!.orgId],
      )
    ).rowCount;
    if (!n) throw notFound("Delivery");
    res.json({ ok: true });
  });

  // ---- team
  r.get("/team", viewer, async (req, res) => {
    const org = req.user!.orgId;
    const [members, invites] = await Promise.all([
      db.query("select u.id, u.name, u.email, m.role, m.created_at from memberships m join users u on u.id = m.user_id where m.org_id = $1 order by m.created_at", [org]),
      db.query("select id, email, role, created_at, expires_at from invites where org_id = $1 and accepted_at is null and expires_at > now() order by created_at desc", [org]),
    ]);
    res.json({ members: members.rows, invites: invites.rows });
  });

  r.post("/team/invites", admin, async (req, res) => {
    const b = z.object({ email: z.string().email(), role: z.enum(["admin", "developer", "viewer"]) }).parse(req.body);
    const token = await createInvite(db, req.user!, b.email, b.role);
    res.status(201).json({ token });
  });

  r.patch("/team/:userId", owner, async (req, res) => {
    const u = req.user!;
    const userId = uuid.parse(req.params.userId);
    const b = z.object({ role: z.enum(["admin", "developer", "viewer"]) }).parse(req.body);
    if (userId === u.userId) throw new ApiError(422, "own_role", "You can't change your own role");
    const n = (await db.query("update memberships set role = $3 where org_id = $1 and user_id = $2 and role <> 'owner'", [u.orgId, userId, b.role])).rowCount;
    if (!n) throw notFound("Member");
    await audit(db, u.orgId, userActor(u), "member.role_changed", userId, { role: b.role }, req.ip);
    res.json({ ok: true });
  });

  r.delete("/team/:userId", admin, async (req, res) => {
    const u = req.user!;
    const userId = uuid.parse(req.params.userId);
    if (userId === u.userId) throw new ApiError(422, "self", "You can't remove yourself");
    const row = (await db.query<{ role: string }>("delete from memberships where org_id = $1 and user_id = $2 and role <> 'owner' returning role", [u.orgId, userId])).rows[0];
    if (!row) throw notFound("Member");
    await db.query("delete from sessions where user_id = $1 and org_id = $2", [userId, u.orgId]);
    await audit(db, u.orgId, userActor(u), "member.removed", userId, {}, req.ip);
    res.json({ ok: true });
  });

  // ---- audit & usage
  r.get("/audit", admin, async (req, res) => {
    const q = z.object({ limit: page, before: z.coerce.number().int().optional() }).parse(req.query);
    const { rows } = await db.query(
      `select id, actor_type, actor_label, action, target, meta, ip, created_at from audit_logs
        where org_id = $1 and ($2::bigint is null or id < $2) order by id desc limit $3`,
      [req.user!.orgId, q.before ?? null, q.limit],
    );
    res.json({ data: rows, next: rows.length === q.limit ? rows.at(-1)!.id : null });
  });

  r.get("/usage", viewer, async (req, res) => {
    // Billing basis: seats booked through Stalla this calendar month.
    const row = (
      await db.query(
        `select coalesce(sum(cardinality(b.seat_ids)), 0) as seats, count(*) as bookings
           from bookings b join events e on e.id = b.event_id
          where e.org_id = $1 and b.created_at >= date_trunc('month', now())`,
        [req.user!.orgId],
      )
    ).rows[0];
    const plan = (await db.query<{ plan: string }>("select plan from organizations where id = $1", [req.user!.orgId])).rows[0]?.plan;
    res.json({ month: new Date().toISOString().slice(0, 7), plan, ...row });
  });

  // ---- billing
  r.get("/billing", viewer, async (req, res) => {
    const org = req.user!.orgId;
    const o = (await db.query<{ plan: string; plan_requested: string | null }>("select plan, plan_requested from organizations where id = $1", [org])).rows[0]!;
    const [seats, venues, members] = await Promise.all([
      db.query<{ n: number }>("select coalesce(sum(cardinality(b.seat_ids)), 0) as n from bookings b join events e on e.id = b.event_id where e.org_id = $1 and b.created_at >= date_trunc('month', now())", [org]),
      db.query<{ n: number }>("select count(*) as n from venues where org_id = $1", [org]),
      db.query<{ n: number }>("select count(*) as n from memberships where org_id = $1", [org]),
    ]);
    res.json({ plan: planById(o.plan), requested: o.plan_requested, plans: PLANS, payments: !!config.paystackKey, usage: { seats: seats.rows[0]!.n, venues: venues.rows[0]!.n, members: members.rows[0]!.n } });
  });

  r.post("/billing/checkout", owner, async (req, res) => {
    const u = req.user!;
    const b = z.object({ plan: z.enum(["growth", "enterprise"]) }).parse(req.body);
    if (b.plan === "growth" && config.paystackKey) {
      const plan = planById("growth");
      const out = await fetch("https://api.paystack.co/transaction/initialize", {
        method: "POST",
        headers: { authorization: `Bearer ${config.paystackKey}`, "content-type": "application/json" },
        body: JSON.stringify({ email: u.email, amount: Math.round((plan.priceUsd ?? 0) * 100), currency: process.env.PAYSTACK_CURRENCY ?? "USD", callback_url: `${config.dashboardUrl}/billing`, metadata: { orgId: u.orgId, plan: "growth" } }),
      });
      const j = (await out.json()) as { status?: boolean; data?: { authorization_url?: string } };
      if (!out.ok || !j.data?.authorization_url) throw new ApiError(502, "payment_failed", "Couldn't start checkout. Try again in a moment.");
      res.json({ mode: "pay", url: j.data.authorization_url });
      return;
    }
    // No payment provider yet (or enterprise): record the request and tell the team.
    await db.query("update organizations set plan_requested = $2 where id = $1", [u.orgId, b.plan]);
    await audit(db, u.orgId, userActor(u), "billing.plan_requested", b.plan, {}, req.ip);
    await sendMail(process.env.SALES_EMAIL ?? "hello@askpinda.com", `Plan request: ${b.plan} (${u.orgName})`, `${u.name} <${u.email}> asked for the ${b.plan} plan on ${u.orgName} (${u.orgId}).`);
    res.json({ mode: "request" });
  });

  return r;
}
