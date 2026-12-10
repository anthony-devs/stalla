import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { Request, RequestHandler, Response } from "express";
import { createApiKey } from "./auth";
import { config } from "./config";
import { tx, type Db, type Tx } from "./db/pool";
import { ApiError } from "./errors";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, opts: object) => Promise<Buffer>;
const SCRYPT = { N: 16384, r: 8, p: 1 };
const SESSION_DAYS = 14;
export const COOKIE = "stalla_session";

export type Role = "owner" | "admin" | "developer" | "viewer";
const RANK: Record<Role, number> = { viewer: 0, developer: 1, admin: 2, owner: 3 };

export interface SessionUser {
  sessionId: string;
  userId: string;
  orgId: string;
  email: string;
  name: string;
  role: Role;
  orgName: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: SessionUser;
    }
  }
}

export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  const key = await scrypt(pw, salt, 64, SCRYPT);
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(pw: string, stored: string) {
  const [, salt, key] = stored.split("$");
  if (!salt || !key) return false;
  const test = await scrypt(pw, Buffer.from(salt, "base64"), 64, SCRYPT);
  const expected = Buffer.from(key, "base64");
  return expected.length === test.length && timingSafeEqual(expected, test);
}

export const sha = (s: string) => createHash("sha256").update(s).digest("hex");

/** Writes an entry to the org's audit trail. Pass the transaction when there is one. */
export async function audit(
  c: Db | Tx,
  orgId: string,
  actor: { type: "user" | "api_key" | "system"; id?: string; label?: string },
  action: string,
  target?: string,
  meta: Record<string, unknown> = {},
  ip?: string,
) {
  await c.query(
    "insert into audit_logs (org_id, actor_type, actor_id, actor_label, action, target, meta, ip) values ($1, $2, $3, $4, $5, $6, $7, $8)",
    [orgId, actor.type, actor.id ?? null, actor.label ?? null, action, target ?? null, meta, ip ?? null],
  );
}

export const userActor = (u: SessionUser) => ({ type: "user" as const, id: u.userId, label: u.email });

export async function startSession(c: Db | Tx, req: Request, res: Response, userId: string, orgId: string) {
  const token = randomBytes(32).toString("base64url");
  await c.query(
    "insert into sessions (user_id, org_id, token_hash, expires_at, user_agent, ip) values ($1, $2, $3, now() + make_interval(days => $4), $5, $6)",
    [userId, orgId, sha(token), SESSION_DAYS, String(req.headers["user-agent"] ?? "").slice(0, 300), req.ip ?? null],
  );
  res.cookie(COOKIE, token, {
    httpOnly: true,
    secure: config.cookieSecure || config.cookieSameSite === "none",
    sameSite: config.cookieSameSite,
    domain: config.cookieDomain || undefined,
    maxAge: SESSION_DAYS * 864e5,
    path: "/",
  });
}

export async function signup(db: Db, req: Request, res: Response, input: { name: string; email: string; password: string; orgName: string }) {
  const email = input.email.trim().toLowerCase();
  const hash = await hashPassword(input.password);
  return tx(db, async (c) => {
    const exists = (await c.query("select 1 from users where email = $1", [email])).rowCount;
    if (exists) throw new ApiError(409, "email_taken", "An account with this email already exists");
    const user = (await c.query<{ id: string }>("insert into users (email, name, password_hash) values ($1, $2, $3) returning id", [email, input.name, hash])).rows[0]!;
    const org = (await c.query<{ id: string }>("insert into organizations (name) values ($1) returning id", [input.orgName])).rows[0]!;
    await c.query("insert into memberships (org_id, user_id, role) values ($1, $2, 'owner')", [org.id, user.id]);
    // Every new org starts with a test key pair so they can try the API in minutes.
    const pk = await createApiKey(c, org.id, "public", "test");
    const sk = await createApiKey(c, org.id, "secret", "test");
    await audit(c, org.id, { type: "user", id: user.id, label: email }, "org.created", input.orgName, {}, req.ip);
    await startSession(c, req, res, user.id, org.id);
    return { userId: user.id, orgId: org.id, keys: { publicKey: pk, secretKey: sk } };
  });
}

export async function login(db: Db, req: Request, res: Response, email: string, password: string): Promise<{ twoFactor: true; challenge: string } | { twoFactor: false }> {
  const u = (
    await db.query<{ id: string; password_hash: string; totp_enabled: boolean }>("select id, password_hash, totp_enabled from users where email = $1", [email.trim().toLowerCase()])
  ).rows[0];
  // Same error and similar timing whether the email exists or not.
  const ok = u ? await verifyPassword(password, u.password_hash) : await verifyPassword(password, "scrypt$AAAAAAAAAAAAAAAAAAAAAA==$AAAA").then(() => false);
  if (!u || !ok) throw new ApiError(401, "bad_credentials", "Email or password is wrong");
  const m = (await db.query<{ org_id: string }>("select org_id from memberships where user_id = $1 order by created_at limit 1", [u.id])).rows[0];
  if (!m) throw new ApiError(403, "no_org", "This account isn't part of any organisation");
  if (u.totp_enabled) {
    const challenge = randomBytes(24).toString("base64url");
    await db.query("insert into login_challenges (user_id, org_id, token_hash, expires_at) values ($1, $2, $3, now() + interval '5 minutes')", [u.id, m.org_id, sha(challenge)]);
    return { twoFactor: true, challenge };
  }
  await startSession(db, req, res, u.id, m.org_id);
  await audit(db, m.org_id, { type: "user", id: u.id, label: email }, "user.login", undefined, {}, req.ip);
  return { twoFactor: false };
}

export async function logout(db: Db, req: Request, res: Response) {
  const token = readCookie(req, COOKIE);
  if (token) await db.query("delete from sessions where token_hash = $1", [sha(token)]);
  res.clearCookie(COOKIE, { domain: config.cookieDomain || undefined, path: "/", sameSite: config.cookieSameSite, secure: config.cookieSecure || config.cookieSameSite === "none" });
}

export function readCookie(req: Request, name: string): string | undefined {
  const raw = req.headers.cookie;
  if (!raw) return undefined;
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return undefined;
}

/**
 * Dashboard auth. Needs the session cookie, and on writes a custom header that a
 * cross-site form can't send, so a malicious page can't act with the user's cookie.
 */
export function requireUser(db: Db, minRole: Role = "viewer"): RequestHandler {
  return async (req, _res, next) => {
    const token = readCookie(req, COOKIE);
    if (!token) throw new ApiError(401, "unauthorized", "Please sign in");
    if (req.method !== "GET" && req.headers["x-stalla-client"] !== "dashboard") {
      throw new ApiError(403, "csrf", "Missing client header");
    }
    const row = (
      await db.query<{ session_id: string; user_id: string; org_id: string; email: string; name: string; role: Role; org_name: string }>(
        `select s.id as session_id, u.id as user_id, s.org_id, u.email, u.name, m.role, o.name as org_name
           from sessions s
           join users u on u.id = s.user_id
           join memberships m on m.user_id = u.id and m.org_id = s.org_id
           join organizations o on o.id = s.org_id
          where s.token_hash = $1 and s.expires_at > now()`,
        [sha(token)],
      )
    ).rows[0];
    if (!row) throw new ApiError(401, "unauthorized", "Your session has ended, please sign in again");
    if (RANK[row.role] < RANK[minRole]) throw new ApiError(403, "forbidden", `This needs the ${minRole} role or higher`);
    req.user = {
      sessionId: row.session_id,
      userId: row.user_id,
      orgId: row.org_id,
      email: row.email,
      name: row.name,
      role: row.role,
      orgName: row.org_name,
    };
    next();
  };
}

export const atLeast = (role: Role, need: Role) => RANK[role] >= RANK[need];

/** Creates a one-time invite link. Email sending plugs in here later (e.g. Resend). */
export async function createInvite(db: Db, user: SessionUser, email: string, role: Exclude<Role, "owner">) {
  const token = randomBytes(24).toString("base64url");
  await db.query(
    "insert into invites (org_id, email, role, token_hash, invited_by, expires_at) values ($1, $2, $3, $4, $5, now() + interval '7 days')",
    [user.orgId, email.trim().toLowerCase(), role, sha(token), user.userId],
  );
  await audit(db, user.orgId, userActor(user), "member.invited", email, { role });
  return token;
}

export async function acceptInvite(db: Db, req: Request, res: Response, input: { token: string; name: string; password: string }) {
  return tx(db, async (c) => {
    const inv = (
      await c.query<{ id: string; org_id: string; email: string; role: Role }>(
        "select id, org_id, email, role from invites where token_hash = $1 and accepted_at is null and expires_at > now() for update",
        [sha(input.token)],
      )
    ).rows[0];
    if (!inv) throw new ApiError(410, "invite_invalid", "This invite link has expired or was already used");
    let user = (await c.query<{ id: string }>("select id from users where email = $1", [inv.email])).rows[0];
    if (!user) {
      user = (await c.query<{ id: string }>("insert into users (email, name, password_hash) values ($1, $2, $3) returning id", [inv.email, input.name, await hashPassword(input.password)])).rows[0]!;
    }
    await c.query("insert into memberships (org_id, user_id, role) values ($1, $2, $3) on conflict do nothing", [inv.org_id, user.id, inv.role]);
    await c.query("update invites set accepted_at = now() where id = $1", [inv.id]);
    await audit(c, inv.org_id, { type: "user", id: user.id, label: inv.email }, "member.joined", inv.email, { role: inv.role }, req.ip);
    await startSession(c, req, res, user.id, inv.org_id);
  });
}
