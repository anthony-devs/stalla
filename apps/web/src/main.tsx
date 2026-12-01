import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, Route, Routes, useLocation } from "react-router-dom";
import { Docs } from "./pages/Docs";
import { Demo } from "./pages/Demo";
import { Home } from "./pages/Home";
import { Legal } from "./pages/Legal";
import { Pricing } from "./pages/Pricing";
import { Security } from "./pages/Security";
import "./styles.css";
import { Footer, Nav } from "./ui";

const TITLES: Record<string, string> = {
  "/": "Stalla · Seat maps with a view from every seat",
  "/demo": "Live demo · Stalla",
  "/pricing": "Pricing · Stalla",
  "/security": "Security · Stalla",
  "/privacy": "Privacy · Stalla",
  "/terms": "Terms · Stalla",
};

function Shell() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (TITLES[pathname]) document.title = TITLES[pathname]!;
    if (!pathname.startsWith("/docs") && !location.hash) scrollTo({ top: 0 });
  }, [pathname]);
  const full = pathname === "/demo";
  return (
    <>
      <Nav />
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/demo" element={<Demo />} />
          <Route path="/pricing" element={<Pricing />} />
          <Route path="/security" element={<Security />} />
          <Route path="/privacy" element={<Legal kind="privacy" />} />
          <Route path="/terms" element={<Legal kind="terms" />} />
          <Route path="/docs" element={<Docs />} />
          <Route path="/docs/:slug" element={<Docs />} />
          <Route
            path="*"
            element={
              <div className="wrap page-head" style={{ minHeight: "50vh" }}>
                <span className="eyebrow">404</span>
                <h1 className="h1" style={{ fontSize: "clamp(36px,6vw,72px)" }}>Page not found</h1>
                <Link className="link" to="/">
                  Back home
                </Link>
              </div>
            }
          />
        </Routes>
      </main>
      {!full && <Footer />}
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <Shell />
    </BrowserRouter>
  </StrictMode>,
);
