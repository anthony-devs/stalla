import { useEffect, useRef } from "react";
import { usePageTheme } from "./ui";

/**
 * Mounts <stalla-map> imperatively: the widget reads its attributes when it connects,
 * so they have to be on the element before it goes into the page.
 */
export function WidgetHost({ attrs = {}, className }: { attrs?: Record<string, string>; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const el = useRef<HTMLElement | null>(null);
  const theme = usePageTheme();
  useEffect(() => {
    let dead = false;
    void import("@stalla/widget").then(() => {
      if (dead || !host.current) return;
      const map = document.createElement("stalla-map");
      for (const [k, v] of Object.entries({ ...attrs, theme })) map.setAttribute(k, v);
      map.style.cssText = "display:block;height:100%";
      host.current.replaceChildren(map);
      el.current = map;
    });
    return () => {
      dead = true;
      el.current?.remove();
      el.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => el.current?.setAttribute("theme", theme), [theme]);
  return <div ref={host} className={className} style={{ height: "100%" }} />;
}

/**
 * Live mode when the demo's env vars point at a seeded API, otherwise the offline demo arena.
 * VITE_DEMO_MODE=offline forces offline, so landing-page visitors never wake the demo database.
 */
export function demoAttrs(): Record<string, string> {
  const { VITE_STALLA_API: api, VITE_STALLA_KEY: key, VITE_STALLA_EVENT: event, VITE_DEMO_MODE: mode } = import.meta.env;
  if (mode === "offline") return {};
  return api && key && event ? { api, key, event, checkout: "demo" } : {};
}
