import { createHmac, timingSafeEqual } from "node:crypto";

export class StallaError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export interface Booking {
  id: string;
  eventId: string;
  seatIds: string[];
  externalRef?: string;
}
export type WebhookEventType = "hold.created" | "hold.released" | "hold.expired" | "booking.confirmed";

export interface StallaOptions {
  secretKey: string;
  /** Defaults to https://api.stalla.askpinda.com */
  baseUrl?: string;
  fetch?: typeof fetch;
}

/**
 * Server-side client. Use it from your own backend, never in the browser: it holds your secret key.
 *
 *   const stalla = new Stalla({ secretKey: process.env.STALLA_SECRET_KEY! });
 *   await stalla.holds.confirm(holdId, { externalRef: order.id });
 */
export class Stalla {
  private base: string;
  private f: typeof fetch;
  constructor(private o: StallaOptions) {
    if (!o.secretKey?.startsWith("sk_")) throw new Error("Stalla: pass a secret key (sk_…), not a public key");
    this.base = (o.baseUrl ?? "https://api.stalla.askpinda.com").replace(/\/$/, "");
    this.f = o.fetch ?? fetch;
  }

  private async call<T>(method: string, path: string, body?: unknown, idempotencyKey?: string): Promise<T> {
    const res = await this.f(`${this.base}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${this.o.secretKey}`,
        "content-type": "application/json",
        ...(idempotencyKey ? { "idempotency-key": idempotencyKey } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: { code?: string; message?: string } } & T;
    if (!res.ok) throw new StallaError(res.status, json.error?.code ?? "error", json.error?.message ?? res.statusText);
    return json;
  }

  venues = {
    create: (input: { name: string }) => this.call<{ id: string; name: string; sections: number; seats: number }>("POST", "/v1/venues", input),
  };

  events = {
    create: (input: { venueId: string; name: string; startsAt: string; prices?: Record<string, number>; holdSeconds?: number; maxSeats?: number }) =>
      this.call<{ id: string }>("POST", "/v1/events", input),
  };

  holds = {
    /** Turns a hold into a booking after your checkout has taken payment. Safe to retry with the same key. */
    confirm: (holdId: string, input: { externalRef?: string; idempotencyKey?: string } = {}) =>
      this.call<Booking>("POST", `/v1/holds/${holdId}/confirm`, { externalRef: input.externalRef }, input.idempotencyKey ?? `confirm-${holdId}`),
    release: (holdId: string) => this.call<{ ok: boolean }>("DELETE", `/v1/holds/${holdId}`),
  };

  webhooks = {
    create: (input: { url: string; events: WebhookEventType[] }) => this.call<{ id: string; secret: string }>("POST", "/v1/webhooks", input),
    list: () => this.call<{ data: { id: string; url: string; events: string[] }[] }>("GET", "/v1/webhooks"),
  };
}

/**
 * Checks a webhook really came from Stalla. Pass the RAW request body (not parsed JSON),
 * the `stalla-signature` header and your endpoint secret. Rejects anything older than
 * `toleranceSeconds` so a captured request can't be replayed later.
 */
export function verifyWebhook(rawBody: string | Buffer, header: string | undefined, secret: string, toleranceSeconds = 300, now = Date.now()) {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=") as [string, string]));
  const t = Number(parts.t);
  if (!t || !parts.v1 || Math.abs(now / 1000 - t) > toleranceSeconds) return false;
  const want = Buffer.from(createHmac("sha256", secret).update(`${t}.${rawBody.toString()}`).digest("hex"));
  const got = Buffer.from(parts.v1);
  return want.length === got.length && timingSafeEqual(want, got);
}
