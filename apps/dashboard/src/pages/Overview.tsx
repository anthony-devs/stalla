import { Link, useNavigate } from "react-router-dom";
import { api, money, num, when } from "../api";
import { useMe } from "../session";
import { Empty, Head, Loading, useLoad } from "../ui";

interface OverviewData {
  totals: { events: number; seats_sold: number; active_holds: number; revenue_cents: number };
  series: { day: string; seats: number }[];
  recent: { id: string; created_at: string; seats: number; event: string }[];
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
