import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, money, num, when } from "../api";
import { can, useMe } from "../session";
import { Copy, Empty, Head, Loading, useLoad, useToast } from "../ui";

interface Detail {
  event: { id: string; name: string; starts_at: string; hold_seconds: number; max_seats: number; venue: string };
  sections: { section_id: string; price_cents: number; seats: number; sold: number; held: number }[];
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
  const dirty = Object.keys(edits).length > 0;
  const embed = `<stalla-map\n  api="https://api.stalla.askpinda.com"\n  key="pk_live_…"\n  event="${event.id}">\n</stalla-map>`;

  const save = async () => {
    setSaving(true);
    try {
      const prices = Object.fromEntries(Object.entries(edits).map(([k, v]) => [k, Math.round(Number(v) * 100)]));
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

      <div className="card scroll-x">
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 14 }}>
          <h3 style={{ margin: 0 }}>Section prices</h3>
          {can(me, "admin") && (
            <button className="btn solid sm" disabled={!dirty || saving} onClick={save}>
              {saving ? "Saving…" : dirty ? `Save ${Object.keys(edits).length} change${Object.keys(edits).length === 1 ? "" : "s"}` : "No changes"}
            </button>
          )}
        </div>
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
