import { sql } from "./sleep";
import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const notFound = (what: string) => new ApiError(404, "not_found", `${what} not found`);

const DB_DOWN_CODES = new Set(["ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "EAI_AGAIN", "57P01", "57P02", "57P03", "08000", "08001", "08003", "08004", "08006"]);

/** True when an error means "the database is asleep or restarting", not a bug. */
export function isDbDown(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | undefined;
  if (!e) return false;
  if (e.code && DB_DOWN_CODES.has(e.code)) return true;
  return /Connection terminated|timeout exceeded when trying to connect|the database system is (starting up|shutting down)/i.test(e.message ?? "");
}

export const wakingBody = { error: { code: "waking_up", message: "The database is waking up. Try again in a few seconds." } };

/** Every error leaves the API as { error: { code, message, details? } }. */
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) {
    res.status(400).json({ error: { code: "invalid_request", message: "Request body is invalid", details: err.issues } });
    return;
  }
  if (err instanceof ApiError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    return;
  }
  if (isDbDown(err)) {
    sql.wake();
    res.setHeader("retry-after", "5");
    res.status(503).json(wakingBody);
    return;
  }
  // Malformed UUIDs from Postgres are a client mistake, not a server error.
  if (err?.code === "22P02") {
    res.status(404).json({ error: { code: "not_found", message: "Resource not found" } });
    return;
  }
  console.error(err);
  res.status(500).json({ error: { code: "internal", message: "Something went wrong" } });
};
