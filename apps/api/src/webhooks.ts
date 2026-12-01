import { createHmac, randomBytes } from "node:crypto";
import type { Db, Tx } from "./db/pool";

export const WEBHOOK_EVENTS = ["hold.created", "hold.released", "hold.expired", "booking.confirmed"] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

const MAX_ATTEMPTS = 8;

/** Queue a delivery for every endpoint subscribed to this event. Runs inside the caller's transaction. */
export async function enqueueWebhook(c: Tx | Db, orgId: string, type: WebhookEvent, data: unknown) {
  await c.query(
    `insert into webhook_deliveries (endpoint_id, event_type, payload)
     select id, $2, $3 from webhook_endpoints where org_id = $1 and $2 = any(events)`,
    [orgId, type, JSON.stringify({ type, data, createdAt: new Date().toISOString() })],
  );
}

export const newWebhookSecret = () => `whsec_${randomBytes(24).toString("base64url")}`;

/**
 * Signature header: `t=<unix>,v1=<hex hmac>` where the HMAC (SHA-256, endpoint secret)
 * covers `${t}.${body}`. Receivers recompute it and reject old timestamps.
 */
export function sign(secret: string, body: string, t = Math.floor(Date.now() / 1000)) {
  return `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${body}`).digest("hex")}`;
}

/** Send due deliveries. Row locks with SKIP LOCKED let several instances share the work. */
export async function deliverWebhooks(db: Db, fetchImpl: typeof fetch = fetch): Promise<number> {
  const c = await db.connect();
  try {
    await c.query("begin");
    const { rows } = await c.query<{ id: string; url: string; secret: string; payload: unknown; attempts: number }>(
      `select d.id, w.url, w.secret, d.payload, d.attempts
         from webhook_deliveries d join webhook_endpoints w on w.id = d.endpoint_id
        where d.delivered_at is null and d.attempts < $1 and d.next_attempt_at <= now()
        order by d.next_attempt_at
        limit 20
          for update of d skip locked`,
      [MAX_ATTEMPTS],
    );
    for (const d of rows) {
      const body = JSON.stringify(d.payload);
      let error: string | null = null;
      try {
        const res = await fetchImpl(d.url, {
          method: "POST",
          headers: { "content-type": "application/json", "stalla-signature": sign(d.secret, body) },
          body,
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) error = `HTTP ${res.status}`;
      } catch (e) {
        error = (e as Error).message;
      }
      if (error === null) {
        await c.query("update webhook_deliveries set delivered_at = now(), attempts = attempts + 1, last_error = null where id = $1", [d.id]);
      } else {
        // Back off: 10s, 20s, 40s … up to about 20 minutes between tries.
        const wait = Math.min(1280, 10 * 2 ** d.attempts);
        await c.query(
          "update webhook_deliveries set attempts = attempts + 1, last_error = $2, next_attempt_at = now() + make_interval(secs => $3) where id = $1",
          [d.id, error, wait],
        );
      }
    }
    await c.query("commit");
    return rows.length;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
