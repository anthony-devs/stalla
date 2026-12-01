import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";
import type { Db } from "./db/pool";
import { ApiError } from "./errors";

/**
 * One JSON line per request in the shape Cloud Logging understands
 * (severity + httpRequest), with a request id the client can quote to support.
 */
export const requestLog: RequestHandler = (req, res, next) => {
  const id = (typeof req.headers["x-request-id"] === "string" && req.headers["x-request-id"].slice(0, 64)) || randomUUID();
  res.setHeader("x-request-id", id);
  const start = process.hrtime.bigint();
  res.on("finish", () => {
    if (req.path.endsWith("/health")) return;
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    const line = {
      severity: res.statusCode >= 500 ? "ERROR" : res.statusCode >= 400 ? "WARNING" : "INFO",
      message: `${req.method} ${req.originalUrl.split("?")[0]} ${res.statusCode} ${ms.toFixed(1)}ms`,
      requestId: id,
      orgId: req.auth?.orgId ?? req.user?.orgId,
      httpRequest: {
        requestMethod: req.method,
        requestUrl: req.originalUrl.split("?")[0],
        status: res.statusCode,
        latency: `${(ms / 1000).toFixed(3)}s`,
        remoteIp: req.ip,
        userAgent: req.headers["user-agent"],
      },
    };
    if (process.env.NODE_ENV !== "test") console.log(JSON.stringify(line));
  });
  next();
};

/**
 * Stripe-style Idempotency-Key support. The first request with a key runs and its
 * response is stored; repeats with the same key get the stored response back.
 * Protects confirm (payments) and holds from network retries.
 */
export function idempotent(db: Db): RequestHandler {
  return async (req, res, next) => {
    const key = req.headers["idempotency-key"];
    if (typeof key !== "string" || !req.auth) return next();
    if (key.length > 200) throw new ApiError(400, "invalid_request", "Idempotency-Key is too long");
    const orgId = req.auth.orgId;
    const path = req.originalUrl.split("?")[0]!;
    const inserted = await db.query(
      "insert into idempotency_keys (org_id, key, method, path) values ($1, $2, $3, $4) on conflict do nothing",
      [orgId, key, req.method, path],
    );
    if (!inserted.rowCount) {
      const prev = (
        await db.query<{ method: string; path: string; status: number | null; response: unknown }>(
          "select method, path, status, response from idempotency_keys where org_id = $1 and key = $2",
          [orgId, key],
        )
      ).rows[0];
      if (!prev) return next();
      if (prev.method !== req.method || prev.path !== path) throw new ApiError(422, "idempotency_mismatch", "This Idempotency-Key was used for a different request");
      if (prev.status === null) throw new ApiError(409, "idempotency_in_progress", "A request with this Idempotency-Key is still running");
      res.setHeader("idempotent-replayed", "true");
      res.status(prev.status).json(prev.response);
      return;
    }
    const json = res.json.bind(res);
    res.json = (body: unknown) => {
      // Only successful and client-error results are final; server errors may be retried.
      if (res.statusCode < 500) {
        void db.query("update idempotency_keys set status = $3, response = $4 where org_id = $1 and key = $2", [orgId, key, res.statusCode, JSON.stringify(body)]);
      } else {
        void db.query("delete from idempotency_keys where org_id = $1 and key = $2", [orgId, key]);
      }
      return json(body);
    };
    next();
  };
}
