import { useState } from "react";
import { ago, api, when } from "../api";
import { can, useMe } from "../session";
import { Copy, Empty, Head, Loading, Modal, useLoad, useToast } from "../ui";

interface Key {
  id: string;
  kind: "public" | "secret";
  mode: "test" | "live";
  prefix: string;
  label: string | null;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}
interface Hook {
  id: string;
  url: string;
  events: string[];
  ok_7d: number;
  failing_7d: number;
}
interface Delivery {
  id: string;
  event_type: string;
  attempts: number;
  delivered_at: string | null;
  last_error: string | null;
  created_at: string;
}

const EVENTS = ["hold.created", "hold.released", "hold.expired", "booking.confirmed"];

export function Developers() {
  const { me } = useMe();
  const toast = useToast();
  const keys = useLoad(() => api<{ data: Key[] }>("/keys"));
  const hooks = useLoad(() => api<{ data: Hook[] }>("/webhooks"));
  const [newKey, setNewKey] = useState<{ kind: "public" | "secret"; mode: "test" | "live"; label: string } | null>(null);
  const [shown, setShown] = useState<{ title: string; value: string } | null>(null);
  const [newHook, setNewHook] = useState<{ url: string; events: string[] } | null>(null);
  const [logs, setLogs] = useState<Hook | null>(null);
  const deliveries = useLoad(() => (logs ? api<{ data: Delivery[] }>(`/webhooks/${logs.id}/deliveries`) : Promise.resolve({ data: [] })), [logs?.id]);

  const call = async (fn: () => Promise<void>, ok: string) => {
    try {
      await fn();
      toast(ok);
    } catch (e) {
      toast((e as Error).message, true);
    }
  };

  return (
    <div className="page">
      <Head eyebrow="Developers" title="Keys & webhooks" sub="Public keys go in the browser. Secret keys stay on your server." />

      <div className="card scroll-x">
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 14 }}>
          <h3 style={{ margin: 0 }}>API keys</h3>
          {can(me, "admin") && (
            <button className="btn solid sm" onClick={() => setNewKey({ kind: "public", mode: "test", label: "" })}>
              Create key
            </button>
          )}
        </div>
        {!keys.data ? (
          <Loading />
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Key</th>
                <th>Type</th>
                <th className="hide-sm">Last used</th>
                <th className="r" />
              </tr>
            </thead>
            <tbody>
              {keys.data.data.map((k) => (
                <tr key={k.id} style={{ opacity: k.revoked_at ? 0.45 : 1 }}>
                  <td>
                    <div className="mono">{k.prefix}…</div>
                    <div className="muted" style={{ fontSize: 12 }}>{k.label ?? `Created ${when(k.created_at)}`}</div>
                  </td>
                  <td>
                    <div className="row" style={{ gap: 6 }}>
                      <span className="pill">{k.kind}</span>
                      <span className={`pill ${k.mode === "live" ? "good" : ""}`}>{k.mode}</span>
                    </div>
                  </td>
                  <td className="hide-sm muted">{ago(k.last_used_at)}</td>
                  <td className="r">
                    {k.revoked_at ? (
                      <span className="pill bad">Revoked</span>
                    ) : (
                      can(me, "admin") && (
                        <button
                          className="btn danger sm"
                          onClick={() => call(async () => (await api(`/keys/${k.id}`, { method: "DELETE" }), keys.reload()), "Key revoked")}
                        >
                          Revoke
                        </button>
                      )
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card scroll-x">
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 14 }}>
          <h3 style={{ margin: 0 }}>Webhooks</h3>
          <button className="btn solid sm" onClick={() => setNewHook({ url: "", events: ["booking.confirmed"] })}>
            Add endpoint
          </button>
        </div>
        {!hooks.data ? (
          <Loading />
        ) : hooks.data.data.length === 0 ? (
          <Empty title="No endpoints yet">
            <span>Get a signed POST to your server when seats are held, released or booked.</span>
          </Empty>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Endpoint</th>
                <th className="hide-sm">Events</th>
                <th>Last 7 days</th>
                <th className="r" />
              </tr>
            </thead>
            <tbody>
              {hooks.data.data.map((h) => (
                <tr key={h.id}>
                  <td className="mono" style={{ wordBreak: "break-all" }}>{h.url}</td>
                  <td className="hide-sm muted" style={{ fontSize: 12 }}>{h.events.join(", ")}</td>
                  <td>
                    <div className="row" style={{ gap: 6 }}>
                      <span className="pill good">{h.ok_7d} ok</span>
                      {Number(h.failing_7d) > 0 && <span className="pill bad">{h.failing_7d} failing</span>}
                    </div>
                  </td>
                  <td className="r">
                    <div className="row" style={{ justifyContent: "flex-end", gap: 8 }}>
                      <button className="btn line sm" onClick={() => setLogs(h)}>
                        Logs
                      </button>
                      <button
                        className="btn danger sm"
                        onClick={() => call(async () => (await api(`/webhooks/${h.id}`, { method: "DELETE" }), hooks.reload()), "Endpoint removed")}
                      >
                        Remove
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <h3>Verify a webhook (Node)</h3>
        <pre className="code mono">{`const [t, v1] = header.split(",").map((p) => p.split("=")[1]);
const expected = crypto.createHmac("sha256", WEBHOOK_SECRET)
  .update(\`\${t}.\${rawBody}\`).digest("hex");
const fresh = Math.abs(Date.now() / 1000 - Number(t)) < 300;
if (!fresh || !crypto.timingSafeEqual(Buffer.from(v1), Buffer.from(expected))) reject();`}</pre>
      </div>

      {newKey && (
        <Modal title="Create key" onClose={() => setNewKey(null)}>
          <div className="form">
            <div className="field">
              <label>Type</label>
              <div className="checks">
                {(["public", "secret"] as const).map((k) => (
                  <span key={k} className={`check${newKey.kind === k ? " on" : ""}`} onClick={() => setNewKey({ ...newKey, kind: k })}>
                    {k === "public" ? "Public (browser)" : "Secret (server)"}
                  </span>
                ))}
              </div>
            </div>
            <div className="field">
              <label>Mode</label>
              <div className="checks">
                {(["test", "live"] as const).map((m) => (
                  <span key={m} className={`check${newKey.mode === m ? " on" : ""}`} onClick={() => setNewKey({ ...newKey, mode: m })}>
                    {m === "test" ? "Test" : "Live (owner only)"}
                  </span>
                ))}
              </div>
            </div>
            <div className="field">
              <label htmlFor="kl">Label</label>
              <input id="kl" className="input" placeholder="e.g. Website, Mobile app" value={newKey.label} onChange={(e) => setNewKey({ ...newKey, label: e.target.value })} />
            </div>
            <div className="row" style={{ justifyContent: "flex-end" }}>
              <button className="btn line" onClick={() => setNewKey(null)}>Cancel</button>
              <button
                className="btn solid"
                onClick={() =>
                  call(async () => {
                    const res = await api<{ key: string }>("/keys", { method: "POST", body: { ...newKey, label: newKey.label || undefined } });
                    setNewKey(null);
                    setShown({ title: "Your new key", value: res.key });
                    keys.reload();
                  }, "Key created")
                }
              >
                Create
              </button>
            </div>
          </div>
        </Modal>
      )}

      {newHook && (
        <Modal title="Add endpoint" onClose={() => setNewHook(null)}>
          <div className="form">
            <div className="field">
              <label htmlFor="hu">Endpoint URL</label>
              <input id="hu" className="input mono" placeholder="https://yoursite.com/stalla/webhooks" value={newHook.url} onChange={(e) => setNewHook({ ...newHook, url: e.target.value })} />
            </div>
            <div className="field">
              <label>Events</label>
              <div className="checks">
                {EVENTS.map((ev) => {
                  const on = newHook.events.includes(ev);
                  return (
                    <span key={ev} className={`check${on ? " on" : ""}`} onClick={() => setNewHook({ ...newHook, events: on ? newHook.events.filter((x) => x !== ev) : [...newHook.events, ev] })}>
                      {ev}
                    </span>
                  );
                })}
              </div>
            </div>
            <div className="row" style={{ justifyContent: "flex-end" }}>
              <button className="btn line" onClick={() => setNewHook(null)}>Cancel</button>
              <button
                className="btn solid"
                disabled={!newHook.url || newHook.events.length === 0}
                onClick={() =>
                  call(async () => {
                    const res = await api<{ secret: string }>("/webhooks", { method: "POST", body: newHook });
                    setNewHook(null);
                    setShown({ title: "Signing secret", value: res.secret });
                    hooks.reload();
                  }, "Endpoint added")
                }
              >
                Add endpoint
              </button>
            </div>
          </div>
        </Modal>
      )}

      {shown && (
        <Modal title={shown.title} onClose={() => setShown(null)}>
          <p className="muted" style={{ margin: 0 }}>Copy it now. For your safety it won't be shown again.</p>
          <div className="secret mono">
            <span style={{ flex: 1 }}>{shown.value}</span>
            <Copy text={shown.value} />
          </div>
          <button className="btn solid" onClick={() => setShown(null)}>I've saved it</button>
        </Modal>
      )}

      {logs && (
        <Modal title="Delivery log" onClose={() => setLogs(null)}>
          <p className="mono muted" style={{ margin: 0, wordBreak: "break-all" }}>{logs.url}</p>
          {!deliveries.data ? (
            <Loading />
          ) : deliveries.data.data.length === 0 ? (
            <Empty title="Nothing sent yet" />
          ) : (
            <table className="table">
              <tbody>
                {deliveries.data.data.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <div className="mono">{d.event_type}</div>
                      <div className="muted" style={{ fontSize: 12 }}>{when(d.created_at)}{d.last_error ? ` · ${d.last_error}` : ""}</div>
                    </td>
                    <td className="r">
                      {d.delivered_at ? (
                        <span className="pill good">Delivered</span>
                      ) : (
                        <button className="btn line sm" onClick={() => call(async () => (await api(`/webhooks/deliveries/${d.id}/retry`, { method: "POST" }), deliveries.reload()), "Retry queued")}>
                          Retry
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Modal>
      )}
    </div>
  );
}
