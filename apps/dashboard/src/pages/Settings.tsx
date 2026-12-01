import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { api } from "../api";
import { useMe } from "../session";
import { Copy, Head, useToast } from "../ui";

export function Settings() {
  const { me, refresh } = useMe();
  const toast = useToast();
  const [setup, setSetup] = useState<{ secret: string; otpauth: string; qr: string } | null>(null);
  const [code, setCode] = useState("");
  const [off, setOff] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!setup && !off) setCode("");
  }, [setup, off]);

  const start = async () => {
    try {
      const s = await api<{ secret: string; otpauth: string }>("/me/2fa/setup", { method: "POST" });
      setSetup({ ...s, qr: await QRCode.toDataURL(s.otpauth, { margin: 1, width: 192, color: { dark: "#17171d", light: "#ffffff" } }) });
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  const submit = async (path: "enable" | "disable") => {
    setBusy(true);
    try {
      await api(`/me/2fa/${path}`, { method: "POST", body: { code } });
      toast(path === "enable" ? "Two-step sign-in is on" : "Two-step sign-in is off");
      setSetup(null);
      setOff(false);
      await refresh();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <Head eyebrow="Account" title="Settings" sub={me?.user.email} />
      <div className="card" style={{ display: "grid", gap: 14 }}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h3 style={{ margin: 0 }}>Two-step sign-in</h3>
          <span className={`pill ${me?.user.twoFactor ? "good" : ""}`}>{me?.user.twoFactor ? "On" : "Off"}</span>
        </div>
        <p className="muted" style={{ margin: 0, maxWidth: 560 }}>
          Ask for a code from an authenticator app (1Password, Google Authenticator, Authy) when you sign in, so a stolen password isn't enough.
        </p>
        {me?.org.demo && <div className="callout">Demo accounts can't turn this on. Create a real account to try it.</div>}
        {!me?.org.demo && !me?.user.twoFactor && !setup && (
          <div>
            <button className="btn solid" onClick={start}>Set up two-step sign-in</button>
          </div>
        )}
        {setup && (
          <div className="twofa">
            <img src={setup.qr} width={192} height={192} alt="QR code for your authenticator app" />
            <div className="form" style={{ flex: 1, minWidth: 220 }}>
              <p style={{ margin: 0 }}>Scan this with your authenticator app, then enter the 6-digit code it shows.</p>
              <div className="secret mono" style={{ fontSize: 12 }}>
                <span style={{ flex: 1 }}>{setup.secret}</span>
                <Copy text={setup.secret} />
              </div>
              <input className="input mono" inputMode="numeric" placeholder="123456" maxLength={8} value={code} onChange={(e) => setCode(e.target.value.replace(/\s/g, ""))} aria-label="6-digit code" />
              <div className="row">
                <button className="btn solid" disabled={busy || code.length < 6} onClick={() => submit("enable")}>Turn on</button>
                <button className="btn line" onClick={() => setSetup(null)}>Cancel</button>
              </div>
            </div>
          </div>
        )}
        {me?.user.twoFactor && !off && (
          <div>
            <button className="btn danger" onClick={() => setOff(true)}>Turn off</button>
          </div>
        )}
        {off && (
          <div className="row">
            <input className="input mono" style={{ width: 160 }} inputMode="numeric" placeholder="Current code" maxLength={8} value={code} onChange={(e) => setCode(e.target.value.replace(/\s/g, ""))} aria-label="Current 6-digit code" />
            <button className="btn danger" disabled={busy || code.length < 6} onClick={() => submit("disable")}>Confirm turn off</button>
            <button className="btn line" onClick={() => setOff(false)}>Cancel</button>
          </div>
        )}
      </div>
    </div>
  );
}
