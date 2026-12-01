import { createHash, randomBytes } from "node:crypto";
import type { RequestHandler } from "express";
import type { Db, Tx } from "./db/pool";
import { ApiError } from "./errors";

export type KeyKind = "public" | "secret";
export interface AuthContext {
  keyId: string;
  orgId: string;
  kind: KeyKind;
  mode: "test" | "live";
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");

/** Makes a key like pk_test_9f2c…; only its hash is stored. */
export async function createApiKey(db: Db | Tx, orgId: string, kind: KeyKind, mode: "test" | "live" = "test", label?: string) {
  const key = `${kind === "public" ? "pk" : "sk"}_${mode}_${randomBytes(18).toString("base64url")}`;
  await db.query("insert into api_keys (org_id, kind, mode, prefix, hash, label) values ($1, $2, $3, $4, $5, $6)", [
    orgId,
    kind,
    mode,
    key.slice(0, 14),
    hashKey(key),
    label ?? null,
  ]);
  return key;
}

/**
 * Reads the key from `Authorization: Bearer …`, or from `?key=` for EventSource,
 * which can't send headers. Public keys may only read and hold; secret keys can do anything.
 */
export function requireKey(db: Db, need: KeyKind = "public"): RequestHandler {
  const cache = new Map<string, { ctx: AuthContext; at: number }>();
  return async (req, _res, next) => {
    const header = req.headers.authorization;
    const key = header?.startsWith("Bearer ") ? header.slice(7) : typeof req.query.key === "string" ? req.query.key : "";
    if (!key) throw new ApiError(401, "unauthorized", "Missing API key");
    if (need === "secret" && !key.startsWith("sk_")) throw new ApiError(403, "forbidden", "This endpoint needs a secret key");

    const h = hashKey(key);
    const hit = cache.get(h);
    let ctx = hit && Date.now() - hit.at < 30_000 ? hit.ctx : undefined;
    if (!ctx) {
      const { rows } = await db.query<{ id: string; org_id: string; kind: KeyKind; mode: "test" | "live" }>(
        "select id, org_id, kind, mode from api_keys where hash = $1 and revoked_at is null",
        [h],
      );
      const row = rows[0];
      if (!row) throw new ApiError(401, "unauthorized", "Invalid API key");
      ctx = { keyId: row.id, orgId: row.org_id, kind: row.kind, mode: row.mode };
      cache.set(h, { ctx, at: Date.now() });
      // Cached for 30s, so a revoked key stops working within half a minute everywhere.
      void db.query("update api_keys set last_used_at = now() where id = $1", [row.id]).catch(() => {});
    }
    req.auth = ctx;
    next();
  };
}
