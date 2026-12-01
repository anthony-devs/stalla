import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { DASH, GITHUB } from "./config";

export function useTheme() {
  const [theme, setTheme] = useState<"light" | "dark">(() => (document.documentElement.dataset.theme as "light" | "dark") ?? "dark");
  const toggle = () => {
    const next = theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("stalla-theme", next);
    } catch {
      /* storage blocked */
    }
    setTheme(next);
    window.dispatchEvent(new CustomEvent("stalla-theme", { detail: next }));
  };
  return { theme, toggle };
}

/** Follows the page theme, for components that need to pass it down (the widget). */
export function usePageTheme() {
  const [t, setT] = useState<"light" | "dark">(() => (document.documentElement.dataset.theme as "light" | "dark") ?? "dark");
  useEffect(() => {
    const on = (e: Event) => setT((e as CustomEvent).detail);
    window.addEventListener("stalla-theme", on);
    return () => window.removeEventListener("stalla-theme", on);
  }, []);
  return t;
}

export const Logo = ({ size = 28 }: { size?: number }) => (
  <span className="logo" style={{ width: size, height: size }}>
    <svg width={size * 0.58} height={size * 0.58} viewBox="0 0 32 32">
      <path d="M6 21c5-10 15-10 20 0" stroke="#17171d" strokeWidth="4" fill="none" strokeLinecap="round" />
    </svg>
  </span>
);

export const Arrow = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

/** The solid call-to-action bar: label, then a round arrow and chevrons. */
export function Cta({ to, href, children, ghost }: { to?: string; href?: string; children: ReactNode; ghost?: boolean }) {
  const inner = (
    <>
      <span>{children}</span>
      <i className="cta-go">
        <Arrow />
      </i>
      <b className="cta-chev" aria-hidden>
        ›››
      </b>
    </>
  );
  const cls = `cta${ghost ? " ghost" : ""}`;
  return to ? (
    <Link to={to} className={cls}>
      {inner}
    </Link>
  ) : (
    <a href={href} className={cls}>
      {inner}
    </a>
  );
}

export function Reveal({ children, delay = 0, className = "" }: { children: ReactNode; delay?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return setShown(true);
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting) {
          setShown(true);
          io.disconnect();
        }
      },
      { threshold: 0.12 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className={`reveal ${shown ? "in" : ""} ${className}`} style={{ transitionDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

const TOKEN = /(\/\/.*|#.*$)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|\b(const|let|await|async|import|from|new|return|if|export|function|curl|true|false|null)\b|(<\/?[a-zA-Z][\w-]*|\/?>)/gm;

function highlight(code: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of code.matchAll(TOKEN)) {
    if (m.index! > last) out.push(code.slice(last, m.index));
    const cls = m[1] ? "tk-c" : m[2] ? "tk-s" : m[3] ? "tk-k" : "tk-t";
    out.push(
      <span key={m.index} className={cls}>
        {m[0]}
      </span>,
    );
    last = m.index! + m[0].length;
  }
  out.push(code.slice(last));
  return out;
}

export function Code({ code, label }: { code: string; label?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="code">
      <div className="code-bar">
        <span>{label}</span>
        <button
          onClick={() => {
            void navigator.clipboard?.writeText(code).then(() => {
              setOk(true);
              setTimeout(() => setOk(false), 1400);
            });
          }}
        >
          {ok ? "Copied" : "Copy"}
        </button>
      </div>
      <pre>
        <code>{highlight(code)}</code>
      </pre>
    </div>
  );
}

export function Tabs({ tabs }: { tabs: { name: string; code: string; label?: string }[] }) {
  const [i, setI] = useState(0);
  return (
    <div className="tabs">
      <div className="tab-row" role="tablist">
        {tabs.map((t, k) => (
          <button key={t.name} role="tab" aria-selected={k === i} className={k === i ? "on" : ""} onClick={() => setI(k)}>
            {t.name}
          </button>
        ))}
      </div>
      <Code code={tabs[i]!.code} label={tabs[i]!.label} />
    </div>
  );
}

export function Nav() {
  const { theme, toggle } = useTheme();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname]);
  useEffect(() => {
    const on = () => setScrolled(scrollY > 8);
    on();
    addEventListener("scroll", on, { passive: true });
    return () => removeEventListener("scroll", on);
  }, []);
  return (
    <header className={`nav ${scrolled ? "scrolled" : ""} ${open ? "open" : ""}`}>
      <div className="nav-in">
        <Link to="/" className="brand" aria-label="Stalla home">
          <Logo />
          STALLA
        </Link>
        <nav className="nav-links" aria-label="Main">
          <NavLink to="/demo">Live demo</NavLink>
          <NavLink to="/docs">Docs</NavLink>
          <NavLink to="/pricing">Pricing</NavLink>
          <NavLink to="/security">Security</NavLink>
        </nav>
        <div className="nav-right">
          <button className="icon-btn" onClick={toggle} aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}>
            {theme === "light" ? (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
              </svg>
            ) : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <circle cx="12" cy="12" r="4.5" />
                <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
              </svg>
            )}
          </button>
          <a className="link hide-sm" href={`${DASH}/login`}>
            Sign in
          </a>
          <a className="pill solid" href={`${DASH}/signup`}>
            Get started
          </a>
          <button className="icon-btn burger" onClick={() => setOpen(!open)} aria-label="Menu" aria-expanded={open}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d={open ? "M6 6l12 12M18 6L6 18" : "M4 8h16M4 16h16"} />
            </svg>
          </button>
        </div>
      </div>
      <div className="nav-sheet">
        <NavLink to="/demo">Live demo</NavLink>
        <NavLink to="/docs">Docs</NavLink>
        <NavLink to="/pricing">Pricing</NavLink>
        <NavLink to="/security">Security</NavLink>
        <a href={`${DASH}/login`}>Sign in</a>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="foot">
      <div className="foot-in">
        <div className="foot-brand">
          <Link to="/" className="brand">
            <Logo />
            STALLA
          </Link>
          <p>Seat maps with a view from every seat. A product of AskPinda.</p>
        </div>
        <div>
          <h4>Product</h4>
          <Link to="/demo">Live demo</Link>
          <Link to="/pricing">Pricing</Link>
          <a href={`${DASH}/try`}>Try the dashboard</a>
          <a href={`${DASH}/signup`}>Create an account</a>
        </div>
        <div>
          <h4>Developers</h4>
          <Link to="/docs/tutorial">Tutorial</Link>
          <Link to="/docs">Documentation</Link>
          <Link to="/docs/api">API reference</Link>
          <a href="/openapi.json">OpenAPI spec</a>
          <a href={GITHUB} target="_blank" rel="noopener">
            GitHub
          </a>
        </div>
        <div>
          <h4>Company</h4>
          <Link to="/security">Security</Link>
          <Link to="/privacy">Privacy</Link>
          <Link to="/terms">Terms</Link>
          <a href="mailto:hello@askpinda.com">hello@askpinda.com</a>
        </div>
      </div>
      <div className="foot-base">
        <span>© {new Date().getFullYear()} AskPinda</span>
        <a href="https://askpinda.com" target="_blank" rel="noopener">
          askpinda.com
        </a>
      </div>
    </footer>
  );
}
