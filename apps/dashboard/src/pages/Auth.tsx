import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { useMe } from "../session";
import { Copy, Icon, useToast } from "../ui";

function Art() {
  // A small seat grid in the brand palette, same states as the widget.
  const cells = Array.from({ length: 112 }, (_, i) => {
    const r = (i * 7919) % 100;
    return r < 30 ? "s" : r < 34 ? "h" : i === 47 || i === 48 ? "m" : "";
  });
  return (
    <div className="auth-art">
      <div className="brand" style={{ padding: 0 }}>
        <span className="logo">
          <Icon.logo />
        </span>
        STALLA
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
        <div className="seats">
          {cells.map((c, i) => (
            <i key={i} className={c} />
          ))}
        </div>
        <h1>Sell every seat. Show every view.</h1>
        <p className="muted" style={{ margin: 0, maxWidth: 420 }}>
          The seat map your fans actually enjoy, with holds that never double-book and a view from every seat.
        </p>
      </div>
      <span className="eyebrow">A product by AskPinda</span>
    </div>
  );
}

function Frame({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <div className="auth">
      <Art />
      <div className="auth-form">
        <div className="box">
          <div>
            <h1 className="title">{title}</h1>
            <p className="sub">{sub}</p>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}

function useSubmit() {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  return {
    busy,
    run: (fn: () => Promise<void>) => async (e: FormEvent) => {
      e.preventDefault();
      setBusy(true);
      try {
        await fn();
      } catch (err) {
        toast((err as Error).message, true);
      } finally {
        setBusy(false);
      }
    },
  };
}

export function Login() {
  const { refresh } = useMe();
  const nav = useNavigate();
  const { busy, run } = useSubmit();
  const [f, setF] = useState({ email: "", password: "" });
  return (
    <Frame title="Sign in" sub="Welcome back to your box office.">
      <form className="form" onSubmit={run(async () => {
        await api("/auth/login", { method: "POST", body: f });
        await refresh();
        nav("/");
      })}>
        <div className="field">
          <label htmlFor="email">Work email</label>
          <input id="email" className="input" type="email" autoComplete="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="pw">Password</label>
          <input id="pw" className="input" type="password" autoComplete="current-password" required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
        </div>
        <button className="btn solid" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"} <span className="chev">›››</span>
        </button>
      </form>
      <p className="muted" style={{ margin: 0 }}>
        New to Stalla? <Link className="link" to="/signup">Create an account</Link>
      </p>
    </Frame>
  );
}

export function Signup() {
  const { refresh } = useMe();
  const nav = useNavigate();
  const { busy, run } = useSubmit();
  const [f, setF] = useState({ name: "", email: "", password: "", orgName: "" });
  const [keys, setKeys] = useState<{ publicKey: string; secretKey: string } | null>(null);

  if (keys)
    return (
      <Frame title="Your API keys" sub="Save the secret key now. For your safety we only show it once.">
        <div className="field">
          <label>Public key · safe in the browser</label>
          <div className="secret mono">
            <span style={{ flex: 1 }}>{keys.publicKey}</span>
            <Copy text={keys.publicKey} />
          </div>
        </div>
        <div className="field">
          <label>Secret key · keep on your server</label>
          <div className="secret mono">
            <span style={{ flex: 1 }}>{keys.secretKey}</span>
            <Copy text={keys.secretKey} />
          </div>
        </div>
        <button className="btn solid" onClick={async () => (await refresh(), nav("/"))}>
          Go to dashboard <span className="chev">›››</span>
        </button>
      </Frame>
    );

  return (
    <Frame title="Create account" sub="Test keys are ready the moment you sign up.">
      <form className="form" onSubmit={run(async () => {
        const out = await api<{ keys: { publicKey: string; secretKey: string } }>("/auth/signup", { method: "POST", body: f });
        setKeys(out.keys);
      })}>
        <div className="field">
          <label htmlFor="org">Company or venue</label>
          <input id="org" className="input" required value={f.orgName} onChange={(e) => setF({ ...f, orgName: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="name">Your name</label>
          <input id="name" className="input" autoComplete="name" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="email">Work email</label>
          <input id="email" className="input" type="email" autoComplete="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="pw">Password · 10+ characters</label>
          <input id="pw" className="input" type="password" autoComplete="new-password" minLength={10} required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
        </div>
        <button className="btn solid" disabled={busy}>
          {busy ? "Creating…" : "Create account"} <span className="chev">›››</span>
        </button>
      </form>
      <p className="muted" style={{ margin: 0 }}>
        Already have one? <Link className="link" to="/login">Sign in</Link>
      </p>
    </Frame>
  );
}

export function AcceptInvite() {
  const { token = "" } = useParams();
  const { refresh } = useMe();
  const nav = useNavigate();
  const { busy, run } = useSubmit();
  const [f, setF] = useState({ name: "", password: "" });
  return (
    <Frame title="Join your team" sub="Set your name and password to accept the invite.">
      <form className="form" onSubmit={run(async () => {
        await api("/auth/accept-invite", { method: "POST", body: { token, ...f } });
        await refresh();
        nav("/");
      })}>
        <div className="field">
          <label htmlFor="name">Your name</label>
          <input id="name" className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="pw">Password · 10+ characters</label>
          <input id="pw" className="input" type="password" minLength={10} required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
        </div>
        <button className="btn solid" disabled={busy}>
          Accept invite <span className="chev">›››</span>
        </button>
      </form>
    </Frame>
  );
}
