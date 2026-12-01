import { useState } from "react";
import { api, num } from "../api";
import { can, useMe } from "../session";
import { Empty, Head, Loading, useLoad, useToast } from "../ui";

interface Plan {
  id: string;
  name: string;
  priceUsd: number | null;
  includedSeats: number | null;
  overageUsdPerSeat: number | null;
  venues: number | null;
  members: number | null;
  live: boolean;
  blurb: string;
}
interface Billing {
  plan: Plan;
  requested: string | null;
  plans: Plan[];
  payments: boolean;
  usage: { seats: number; venues: number; members: number };
}

function Meter({ label, used, cap }: { label: string; used: number; cap: number | null }) {
  const pct = cap ? Math.min(100, (used / cap) * 100) : 0;
  return (
    <div>
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
        <span>{label}</span>
        <span className="mono muted">
          {num(used)} / {cap === null ? "unlimited" : num(cap)}
        </span>
      </div>
      <div className="meter">
        <i style={{ width: cap === null ? "4%" : `${pct}%`, background: pct > 90 ? "var(--bad)" : "var(--select)" }} />
      </div>
    </div>
  );
}

export function BillingPage() {
  const { me } = useMe();
  const toast = useToast();
  const { data, error, reload } = useLoad(() => api<Billing>("/billing"));
  const [busy, setBusy] = useState("");
  if (error) return <div className="page"><Empty title="Couldn't load billing">{error}</Empty></div>;
  if (!data) return <div className="page"><Loading /></div>;
  const { plan, plans, usage } = data;

  const upgrade = async (id: string) => {
    setBusy(id);
    try {
      const out = await api<{ mode: "pay" | "request"; url?: string }>("/billing/checkout", { method: "POST", body: { plan: id } });
      if (out.mode === "pay" && out.url) location.href = out.url;
      else {
        toast("Request sent. We'll be in touch within a day.");
        reload();
      }
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="page">
      <Head eyebrow="Billing" title="Plan and usage" sub={`You're on the ${plan.name} plan.`} />
      {me?.org.demo && <div className="callout">This is a demo organisation, so plan changes are switched off. Create a real account to upgrade.</div>}
      <div className="card" style={{ display: "grid", gap: 20 }}>
        <h3 style={{ margin: 0 }}>This month</h3>
        <Meter label="Seats booked" used={usage.seats} cap={plan.includedSeats} />
        <Meter label="Venues" used={usage.venues} cap={plan.venues} />
        <Meter label="Team members" used={usage.members} cap={plan.members} />
      </div>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
        {plans.map((p) => {
          const current = p.id === plan.id;
          const asked = data.requested === p.id;
          return (
            <div className={`card plan-card ${current ? "current" : ""}`} key={p.id}>
              <div className="row" style={{ justifyContent: "space-between" }}>
                <span className="eyebrow">{p.name}</span>
                {current && <span className="pill good">Current</span>}
                {asked && !current && <span className="pill tan">Requested</span>}
              </div>
              <div style={{ fontSize: 34, fontWeight: 800, letterSpacing: "-0.02em" }}>{p.priceUsd === null ? "Custom" : p.priceUsd === 0 ? "$0" : `$${p.priceUsd}`}<span className="muted" style={{ fontSize: 13, fontWeight: 400 }}>{p.priceUsd ? " / month" : ""}</span></div>
              <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>{p.blurb}</p>
              <ul className="muted" style={{ paddingLeft: 18, margin: 0, fontSize: 13.5 }}>
                <li>{p.includedSeats === null ? "Custom seat volume" : `${num(p.includedSeats)} seats a month`}{p.overageUsdPerSeat ? `, then $${p.overageUsdPerSeat}/seat` : ""}</li>
                <li>{p.venues === null ? "Unlimited venues" : `${p.venues} venues`}, {p.members === null ? "unlimited" : p.members} teammates</li>
                <li>{p.live ? "Live API keys" : "Test keys only"}</li>
              </ul>
              {!current && p.id !== "trial" && can(me, "owner") && !me?.org.demo && (
                <button className="btn solid sm" disabled={busy !== "" || asked} onClick={() => upgrade(p.id)}>
                  {asked ? "Request sent" : p.id === "growth" ? (data.payments ? "Upgrade and pay" : "Request upgrade") : "Talk to us"}
                </button>
              )}
            </div>
          );
        })}
      </div>
      {!data.payments && <p className="muted" style={{ fontSize: 13 }}>Card payments aren't switched on for this server yet, so upgrades are handled by our team.</p>}
    </div>
  );
}
