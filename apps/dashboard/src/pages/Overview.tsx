import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, money, num, when } from "../api";
import { useMe } from "../session";
import { Empty, Head, Loading, useLoad } from "../ui";

interface OverviewData {
  totals: { events: number; seats_sold: number; active_holds: number; revenue_cents: number };
  series: { day: string; seats: number }[];
  recent: { id: string; created_at: string; seats: number; event: string }[];
  setup: { event: boolean; embed: boolean; webhook: boolean; teammate: boolean; booking: boolean };
}

function Checklist({ setup }: { setup: OverviewData["setup"] }) {
  const steps: { done: boolean; title: string; body: string; to: string; cta: string }[] = [
    { done: setup.event, title: "Create your first event", body: "Pick a venue, a date and prices.", to: "/events", cta: "New event" },
    { done: setup.embed, title: "Put the seat map on your site", body: "Copy the embed code. This ticks when the widget loads with a public key.", to: "/developers", cta: "Get keys" },
    { done: setup.booking, title: "Confirm a booking", body: "After payment, your server confirms the hold with your secret key.", to: "/developers", cta: "See how" },
    { done: setup.webhook, title: "Add a webhook", body: "Get told about every hold and booking.", to: "/developers", cta: "Add endpoint" },
    { done: setup.teammate, title: "Invite a teammate", body: "Give your team a role that fits.", to: "/team", cta: "Invite" },
  ];
  const left = steps.filter((x) => !x.done).length;
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem("stalla-checklist-hidden") === "1";
    } catch {
      return false;
    }
  });
  if (left === 0 || hidden) return null;
  const pct = ((steps.length - left) / steps.length) * 100;
  return (
    <div className="card checklist">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div>
          <h3 style={{ margin: 0 }}>Getting started</h3>
          <div className="muted" style={{ marginTop: 6 }}>{steps.length - left} of {steps.length} done</div>
        </div>
        <button
          className="link"
          onClick={() => {
            setHidden(true);
            try {
              localStorage.setItem("stalla-checklist-hidden", "1");
            } catch {
              /* storage blocked */
            }
          }}
        >
          Hide
        </button>
      </div>
      <div className="meter" style={{ margin: "14px 0 6px" }}>
        <i style={{ width: `${pct}%`, background: "var(--select)", transition: "width .6s" }} />
      </div>
      <div className="steps-list">
        {steps.map((st) => (
          <div key={st.title} className={`stp ${st.done ? "done" : ""}`}>
            <i className="tick">{st.done ? "✓" : ""}</i>
            <div style={{ flex: 1 }}>
              <b>{st.title}</b>
              <div className="muted" style={{ fontSize: 13 }}>{st.body}</div>
            </div>
            {!st.done && (
              <Link className="link" to={st.to}>
                {st.cta}
              </Link>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function Overview() {
  const { me } = useMe();
  const nav = useNavigate();
  const { data, error } = useLoad(() => Promise.all([api<OverviewData>("/overview"), api("/usage")]));
  if (error) return <div className="page"><Empty title="Couldn't load your overview">{error}</Empty></div>;
  if (!data) return <div className="page"><Loading /></div>;
  const [o, usage] = data;
  const max = Math.max(1, ...o.series.map((s) => Number(s.seats)));
  const hello = new Date().getHours() < 12 ? "Good morning" : new Date().getHours() < 18 ? "Good afternoon" : "Good evening";

  return (
    <div className="page">
      <Head eyebrow={me?.org.name} title={`${hello}, ${me?.user.name.split(" ")[0]}`} sub="Here's how your seats are selling.">
        <Link className="btn solid" to="/events">
          New event <span className="chev">›››</span>
        </Link>
      </Head>

      <Checklist setup={o.setup} />

      <div className="grid stats">
        {[
          ["Revenue", money(o.totals.revenue_cents)],
          ["Seats sold", num(o.totals.seats_sold)],
          ["Holding now", num(o.totals.active_holds)],
          ["Events", num(o.totals.events)],
        ].map(([k, v]) => (
          <div className="card stat" key={k}>
            <span className="eyebrow">{k}</span>
            <b>{v}</b>
          </div>
        ))}
      </div>

      <div className="grid two">
        <div className="card">
          <h3>Seats sold · last 14 days</h3>
          <div className="bars" aria-label="Seats sold per day">
            {o.series.map((s) => (
              <div key={s.day} title={`${s.day}: ${s.seats} seats`}>
                <i className={Number(s.seats) ? "" : "zero"} style={{ height: `${(Number(s.seats) / max) * 100}%` }} />
                <span>{new Date(s.day).getDate()}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="card">
          <h3>Recent bookings</h3>
          {o.recent.length ? (
            <table className="table">
              <tbody>
                {o.recent.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <div>{r.event}</div>
                      <div className="muted" style={{ fontSize: 12 }}>{when(r.created_at)}</div>
                    </td>
                    <td className="r">{r.seats} seat{r.seats === 1 ? "" : "s"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty title="No bookings yet">
              <span>They'll show up here the moment a fan checks out.</span>
            </Empty>
          )}
        </div>
      </div>

      <div className="card row" style={{ justifyContent: "space-between" }}>
        <div>
          <div className="eyebrow">Usage · {usage.month}</div>
          <div style={{ marginTop: 6, fontSize: 15 }}>
            <b>{num(usage.seats)}</b> seats booked through Stalla this month <span className="pill tan" style={{ marginLeft: 8 }}>{usage.plan}</span>
          </div>
        </div>
        {o.totals.events === 0 && (
          <button className="link" onClick={() => nav("/developers")}>
            Get your API keys
          </button>
        )}
      </div>
    </div>
  );
}
