import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";
import { generateArena, initialSoldSeats } from "@stalla/core";
import { audit, hashPassword, sha, startSession } from "./accounts";
import { createApiKey } from "./auth";
import { config } from "./config";
import { tx, type Db } from "./db/pool";
import { ApiError } from "./errors";
import { sendMail } from "./mail";
import { newTotpSecret, otpauthUrl, verifyTotp } from "./totp";
import { createArenaVenue, createEvent } from "./venues";

// ---- password reset

/** Always behaves the same whether or not the email exists, so it can't be used to find accounts. */
export async function requestPasswordReset(db: Db, email: string): Promise<{ devLink?: string }> {
  const u = (await db.query<{ id: string }>("select id from users where email = $1", [email.trim().toLowerCase()])).rows[0];
  if (!u) return {};
  const token = randomBytes(32).toString("base64url");
  await db.query("delete from password_resets where user_id = $1 and used_at is null", [u.id]);
  await db.query("insert into password_resets (user_id, token_hash, expires_at) values ($1, $2, now() + interval '1 hour')", [u.id, sha(token)]);
  const link = `${config.dashboardUrl}/reset/${token}`;
  await sendMail(email, "Reset your Stalla password", `Someone asked to reset the password for this account.\n\nOpen this link within an hour to choose a new one:\n${link}\n\nIf this wasn't you, ignore this email. Nothing changes until the link is used.`);
  return config.exposeDevLinks ? { devLink: link } : {};
}

export async function resetPassword(db: Db, token: string, password: string) {
  await tx(db, async (c) => {
    const row = (
      await c.query<{ id: string; user_id: string }>("select id, user_id from password_resets where token_hash = $1 and used_at is null and expires_at > now() for update", [sha(token)])
    ).rows[0];
    if (!row) throw new ApiError(410, "reset_invalid", "This reset link has expired or was already used");
    await c.query("update users set password_hash = $2 where id = $1", [row.user_id, await hashPassword(password)]);
    await c.query("update password_resets set used_at = now() where id = $1", [row.id]);
    // Anyone holding an old session is signed out.
    await c.query("delete from sessions where user_id = $1", [row.user_id]);
    const m = (await c.query<{ org_id: string }>("select org_id from memberships where user_id = $1 limit 1", [row.user_id])).rows[0];
    if (m) await audit(c, m.org_id, { type: "user", id: row.user_id }, "user.password_reset");
  });
}

// ---- two-factor sign-in

export async function completeTwoFactor(db: Db, req: Request, res: Response, challenge: string, code: string) {
  const row = (
    await db.query<{ id: string; user_id: string; org_id: string; attempts: number; totp_secret: string; email: string }>(
      `select c.id, c.user_id, c.org_id, c.attempts, u.totp_secret, u.email
         from login_challenges c join users u on u.id = c.user_id
        where c.token_hash = $1 and c.expires_at > now()`,
      [sha(challenge)],
    )
  ).rows[0];
  if (!row || row.attempts >= 5) throw new ApiError(401, "challenge_invalid", "That sign-in expired. Start again.");
  if (!verifyTotp(row.totp_secret, code)) {
    await db.query("update login_challenges set attempts = attempts + 1 where id = $1", [row.id]);
    throw new ApiError(401, "bad_code", "That code isn't right");
  }
  await db.query("delete from login_challenges where id = $1", [row.id]);
  await startSession(db, req, res, row.user_id, row.org_id);
  await audit(db, row.org_id, { type: "user", id: row.user_id, label: row.email }, "user.login", undefined, { twoFactor: true }, req.ip);
}

export async function startTotpSetup(db: Db, userId: string, email: string) {
  const secret = newTotpSecret();
  await db.query("update users set totp_secret = $2, totp_enabled = false where id = $1", [userId, secret]);
  return { secret, otpauth: otpauthUrl(secret, email) };
}

export async function confirmTotp(db: Db, orgId: string, userId: string, code: string) {
  const u = (await db.query<{ totp_secret: string | null }>("select totp_secret from users where id = $1", [userId])).rows[0];
  if (!u?.totp_secret || !verifyTotp(u.totp_secret, code)) throw new ApiError(422, "bad_code", "That code isn't right");
  await db.query("update users set totp_enabled = true where id = $1", [userId]);
  await audit(db, orgId, { type: "user", id: userId }, "user.2fa_enabled");
}

export async function disableTotp(db: Db, orgId: string, userId: string, code: string) {
  const u = (await db.query<{ totp_secret: string | null; totp_enabled: boolean }>("select totp_secret, totp_enabled from users where id = $1", [userId])).rows[0];
  if (!u?.totp_enabled || !u.totp_secret || !verifyTotp(u.totp_secret, code)) throw new ApiError(422, "bad_code", "That code isn't right");
  await db.query("update users set totp_enabled = false, totp_secret = null where id = $1", [userId]);
  await audit(db, orgId, { type: "user", id: userId }, "user.2fa_disabled");
}

// ---- one-click demo account

/**
 * Makes a throwaway organisation with a venue, two events, sold seats and two weeks
 * of bookings, so the dashboard is worth looking at on the first click.
 */
export async function createDemoAccount(db: Db, req: Request, res: Response) {
  const id = randomBytes(5).toString("hex");
  const email = `demo-${id}@demo.stalla.dev`;
  const hash = await hashPassword(randomBytes(18).toString("base64url"));
  const { orgId, userId } = await tx(db, async (c) => {
    const user = (await c.query<{ id: string }>("insert into users (email, name, password_hash) values ($1, 'Demo visitor', $2) returning id", [email, hash])).rows[0]!;
    const org = (await c.query<{ id: string }>("insert into organizations (name, is_demo) values ('Demo Arena Co', true) returning id")).rows[0]!;
    await c.query("insert into memberships (org_id, user_id, role) values ($1, $2, 'owner')", [org.id, user.id]);
    await createApiKey(c, org.id, "public", "test");
    await createApiKey(c, org.id, "secret", "test");
    await audit(c, org.id, { type: "user", id: user.id, label: email }, "org.created", "Demo Arena Co", { demo: true }, req.ip);
    return { orgId: org.id, userId: user.id };
  });
  const venue = await createArenaVenue(db, orgId, "Kestrel Arena");
  const arena = generateArena();
  const sold = [...initialSoldSeats(arena)];
  const day = 864e5;
  const events = [
    { name: "Kestrel Hawks vs Ashford Owls", at: 12 },
    { name: "Midnight Orchestra: Live", at: 31 },
  ];
  for (const [i, e] of events.entries()) {
    const ev = await createEvent(db, orgId, { venueId: venue.id, name: e.name, startsAt: new Date(Date.now() + e.at * day).toISOString() });
    const take = i === 0 ? sold : sold.filter((_, k) => k % 3 === 0);
    await db.query("update event_seats set status = 'sold' where event_id = $1 and seat_id = any($2::text[])", [ev.id, take]);
    // Bookings spread over the last 14 days, so the overview chart has a shape.
    let cursor = 0;
    for (let d = 13; d >= 0; d--) {
      const parties = 1 + ((d * 7 + i * 3) % 4);
      for (let p = 0; p < parties && cursor < take.length - 4; p++) {
        const n = 1 + ((p + d) % 4);
        const seatIds = take.slice(cursor, cursor + n);
        cursor += n;
        const when = new Date(Date.now() - d * day - p * 3_600_000);
        const hold = (await db.query<{ id: string }>("insert into holds (event_id, session_id, seat_ids, status, expires_at, created_at) values ($1, $2, $3, 'confirmed', $4, $4) returning id", [ev.id, `demo-${d}-${p}`, seatIds, when])).rows[0]!;
        await db.query("insert into bookings (hold_id, event_id, seat_ids, external_ref, created_at) values ($1, $2, $3, $4, $5)", [hold.id, ev.id, seatIds, `ORD-${1000 + cursor}`, when]);
      }
    }
  }
  await startSession(db, req, res, userId, orgId);
  return { orgId };
}

/** Deletes demo organisations older than a day. Called by the sweeper. */
export async function purgeDemoAccounts(db: Db) {
  const gone = await db.query<{ id: string }>("delete from organizations where is_demo and created_at < now() - interval '1 day' returning id");
  await db.query("delete from users where email like 'demo-%@demo.stalla.dev' and not exists (select 1 from memberships m where m.user_id = users.id)");
  return gone.rowCount ?? 0;
}

// ---- billing

/** Paystack signs the raw body with your secret key (HMAC-SHA512, x-paystack-signature). */
export function paystackSignatureOk(rawBody: string, signature: string | undefined) {
  if (!config.paystackKey || !signature) return false;
  const want = Buffer.from(createHmac("sha512", config.paystackKey).update(rawBody).digest("hex"));
  const got = Buffer.from(signature);
  return want.length === got.length && timingSafeEqual(want, got);
}
