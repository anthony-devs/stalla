import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { SITE } from "./config";

interface Step {
  target?: string; // data-tour value; no target = centred card
  title: string;
  body: string;
  visual?: "flow";
  go?: string;
}

const STEPS: Step[] = [
  { title: "Welcome to Stalla", body: "This is your box office. In about a minute you'll see where everything lives and how a ticket sale works. You can skip at any time and replay it from the sidebar." },
  { target: "/", title: "Overview", body: "Revenue, seats sold and a getting-started checklist. Work down the checklist and you'll have a live seat map on your site." },
  { target: "/events", title: "Events", body: "One event is one date at one venue. Each gets its own live seat map, ticket prices and sales numbers. Set one price per zone and you're done." },
  { target: "/venues", title: "Venues", body: "Your seating layout, built once and reused. Describe it, or upload a seating chart, and AI sets up the sections. It works for arenas, stadiums and concerts. Pick what's in the middle: court, stage or pitch." },
  { target: "/bookings", title: "Bookings", body: "Every confirmed order, with your own order reference, so finance and support can find a sale in seconds." },
  { target: "/developers", title: "Developers", body: "Your API keys, the embed code and webhooks. The public key goes in the browser. The secret key stays on your server and confirms bookings." },
  { target: "/team", title: "Team", body: "Invite colleagues as admins, developers or viewers. Everything important is recorded in the audit log." },
  { target: "/settings", title: "Settings", body: "Turn on two-step sign-in with an authenticator app so a stolen password isn't enough." },
  { title: "How a sale works", body: "That's the whole product. This is what happens when a fan buys.", visual: "flow", go: "/events" },
];

type Rect = { x: number; y: number; w: number; h: number };

export function Tour({ open, onClose }: { open: boolean; onClose: () => void }) {
  const nav = useNavigate();
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const steps = useMemo(() => (open ? STEPS.filter((s) => !s.target || document.querySelector(`[data-tour="${s.target}"]`)) : []), [open]);
  const step = steps[i];

  useLayoutEffect(() => {
    if (!open || !step) return;
    const place = () => {
      const el = step.target ? document.querySelector(`[data-tour="${step.target}"]`) : null;
      if (!el) return setRect(null);
      const r = el.getBoundingClientRect();
      setRect({ x: r.x - 6, y: r.y - 4, w: r.width + 12, h: r.height + 8 });
    };
    place();
    addEventListener("resize", place);
    return () => removeEventListener("resize", place);
  }, [open, step]);

  const finish = (to?: string) => {
    try {
      localStorage.setItem("stalla-tour-done", "1");
    } catch {
      /* storage blocked */
    }
    setI(0);
    onClose();
    if (to) nav(to);
  };

  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
      if (e.key === "ArrowRight") setI((n) => Math.min(n + 1, steps.length - 1));
      if (e.key === "ArrowLeft") setI((n) => Math.max(n - 1, 0));
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, steps.length]);

  if (!open || !step) return null;
  const last = i === steps.length - 1;
  const mobile = innerWidth < 720;
  const pop: React.CSSProperties = rect
    ? mobile
      ? { left: 12, right: 12, bottom: innerHeight - rect.y + 12 }
      : { left: Math.min(rect.x + rect.w + 18, innerWidth - 380), top: Math.max(12, Math.min(rect.y - 8, innerHeight - 300)) }
    : { left: "50%", top: "50%", transform: "translate(-50%, -50%)" };

  return (
    <div className="tour" role="dialog" aria-label="Product tour">
      {rect ? <div className="tour-spot" style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }} /> : <div className="tour-dim" />}
      <div className="tour-pop" style={pop} key={i}>
        <div className="eyebrow">
          Step {i + 1} of {steps.length}
        </div>
        <h2>{step.title}</h2>
        <p>{step.body}</p>
        {step.visual === "flow" && (
          <ol className="flow">
            <li><b>Fan picks seats.</b> Stalla holds them for 10 minutes. Nobody else can take them.</li>
            <li><b>Your checkout takes payment.</b> Use any payment provider you like.</li>
            <li><b>Your server confirms.</b> One API call turns the hold into a booking.</li>
            <li><b>Everything updates.</b> The map, this dashboard and your webhooks.</li>
          </ol>
        )}
        <div className="tour-dots">
          {steps.map((_, k) => (
            <i key={k} className={k === i ? "on" : k < i ? "done" : ""} />
          ))}
        </div>
        <div className="row" style={{ justifyContent: "space-between", marginTop: 6 }}>
          <button className="link" onClick={() => finish()}>
            Skip
          </button>
          <div className="row">
            {i > 0 && (
              <button className="btn line sm" onClick={() => setI(i - 1)}>
                Back
              </button>
            )}
            {last ? (
              <>
                <a className="btn line sm" href={`${SITE}/docs/tutorial`} target="_blank" rel="noopener">
                  Full tutorial
                </a>
                <button className="btn solid sm" onClick={() => finish(step.go)}>
                  Create my first event
                </button>
              </>
            ) : (
              <button className="btn solid sm" onClick={() => setI(i + 1)} autoFocus>
                Next <span className="chev">›››</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export const tourSeen = () => {
  try {
    return localStorage.getItem("stalla-tour-done") === "1";
  } catch {
    return true;
  }
};
