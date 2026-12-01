import { ARENA_LIMITS, clampTo, fitArena, maxCapacity, type ArenaOptions } from "@stalla/core";
import { z } from "zod";
import { config } from "./config";
import { ApiError } from "./errors";

const tier = z.object({ sections: z.number(), rows: z.number(), minPrice: z.number(), maxPrice: z.number() });
const answer = z.object({
  name: z.string().optional(),
  capacity: z.number().optional(),
  courtside: z.boolean().optional(),
  floor: z.enum(["court", "stage", "pitch", "open"]).optional(),
  lower: tier.nullable().optional(),
  upper: tier.nullable().optional(),
  notes: z.string().optional(),
});

export interface ImportResult {
  name: string;
  options: ArenaOptions;
  notes: string;
  source: "claude" | "estimate";
}

const PROMPT = `You configure a seating-chart template for an arena ticketing product.
The template is one oval bowl with up to three tiers: courtside (4 fixed sections), lower (8-${ARENA_LIMITS.lower.sections[1]} sections, ${ARENA_LIMITS.lower.rows[0]}-${ARENA_LIMITS.lower.rows[1]} rows) and upper (8-${ARENA_LIMITS.upper.sections[1]} sections, ${ARENA_LIMITS.upper.rows[0]}-${ARENA_LIMITS.upper.rows[1]} rows). It holds at most about ${maxCapacity()} seats.
From the venue description or seating-chart image, choose the closest configuration. Count the tiers and sections you can see; estimate rows from capacity.
Also pick what is in the middle: "court" (basketball/arena sports), "stage" (concert or show), "pitch" (football/soccer stadium) or "open" (anything else).
Reply with ONLY a JSON object: {"name": string, "capacity": number, "floor": "court"|"stage"|"pitch"|"open", "courtside": boolean, "lower": {"sections","rows","minPrice","maxPrice"} | null, "upper": {...} | null, "notes": "one sentence on what you matched and what the template cannot represent"}. Prices in dollars; if none are given, estimate sensible ones.`;

/** Fallback when no API key is set: read a seat count out of the text and fit the template. */
function estimate(description: string): ImportResult {
  const m = description.replace(/,/g, "").match(/(\d{3,6})\s*(?:seats?|capacity|people|cap)?/i);
  const target = m ? Number(m[1]) : 4000;
  const prices = [...description.matchAll(/\$\s?(\d{2,4})/g)].map((x) => Number(x[1]));
  const floor = /concert|stage|show|gig|festival/i.test(description) ? "stage" : /football|soccer|pitch/i.test(description) ? "pitch" : "court";
  return {
    name: "Imported venue",
    options: { floor: floor as "court" | "stage" | "pitch", ...fitArena(target, { courtside: !/(no|without)\s+courtside/i.test(description), maxPrice: prices.length > 1 ? Math.max(...prices) : undefined }) },
    notes: `Fitted the arena template to about ${Math.min(target, maxCapacity()).toLocaleString()} seats. Add an ANTHROPIC_API_KEY to read tiers and layout from a description or image.`,
    source: "estimate",
  };
}

export async function importVenue(input: { description?: string; image?: { mediaType: string; data: string } }): Promise<ImportResult> {
  if (!config.anthropicKey) return estimate(input.description ?? "");
  const content: unknown[] = [];
  if (input.image) content.push({ type: "image", source: { type: "base64", media_type: input.image.mediaType, data: input.image.data } });
  content.push({ type: "text", text: input.description?.trim() || "Use the attached seating chart." });
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": config.anthropicKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: config.aiModel, max_tokens: 600, system: PROMPT, messages: [{ role: "user", content }] }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new ApiError(502, "ai_failed", "The AI service didn't respond. Try again, or set the venue up by hand.");
  const body = (await res.json()) as { content?: { type: string; text?: string }[] };
  const text = body.content?.find((c) => c.type === "text")?.text ?? "";
  const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  let parsed: z.infer<typeof answer>;
  try {
    parsed = answer.parse(JSON.parse(json));
  } catch {
    throw new ApiError(502, "ai_failed", "Couldn't read the AI's answer. Try rewording the description.");
  }
  // Never trust model output: clamp everything into what the template supports.
  const t = (v: z.infer<typeof tier> | null | undefined, lim: typeof ARENA_LIMITS.lower | typeof ARENA_LIMITS.upper) =>
    v ? { sections: clampTo(v.sections, lim.sections), rows: clampTo(v.rows, lim.rows), minPrice: Math.max(0, Math.round(v.minPrice)), maxPrice: Math.max(1, Math.round(v.maxPrice)) } : null;
  const lower = t(parsed.lower, ARENA_LIMITS.lower);
  const upper = t(parsed.upper, ARENA_LIMITS.upper);
  const courtside = parsed.courtside ? { price: Math.round(((lower?.maxPrice ?? 300) * 3.3) / 50) * 50 } : null;
  if (!lower && !upper && !courtside) return estimate(input.description ?? "");
  return { name: (parsed.name ?? "Imported venue").slice(0, 120), options: { floor: parsed.floor ?? "court", courtside, lower, upper }, notes: parsed.notes ?? "", source: "claude" };
}
