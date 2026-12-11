import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, NavLink, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { api, onWaking } from "./api";
import { Audit } from "./pages/Audit";
import { AcceptInvite, Forgot, Login, Reset, Signup, Try } from "./pages/Auth";
import { BillingPage } from "./pages/Billing";
import { Settings } from "./pages/Settings";
import { Venues } from "./pages/Venues";
import { SITE } from "./config";
import { Tour, tourSeen } from "./Tour";
import { Bookings } from "./pages/Bookings";
import { Developers } from "./pages/Developers";
import { EventDetail } from "./pages/EventDetail";
import { Events } from "./pages/Events";
import { Overview } from "./pages/Overview";
import { Team } from "./pages/Team";
import { MeCtx, can, useMe, type Me } from "./session";
import "./styles.css";
import { Icon, ToastProvider } from "./ui";

function useTheme() {
  const mq = matchMedia("(prefers-color-scheme: light)");
  const [picked, setPicked] = useState<string | null>(() => {
    try {
      return localStorage.getItem("stalla-theme");
    } catch {
      return null;
    }
  });
  useEffect(() => {
    const apply = () => (document.documentElement.dataset.theme = picked ?? (mq.matches ? "light" : "dark"));
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [picked]);
  return () => {
    const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    try {
      localStorage.setItem("stalla-theme", next);
    } catch {
      /* storage blocked */
    }
    setPicked(next);
  };
}

function Shell({ children }: { children: React.ReactNode }) {
  const { me } = useMe();
  const nav = useNavigate();
  const toggle = useTheme();
  const [tour, setTour] = useState(false);
  useEffect(() => {
    if (!tourSeen()) {
      const t = setTimeout(() => setTour(true), 700);
      return () => clearTimeout(t);
    }
  }, []);
  const links = [
    { to: "/", label: "Overview", icon: Icon.home, end: true },
    { to: "/events", label: "Events", icon: Icon.events },
    { to: "/venues", label: "Venues", icon: Icon.venue },
    { to: "/bookings", label: "Bookings", icon: Icon.tickets },
    ...(can(me, "developer") ? [{ to: "/developers", label: "Developers", icon: Icon.code }] : []),
    { to: "/team", label: "Team", icon: Icon.team },
    ...(can(me, "admin") ? [{ to: "/audit", label: "Audit log", icon: Icon.log }] : []),
    ...(can(me, "owner") ? [{ to: "/billing", label: "Billing", icon: Icon.card }] : []),
  ];
  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">
          <span className="logo">
            <Icon.logo />
          </span>
          STALLA
        </div>
        <div className="org">
          <b>{me?.org.name}</b>
          <span>
            {me?.user.name} · {me?.user.role}
          </span>
        </div>
        <nav className="nav">
          {links.map((l) => (
            <NavLink key={l.to} to={l.to} end={l.end} data-tour={l.to}>
              <l.icon />
              {l.label}
            </NavLink>
          ))}
        </nav>
        <div className="side-foot nav">
          <NavLink to="/settings" data-tour="/settings">
            <Icon.cog /> Settings
          </NavLink>
          <a href="#" onClick={(e) => (e.preventDefault(), setTour(true))}>
            <Icon.play /> Take the tour
          </a>
          <a href={`${SITE}/docs`} target="_blank" rel="noopener">
            <Icon.book /> Docs
          </a>
          <a href="#" onClick={(e) => (e.preventDefault(), toggle())}>
            <Icon.sun /> Theme
          </a>
          <a
            href="#"
            onClick={async (e) => {
              e.preventDefault();
              await api("/auth/logout", { method: "POST" }).catch(() => {});
              nav("/login");
              location.reload();
            }}
          >
            <Icon.out /> Sign out
          </a>
        </div>
      </aside>
      <Tour open={tour} onClose={() => setTour(false)} />
      <main className="main">
        {me?.org.demo && (
          <div className="demo-banner">
            <span>You're in a demo account with sample data. It's deleted after a day.</span>
            <button
              className="link"
              onClick={async () => {
                await api("/auth/logout", { method: "POST" }).catch(() => {});
                location.href = "/signup";
              }}
            >
              Create your own free account
            </button>
          </div>
        )}
        {children}
      </main>
    </div>
  );
}

/** Shown while the demo database wakes from idle. Requests retry by themselves. */
function WakeNotice({ full }: { full?: boolean }) {
  const [on, setOn] = useState(false);
  useEffect(() => onWaking(setOn), []);
  if (!on && !full) return null;
  return (
    <div className={full ? "wake full" : "wake"} role="status">
      <span className="spin" />
      <div>
        <b>{on ? "Waking up the demo" : "Loading"}</b>
        {on && <div className="muted">The demo database sleeps when nobody is using it. Starting it takes 1 to 3 minutes. This page carries on by itself.</div>}
      </div>
    </div>
  );
}

function App() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  useTheme();
  const refresh = async () => setMe(await api<Me>("/me").catch(() => null));
  useEffect(() => {
    void refresh();
  }, []);
  if (me === undefined) return <WakeNotice full />;
  const authed = (el: React.ReactNode) => (me ? <Shell>{el}</Shell> : <Navigate to="/login" replace />);
  return (
    <MeCtx.Provider value={{ me, refresh }}>
      <WakeNotice />
      <Routes>
        <Route path="/login" element={me ? <Navigate to="/" replace /> : <Login />} />
        <Route path="/signup" element={me ? <Navigate to="/" replace /> : <Signup />} />
        <Route path="/forgot" element={me ? <Navigate to="/" replace /> : <Forgot />} />
        <Route path="/reset/:token" element={<Reset />} />
        <Route path="/try" element={me ? <Navigate to="/" replace /> : <Try />} />
        <Route path="/invite/:token" element={<AcceptInvite />} />
        <Route path="/" element={authed(<Overview />)} />
        <Route path="/events" element={authed(<Events />)} />
        <Route path="/events/:id" element={authed(<EventDetail />)} />
        <Route path="/venues" element={authed(<Venues />)} />
        <Route path="/billing" element={authed(<BillingPage />)} />
        <Route path="/settings" element={authed(<Settings />)} />
        <Route path="/bookings" element={authed(<Bookings />)} />
        <Route path="/developers" element={authed(<Developers />)} />
        <Route path="/team" element={authed(<Team />)} />
        <Route path="/audit" element={authed(<Audit />)} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </MeCtx.Provider>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <App />
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>,
);
