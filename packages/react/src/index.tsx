import { useEffect, useRef, type CSSProperties } from "react";

export interface StallaMapProps {
  /** Your Stalla API base URL, e.g. https://api.stalla.askpinda.com */
  api?: string;
  /** Public key (pk_…). Safe in the browser. */
  publicKey?: string;
  eventId?: string;
  /** "external": your checkout takes payment, then your server confirms the hold. */
  checkout?: "external" | "demo";
  theme?: "light" | "dark";
  className?: string;
  style?: CSSProperties;
  onSeatSelected?: (detail: unknown) => void;
  onHoldCreated?: (detail: { holdId: string; seatIds: string[]; expiresAt: number }) => void;
  onHoldExpired?: (detail: unknown) => void;
  /** Fires when the buyer presses checkout. Take payment here, then confirm the hold from your server. */
  onCheckoutReady?: (detail: unknown) => void;
}

/**
 * <StallaMap api="…" publicKey="pk_…" eventId="…" onHoldCreated={…} />
 * Loads the widget on first render, so it stays out of your main bundle.
 */
export function StallaMap(p: StallaMapProps) {
  const ref = useRef<HTMLElement>(null);
  const handlers = useRef(p);
  handlers.current = p;

  useEffect(() => {
    void import("@stalla/widget");
    const el = ref.current;
    if (!el) return;
    const on = (name: string, key: keyof StallaMapProps) => {
      const fn = (e: Event) => (handlers.current[key] as ((d: unknown) => void) | undefined)?.((e as CustomEvent).detail);
      el.addEventListener(name, fn);
      return () => el.removeEventListener(name, fn);
    };
    const offs = [on("seat:selected", "onSeatSelected"), on("hold:created", "onHoldCreated"), on("hold:expired", "onHoldExpired"), on("checkout:ready", "onCheckoutReady")];
    return () => offs.forEach((off) => off());
  }, []);

  // Attributes are read when the element connects, so they go on at creation time.
  const attrs: Record<string, string> = {};
  if (p.api) attrs.api = p.api;
  if (p.publicKey) attrs.key = p.publicKey;
  if (p.eventId) attrs.event = p.eventId;
  if (p.checkout) attrs.checkout = p.checkout;
  if (p.theme) attrs.theme = p.theme;
  const Tag = "stalla-map" as unknown as "div";
  return <Tag ref={ref as never} className={p.className} style={{ display: "block", height: 560, ...p.style }} {...attrs} />;
}
