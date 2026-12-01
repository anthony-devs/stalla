import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, num, when } from "../api";
import { can, useMe } from "../session";
import { Empty, Head, Loading, Modal, useLoad, useToast } from "../ui";

interface EventRow {
  id: string;
  name: string;
  starts_at: string;
  venue: string;
  seats: number;
  sold: number;
  held: number;
}

export function Events() {
  const { me } = useMe();
  const nav = useNavigate();
  const toast = useToast();
  const { data, error, reload } = useLoad(() => api<{ data: EventRow[] }>("/events"));
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const venues = useLoad(() => api<{ data: { id: string; name: string; seats: number }[] }>("/venues"));
  const [f, setF] = useState({ name: "", date: "", venueId: "", venueName: "Main Arena", maxSeats: 8 });

  const firstVenue = venues.data?.data[0]?.id;
  const openModal = () => (setF((x) => ({ ...x, venueId: x.venueId || firstVenue || "" })), setOpen(true));

  const create = async () => {
    setBusy(true);
    try {
      const ev = await api<{ id: string }>("/events", {
        method: "POST",
        body: { name: f.name, startsAt: new Date(f.date).toISOString(), ...(f.venueId ? { venueId: f.venueId } : { venueName: f.venueName }), maxSeats: f.maxSeats },
      });
      toast("Event created");
      setOpen(false);
      reload();
      nav(`/events/${ev.id}`);
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <Head eyebrow="Box office" title="Events" sub="Every event gets its own live seat map and prices.">
        {can(me, "admin") && (
          <button className="btn solid" onClick={openModal}>
            New event <span className="chev">›››</span>
          </button>
        )}
      </Head>

      {error ? (
        <Empty title="Couldn't load events">{error}</Empty>
      ) : !data ? (
        <Loading />
      ) : data.data.length === 0 ? (
        <div className="card">
          <Empty title="No events yet">
            <span>Create your first event and it goes on sale with a ready-made arena layout.</span>
            {can(me, "admin") && (
              <button className="btn line" onClick={openModal}>
                Create event
              </button>
            )}
          </Empty>
        </div>
      ) : (
        <div className="card scroll-x">
          <table className="table">
            <thead>
              <tr>
                <th>Event</th>
                <th className="hide-sm">Date</th>
                <th>Sold</th>
                <th className="r hide-sm">Holding</th>
              </tr>
            </thead>
            <tbody>
              {data.data.map((e) => {
                const pct = e.seats ? (Number(e.sold) / Number(e.seats)) * 100 : 0;
                return (
                  <tr key={e.id} className="click" onClick={() => nav(`/events/${e.id}`)}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{e.name}</div>
                      <div className="muted" style={{ fontSize: 12 }}>{e.venue}</div>
                    </td>
                    <td className="hide-sm muted">{when(e.starts_at)}</td>
                    <td style={{ minWidth: 160 }}>
                      <div className="row" style={{ gap: 10, flexWrap: "nowrap" }}>
                        <div className="meter" style={{ flex: 1 }}>
                          <i style={{ width: `${pct}%`, background: "var(--select)" }} />
                        </div>
                        <span className="mono">{pct.toFixed(0)}%</span>
                      </div>
                      <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                        {num(e.sold)} of {num(e.seats)}
                      </div>
                    </td>
                    <td className="r hide-sm">{num(e.held)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {open && (
        <Modal title="New event" onClose={() => setOpen(false)}>
          <div className="form">
            <div className="field">
              <label htmlFor="n">Event name</label>
              <input id="n" className="input" placeholder="Hawks vs Owls" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="d">Date and time</label>
              <input id="d" className="input" type="datetime-local" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="v">Venue</label>
              <select id="v" className="select" value={f.venueId} onChange={(e) => setF({ ...f, venueId: e.target.value })}>
                {(venues.data?.data ?? []).map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} · {num(v.seats)} seats
                  </option>
                ))}
                <option value="">New standard arena…</option>
              </select>
            </div>
            {!f.venueId && (
              <div className="field">
                <label htmlFor="vn">New venue name</label>
                <input id="vn" className="input" value={f.venueName} onChange={(e) => setF({ ...f, venueName: e.target.value })} />
              </div>
            )}
            <div className="field">
              <label htmlFor="m">Max seats per order</label>
              <select id="m" className="select" value={f.maxSeats} onChange={(e) => setF({ ...f, maxSeats: Number(e.target.value) })}>
                {[2, 4, 6, 8, 10, 12].map((n) => (
                  <option key={n} value={n}>
                    {n} seats
                  </option>
                ))}
              </select>
            </div>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>
              Want a different layout? <Link className="link" to="/venues" onClick={() => setOpen(false)}>Build a venue</Link>, with AI setup if you like.
            </p>
            <div className="row" style={{ justifyContent: "flex-end" }}>
              <button className="btn line" onClick={() => setOpen(false)}>
                Cancel
              </button>
              <button className="btn solid" disabled={busy || !f.name || !f.date} onClick={create}>
                {busy ? "Creating…" : "Create event"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
