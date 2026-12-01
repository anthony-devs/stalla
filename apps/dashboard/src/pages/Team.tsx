import { useState } from "react";
import { api, when } from "../api";
import { can, useMe } from "../session";
import { Copy, Head, Loading, Modal, useLoad, useToast } from "../ui";

interface Member {
  id: string;
  name: string;
  email: string;
  role: string;
  created_at: string;
}
interface Invite {
  id: string;
  email: string;
  role: string;
  expires_at: string;
}

const ROLES = [
  ["admin", "Admin", "Events, prices, keys and team"],
  ["developer", "Developer", "Keys and webhooks"],
  ["viewer", "Viewer", "Read-only"],
] as const;

export function Team() {
  const { me } = useMe();
  const toast = useToast();
  const { data, reload } = useLoad(() => api<{ members: Member[]; invites: Invite[] }>("/team"));
  const [invite, setInvite] = useState<{ email: string; role: string } | null>(null);
  const [link, setLink] = useState<string | null>(null);

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast(ok);
      reload();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };

  return (
    <div className="page">
      <Head eyebrow="Organisation" title="Team" sub="Everyone who can see or run your box office.">
        {can(me, "admin") && (
          <button className="btn solid" onClick={() => setInvite({ email: "", role: "viewer" })}>
            Invite <span className="chev">›››</span>
          </button>
        )}
      </Head>

      {!data ? (
        <Loading />
      ) : (
        <>
          <div className="card scroll-x">
            <table className="table">
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Role</th>
                  <th className="r hide-sm">Joined</th>
                  <th className="r" />
                </tr>
              </thead>
              <tbody>
                {data.members.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{m.name}{m.id === me?.user.id ? " (you)" : ""}</div>
                      <div className="muted" style={{ fontSize: 12 }}>{m.email}</div>
                    </td>
                    <td>
                      {can(me, "owner") && m.role !== "owner" ? (
                        <select
                          className="select"
                          style={{ height: 34, width: 140 }}
                          value={m.role}
                          aria-label={`Role for ${m.name}`}
                          onChange={(e) => act(() => api(`/team/${m.id}`, { method: "PATCH", body: { role: e.target.value } }), "Role updated")}
                        >
                          {ROLES.map(([v, l]) => (
                            <option key={v} value={v}>{l}</option>
                          ))}
                        </select>
                      ) : (
                        <span className={`pill ${m.role === "owner" ? "tan" : ""}`} style={{ textTransform: "capitalize" }}>{m.role}</span>
                      )}
                    </td>
                    <td className="r hide-sm muted">{when(m.created_at)}</td>
                    <td className="r">
                      {can(me, "admin") && m.role !== "owner" && m.id !== me?.user.id && (
                        <button className="btn danger sm" onClick={() => act(() => api(`/team/${m.id}`, { method: "DELETE" }), "Member removed")}>
                          Remove
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data.invites.length > 0 && (
            <div className="card">
              <h3>Pending invites</h3>
              <table className="table">
                <tbody>
                  {data.invites.map((i) => (
                    <tr key={i.id}>
                      <td>{i.email}</td>
                      <td><span className="pill" style={{ textTransform: "capitalize" }}>{i.role}</span></td>
                      <td className="r muted hide-sm">Expires {when(i.expires_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {invite && (
        <Modal title="Invite a teammate" onClose={() => setInvite(null)}>
          <div className="form">
            <div className="field">
              <label htmlFor="ie">Email</label>
              <input id="ie" className="input" type="email" value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} />
            </div>
            <div className="field">
              <label>Role</label>
              <div className="grid" style={{ gap: 8 }}>
                {ROLES.map(([v, l, d]) => (
                  <button
                    key={v}
                    className="card"
                    style={{ padding: "12px 14px", textAlign: "left", borderColor: invite.role === v ? "var(--select)" : undefined }}
                    onClick={() => setInvite({ ...invite, role: v })}
                  >
                    <div style={{ fontWeight: 600 }}>{l}</div>
                    <div className="muted" style={{ fontSize: 12.5 }}>{d}</div>
                  </button>
                ))}
              </div>
            </div>
            <div className="row" style={{ justifyContent: "flex-end" }}>
              <button className="btn line" onClick={() => setInvite(null)}>Cancel</button>
              <button
                className="btn solid"
                disabled={!invite.email}
                onClick={() =>
                  act(async () => {
                    const res = await api<{ token: string }>("/team/invites", { method: "POST", body: invite });
                    setInvite(null);
                    setLink(`${location.origin}/invite/${res.token}`);
                  }, "Invite created")
                }
              >
                Create invite
              </button>
            </div>
          </div>
        </Modal>
      )}

      {link && (
        <Modal title="Invite link" onClose={() => setLink(null)}>
          <p className="muted" style={{ margin: 0 }}>Send this link to your teammate. It works once and expires in 7 days.</p>
          <div className="secret mono">
            <span style={{ flex: 1 }}>{link}</span>
            <Copy text={link} />
          </div>
          <button className="btn solid" onClick={() => setLink(null)}>Done</button>
        </Modal>
      )}
    </div>
  );
}
