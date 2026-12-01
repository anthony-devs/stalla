import { useEffect, useState } from "react";
import { api, when } from "../api";
import { Empty, Head, Loading } from "../ui";

interface Entry {
  id: number;
  actor_type: string;
  actor_label: string | null;
  action: string;
  target: string | null;
  meta: Record<string, unknown>;
  ip: string | null;
  created_at: string;
}

const LABEL: Record<string, string> = {
  "org.created": "Created the organisation",
  "user.login": "Signed in",
  "event.created": "Created an event",
  "event.prices_updated": "Changed prices",
  "booking.confirmed": "Confirmed a booking",
  "api_key.created": "Created an API key",
  "api_key.revoked": "Revoked an API key",
  "webhook.created": "Added a webhook",
  "webhook.deleted": "Removed a webhook",
  "member.invited": "Invited a teammate",
  "member.joined": "Joined the team",
  "member.role_changed": "Changed a role",
  "member.removed": "Removed a teammate",
};

export function Audit() {
  const [rows, setRows] = useState<Entry[] | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const [error, setError] = useState<string>();
  const load = async (before?: number) => {
    try {
      const res = await api<{ data: Entry[]; next: number | null }>(`/audit${before ? `?before=${before}` : ""}`);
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
      <Head eyebrow="Security" title="Audit log" sub="Who did what, and when. Kept for your records and reviews." />
      {error ? (
        <Empty title="Couldn't load the audit log">{error}</Empty>
      ) : !rows ? (
        <Loading />
      ) : (
        <div className="card scroll-x">
          <table className="table">
            <thead>
              <tr>
                <th>When</th>
                <th>Who</th>
                <th>What</th>
                <th className="r hide-sm">IP</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id}>
                  <td className="muted" style={{ whiteSpace: "nowrap" }}>{when(a.created_at)}</td>
                  <td>
                    <div>{a.actor_label ?? (a.actor_type === "api_key" ? "API key" : "System")}</div>
                    <div className="muted" style={{ fontSize: 12 }}>{a.actor_type.replace("_", " ")}</div>
                  </td>
                  <td>
                    <div>{LABEL[a.action] ?? a.action}</div>
                    {a.target && <div className="muted mono" style={{ fontSize: 12, wordBreak: "break-all" }}>{a.target}</div>}
                  </td>
                  <td className="r hide-sm mono muted">{a.ip ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {next && (
            <div className="row" style={{ justifyContent: "center", marginTop: 16 }}>
              <button className="btn line sm" onClick={() => load(next)}>Load more</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
