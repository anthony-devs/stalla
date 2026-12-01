import { useEffect, useState } from "react";
import { api, when } from "../api";
import { Empty, Head, Loading } from "../ui";

interface Booking {
  id: string;
  created_at: string;
  seat_ids: string[];
  external_ref: string | null;
  event: string;
}

export function Bookings() {
  const [rows, setRows] = useState<Booking[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<string>();

  const load = async (before?: string) => {
    try {
      const res = await api<{ data: Booking[]; next: string | null }>(`/bookings${before ? `?before=${encodeURIComponent(before)}` : ""}`);
      setRows((r) => (before && r ? [...r, ...res.data] : res.data));
      setNext(res.next);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="page">
      <Head eyebrow="Box office" title="Bookings" sub="Every confirmed order, newest first." />
      {error ? (
        <Empty title="Couldn't load bookings">{error}</Empty>
      ) : !rows ? (
        <Loading />
      ) : rows.length === 0 ? (
        <div className="card">
          <Empty title="No bookings yet">
            <span>Bookings appear here when your server confirms a hold after payment.</span>
          </Empty>
        </div>
      ) : (
        <div className="card scroll-x">
          <table className="table">
            <thead>
              <tr>
                <th>When</th>
                <th>Event</th>
                <th>Seats</th>
                <th className="r hide-sm">Your reference</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((b) => (
                <tr key={b.id}>
                  <td className="muted" style={{ whiteSpace: "nowrap" }}>{when(b.created_at)}</td>
                  <td>{b.event}</td>
                  <td>
                    <div className="row" style={{ gap: 6 }}>
                      {b.seat_ids.map((s) => (
                        <span key={s} className="pill mono">{s}</span>
                      ))}
                    </div>
                  </td>
                  <td className="r hide-sm mono muted">{b.external_ref ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {next && (
            <div className="row" style={{ justifyContent: "center", marginTop: 16 }}>
              <button className="btn line sm" onClick={() => load(next)}>
                Load more
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
