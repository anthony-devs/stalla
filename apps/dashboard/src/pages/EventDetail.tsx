import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { BASE, api, money, num, when } from "../api";
import { PUBLIC_API, SITE } from "../config";
import { can, useMe } from "../session";
import { Copy, Empty, Head, Loading, useLoad, useToast } from "../ui";

interface Detail {
  event: { id: string; name: string; starts_at: string; hold_seconds: number; max_seats: number; venue: string };
  sections: { section_id: string; price_cents: number; seats: number; sold: number; held: number }[];
}

function LivePreview({ eventId }: { eventId: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const toast = useToast();
  const load = async () => {
    setState("loading");
    try {
      const { key } = await api<{ key: string }>(`/events/${eventId}/preview`, { method: "POST" });
      await import("@stalla/widget");
      const el = document.createElement("stalla-map");
      el.setAttribute("api", BASE || location.origin);
      el.setAttribute("key", key);
      el.setAttribute("event", eventId);
      el.setAttribute("checkout", "external");
      el.setAttribute("theme", document.documentElement.dataset.theme ?? "dark");
      el.style.cssText = "display:block;height:100%";
      host.current?.replaceChildren(el);
      setState("idle");
    } catch (e) {
      toast((e as Error).message, true);
      setState("error");
    }
  };
  useEffect(() => () => void host.current?.replaceChildren(), []);
  return (
    <div className="card">
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
        <h3 style={{ margin: 0 }}>Live preview</h3>
        <button className="btn line sm" onClick={load} disabled={state === "loading"}>
          {state === "loading" ? "Loading…" : "Load the live seat map"}
        </button>
      </div>
      <div ref={host} className="live-frame">
        <div className="live-empty muted">This is exactly what your buyers will see, with live holds. Press the button to load it.</div>
      </div>
    </div>
  );
}

const tierOf = (id: string) => (id.startsWith("CS") ? "Courtside" : id.startsWith("1") ? "Lower Bowl" : "Upper Level");

export function EventDetail() {
  const { id = "" } = useParams();
  const { me } = useMe();
  const toast = useToast();
  const { data, error, reload } = useLoad(() => api<Detail>(`/events/${id}`), [id]);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const tiers = useMemo(() => {
    const m = new Map<string, { seats: number; sold: number; held: number; revenue: number }>();
    for (const s of data?.sections ?? []) {
      const t = tierOf(s.section_id);
      const cur = m.get(t) ?? { seats: 0, sold: 0, held: 0, revenue: 0 };
      cur.seats += Number(s.seats);
      cur.sold += Number(s.sold);
      cur.held += Number(s.held);
      cur.revenue += Number(s.sold) * s.price_cents;
      m.set(t, cur);
    }
    return [...m.entries()];
  }, [data]);

  if (error) return <div className="page"><Empty title="Couldn't load this event">{error}</Empty></div>;
  if (!data) return <div className="page"><Loading /></div>;
  const { event, sections } = data;
  const total = tiers.reduce((a, [, t]) => ({ seats: a.seats + t.seats, sold: a.sold + t.sold, revenue: a.revenue + t.revenue }), { seats: 0, sold: 0, revenue: 0 });
  const dirty = Object.keys(edits).some((k) => !k.startsWith("__"));
  const embed = `<script type="module" src="${SITE}/widget.js"></script>\n\n<stalla-map\n  api="${PUBLIC_API}"\n  key="pk_live_…"\n  event="${event.id}">\n</stalla-map>`;

  const save = async () => {
    setSaving(true);
    try {
      const prices = Object.fromEntries(Object.entries(edits).filter(([k]) => !k.startsWith("__")).map(([k, v]) => [k, Math.round(Number(v) * 100)]));
      if (Object.values(prices).some((p) => !Number.isFinite(p) || p < 0)) throw new Error("Prices must be numbers of 0 or more");
      await api(`/events/${id}/prices`, { method: "PATCH", body: { prices } });
      setEdits({});
      toast("Prices saved");
      reload();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page">
      <Head eyebrow={`${event.venue} · ${when(event.starts_at)}`} title={event.name}>
        <Link className="link" to="/events">
          Back to events
        </Link>
      </Head>

      <div className="grid stats">
        <div className="card stat"><span className="eyebrow">Revenue</span><b>{money(total.revenue)}</b></div>
        <div className="card stat"><span className="eyebrow">Sold</span><b>{num(total.sold)}</b></div>
        <div className="card stat"><span className="eyebrow">Capacity</span><b>{num(total.seats)}</b></div>
        <div className="card stat"><span className="eyebrow">Sell-through</span><b>{total.seats ? ((total.sold / total.seats) * 100).toFixed(1) : 0}%</b></div>
      </div>

      <LivePreview eventId={id} />

      <div className="card">
        <h3>By zone</h3>
        <div className="grid" style={{ gap: 16 }}>
          {tiers.map(([name, t]) => (
            <div key={name}>
              <div className="row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
                <span style={{ fontWeight: 600 }}>{name}</span>
                <span className="muted mono">
                  {num(t.sold)} sold · {num(t.held)} holding · {num(t.seats)} seats
                </span>
              </div>
              <div className="meter">
                <i style={{ width: `${(t.sold / t.seats) * 100}%`, background: "var(--select)" }} />
                <i style={{ width: `${(t.held / t.seats) * 100}%`, background: "var(--tan)" }} />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 6 }}>
          <h3 style={{ margin: 0 }}>Ticket prices</h3>
          {can(me, "admin") && (
            <button className="btn solid sm" disabled={!dirty || saving} onClick={save}>
              {saving ? "Saving…" : dirty ? "Save prices" : "No changes"}
            </button>
          )}
        </div>
        <p className="muted" style={{ margin: "0 0 14px", fontSize: 13.5 }}>
          Set one price for a whole zone. Better seats usually cost more, so most people only change the zone prices.
        </p>
        <div className="zone-prices">
          {tiers.map(([name]) => {
            const secs = sections.filter((x) => tierOf(x.section_id) === name);
            const val = (x: (typeof secs)[number]) => edits[x.section_id] ?? (x.price_cents / 100).toString();
            const all = new Set(secs.map(val));
            const lo = Math.min(...secs.map((x) => Number(val(x))));
            const hi = Math.max(...secs.map((x) => Number(val(x))));
            return (
              <div className="zone-row" key={name}>
                <div>
                  <b>{name}</b>
                  <div className="muted" style={{ fontSize: 12.5 }}>
                    {secs.length} sections · {all.size === 1 ? "one price" : `$${lo} to $${hi}, varies by section`}
                  </div>
                </div>
                {can(me, "admin") ? (
                  <label className="row" style={{ gap: 8 }}>
                    <span className="muted">$</span>
                    <input
                      className="input price-input mono"
                      inputMode="decimal"
                      aria-label={`Price for all ${name} seats`}
                      placeholder="varies"
                      value={all.size === 1 ? [...all][0] : (edits["__" + name] ?? "")}
                      onChange={(e) => {
                        const v = e.target.value;
                        setEdits((cur) => ({ ...cur, ...Object.fromEntries(secs.map((x) => [x.section_id, v])), ["__" + name]: v }));
                      }}
                    />
                  </label>
                ) : (
                  <b>{all.size === 1 ? money(Number([...all][0]) * 100) : `${money(lo * 100)} to ${money(hi * 100)}`}</b>
                )}
              </div>
            );
          })}
        </div>
        <details className="fine" style={{ marginTop: 18 }}>
          <summary className="link">Fine-tune individual sections</summary>
          <div className="scroll-x" style={{ marginTop: 12 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Section</th>
                  <th className="hide-sm">Zone</th>
                  <th>Sold</th>
                  <th className="r">Price (USD)</th>
                </tr>
              </thead>
              <tbody>
                {sections.map((s) => (
                  <tr key={s.section_id}>
                    <td style={{ fontWeight: 600 }}>{s.section_id}</td>
                    <td className="hide-sm muted">{tierOf(s.section_id)}</td>
                    <td className="mono">
                      {num(s.sold)}/{num(s.seats)}
                    </td>
                    <td className="r">
                      {can(me, "admin") ? (
                        <input
                          className="input price-input mono"
                          inputMode="decimal"
                          aria-label={`Price for section ${s.section_id}`}
                          value={edits[s.section_id] ?? (s.price_cents / 100).toString()}
                          onChange={(e) => setEdits({ ...edits, [s.section_id]: e.target.value })}
                        />
                      ) : (
                        money(s.price_cents)
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>Embed on your site</h3>
          <Copy text={embed} />
        </div>
        <pre className="code mono">{embed}</pre>
        <p className="muted" style={{ margin: "12px 0 0", fontSize: 13 }}>
          Holds last {Math.round(event.hold_seconds / 60)} minutes, up to {event.max_seats} seats per order. When a fan checks out, the widget fires
          <span className="mono"> checkout:ready</span>. Take payment, then confirm the hold from your server with your secret key.
        </p>
      </div>
    </div>
  );
}
