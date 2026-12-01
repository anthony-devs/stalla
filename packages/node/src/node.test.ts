import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { Stalla, StallaError, verifyWebhook } from "./index";

const sign = (secret: string, body: string, t: number) => `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${body}`).digest("hex")}`;

describe("verifyWebhook", () => {
  const body = '{"type":"booking.confirmed"}';
  const now = 1_700_000_000_000;
  it("accepts a good signature and rejects tampering, wrong secrets and old requests", () => {
    const t = now / 1000;
    expect(verifyWebhook(body, sign("whsec_a", body, t), "whsec_a", 300, now)).toBe(true);
    expect(verifyWebhook(body + " ", sign("whsec_a", body, t), "whsec_a", 300, now)).toBe(false);
    expect(verifyWebhook(body, sign("whsec_a", body, t), "whsec_b", 300, now)).toBe(false);
    expect(verifyWebhook(body, sign("whsec_a", body, t - 1000), "whsec_a", 300, now)).toBe(false);
    expect(verifyWebhook(body, undefined, "whsec_a", 300, now)).toBe(false);
    expect(verifyWebhook(body, "garbage", "whsec_a", 300, now)).toBe(false);
  });
});

describe("Stalla client", () => {
  it("rejects public keys", () => {
    expect(() => new Stalla({ secretKey: "pk_test_x" })).toThrow();
  });
  it("sends the key and a stable idempotency key, and surfaces API errors", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const ok = new Stalla({ secretKey: "sk_test_x", baseUrl: "http://api.test/", fetch: (async (url: string, init: RequestInit) => (calls.push({ url, init }), new Response(JSON.stringify({ id: "b1", seatIds: [] }), { status: 200 }))) as typeof fetch });
    await ok.holds.confirm("h1", { externalRef: "ORD-1" });
    const h = calls[0]!.init.headers as Record<string, string>;
    expect(calls[0]!.url).toBe("http://api.test/v1/holds/h1/confirm");
    expect(h.authorization).toBe("Bearer sk_test_x");
    expect(h["idempotency-key"]).toBe("confirm-h1");
    const bad = new Stalla({ secretKey: "sk_test_x", fetch: (async () => new Response(JSON.stringify({ error: { code: "hold_expired", message: "Hold expired" } }), { status: 410 })) as typeof fetch });
    await expect(bad.holds.confirm("h2")).rejects.toMatchObject({ status: 410, code: "hold_expired" } satisfies Partial<StallaError>);
  });
});
