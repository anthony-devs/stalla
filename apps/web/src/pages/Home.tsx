import { generateArena, fitArena, maxCapacity } from "@stalla/core";
import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { DASH, SITE } from "../config";
import { Cta, Reveal, Tabs } from "../ui";
import { WidgetHost, demoAttrs } from "../widget";

const HEADLINE = ["Pick", "your", "seat.", "See", "your", "view."];

function Hero() {
  return (
    <section className="hero">
      <div className="wrap">
        <div className="hero-top">
          <span className="hero-badge">
            <i /> Seats are updating live in the map below
          </span>
          <h1 className="h1" aria-label={HEADLINE.join(" ")}>
            {HEADLINE.map((w, i) => (
              <span key={i} aria-hidden>
                <span className="w">
                  <span style={{ animationDelay: `${120 + i * 90}ms` }}>{w}</span>
                </span>{" "}
              </span>
            ))}
          </h1>
          <p className="lead">
            Stalla is an embeddable seat map for ticketing platforms. Buyers see the view from their seat, pick seats together, and hold them safely under heavy demand. It runs on any phone.
          </p>
          <div className="hero-cta">
            <Cta href={`${DASH}/try`}>Try the dashboard</Cta>
            <Link to="/docs/tutorial" className="link">
              Follow the tutorial
            </Link>
          </div>
          <span className="hero-note">No signup needed to look around. The demo account is filled with sample events and bookings.</span>
        </div>
        <div className="stage">
          <span className="chip a">
            <i /> 2 seats held · 9:58
          </span>
          <span className="chip b">
            <i /> Best 2 together
          </span>
          <div className="frame">
            <div className="frame-bar">
              <i />
              <i />
              <i />
              <span>yourticketsite.com / kestrel-hawks-vs-ashford-owls</span>
            </div>
            <WidgetHost attrs={demoAttrs()} />
          </div>
        </div>
        <p className="hint">This is the real widget. Click a section, pick seats, and watch the view from your seat. Try the best-seats button.</p>
      </div>
    </section>
  );
}

function Strip() {
  const items = [
    ["22 KB", "widget, gzipped, no framework"],
    ["4,260", "seats drawn smoothly on a phone"],
    ["300 → 1", "buyers race for a seat, one wins (tested)"],
    ["10 min", "holds, released automatically"],
  ];
  return (
    <div className="strip">
      <div className="wrap strip-in">
        {items.map(([b, s]) => (
          <div key={b}>
            <b>{b}</b>
            <span>{s}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const STEPS: { title: string; body: string; tabs: { name: string; label: string; code: string }[] }[] = [
  {
    title: "Drop in the map",
    body: "One script tag and one element. Your public key is safe to ship in the browser.",
    tabs: [
      {
        name: "HTML",
        label: "index.html",
        code: `<script type="module" src="${SITE}/widget.js"></script>

<stalla-map
  api="https://api.stalla.askpinda.com"
  key="pk_live_…"
  event="YOUR_EVENT_ID"
  checkout="external"
></stalla-map>`,
      },
      {
        name: "React",
        label: "Event.tsx",
        code: `import { StallaMap } from "@stalla/react";

export function Event({ id }: { id: string }) {
  return (
    <StallaMap
      api="https://api.stalla.askpinda.com"
      publicKey="pk_live_…"
      eventId={id}
      onCheckoutReady={() => startPayment()}
    />
  );
}`,
      },
    ],
  },
  {
    title: "Take payment your way",
    body: "Buyers hold seats for ten minutes. Your checkout takes payment, then your server confirms the hold.",
    tabs: [
      {
        name: "Node",
        label: "server.ts",
        code: `import { Stalla } from "@stalla/node";

const stalla = new Stalla({ secretKey: process.env.STALLA_SECRET_KEY! });

// After your payment provider says the charge succeeded:
const booking = await stalla.holds.confirm(holdId, {
  externalRef: order.id, // safe to retry
});`,
      },
      {
        name: "curl",
        label: "terminal",
        code: `curl -X POST https://api.stalla.askpinda.com/v1/holds/$HOLD_ID/confirm \\
  -H "Authorization: Bearer $STALLA_SECRET_KEY" \\
  -H "Idempotency-Key: order-1042" \\
  -d '{"externalRef":"order-1042"}'`,
      },
    ],
  },
  {
    title: "Stay in sync",
    body: "Signed webhooks tell your system about every hold and booking, with retries and a delivery log.",
    tabs: [
      {
        name: "Verify",
        label: "webhook.ts",
        code: `import { verifyWebhook } from "@stalla/node";

app.post("/stalla", express.raw({ type: "*/*" }), (req, res) => {
  const ok = verifyWebhook(
    req.body,
    req.header("stalla-signature"),
    process.env.STALLA_WEBHOOK_SECRET!,
  );
  if (!ok) return res.sendStatus(400);
  const event = JSON.parse(req.body.toString());
  // event.type === "booking.confirmed" …
  res.sendStatus(200);
});`,
      },
    ],
  },
];

function HowItWorks() {
  const [i, setI] = useState(0);
  const s = STEPS[i]!;
  return (
    <section className="sec" id="how">
      <div className="wrap">
        <Reveal>
          <div className="sec-head">
            <span className="eyebrow">How it works</span>
            <h2 className="h2">Live in an afternoon</h2>
            <p className="lead">Three steps, and the hard parts (races, expiry, realtime) are already handled.</p>
          </div>
        </Reveal>
        <Reveal>
          <div className="steps">
            <div className="step-list">
              {STEPS.map((st, k) => (
                <button key={st.title} className={`step ${k === i ? "on" : ""}`} onClick={() => setI(k)}>
                  <span className="step-n">0{k + 1}</span>
                  <span>
                    <span className="h3">{st.title}</span>
                    <p>{st.body}</p>
                  </span>
                </button>
              ))}
            </div>
            <Tabs key={i} tabs={s.tabs} />
          </div>
        </Reveal>
      </div>
    </section>
  );
}

const I = {
  eye: <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z" />,
  bolt: <path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" />,
  lock: <path d="M6 11V8a6 6 0 1112 0v3M5 11h14v10H5z" />,
  users: <path d="M16 20v-1a4 4 0 00-4-4H7a4 4 0 00-4 4v1M9.5 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM21 20v-1a4 4 0 00-3-3.9M16 4.1a3.5 3.5 0 010 6.8" />,
  code: <path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16" />,
  sun: <path d="M12 3v2M12 19v2M5 12H3M21 12h-2M6.3 6.3L4.9 4.9M19.1 19.1l-1.4-1.4M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4M12 17a5 5 0 100-10 5 5 0 000 10z" />,
};

function Features() {
  const f: { icon: ReactNode; title: string; body: string }[] = [
    { icon: I.eye, title: "View from your seat", body: "A layered preview of what you'll see from the exact seat, drawn in 2D so it stays fast on low-end phones." },
    { icon: I.users, title: "Best seats together", body: "Ask for two, four or six and the map finds the best open run, then highlights where to sit." },
    { icon: I.lock, title: "Safe holds", body: "Seats are locked all-or-nothing in the database, so two buyers can never get the same seat, even in a rush." },
    { icon: I.bolt, title: "Live updates", body: "When someone else holds a seat, it changes on every screen within moments. No refresh, no disappointment at checkout." },
    { icon: I.code, title: "Built to integrate", body: "REST API, signed webhooks, idempotent writes, a Node SDK and a React component. Bring your own checkout and payments." },
    { icon: I.sun, title: "Light and dark", body: "Calm design in both modes, and a theme attribute so the map matches your site." },
  ];
  return (
    <section className="sec" id="features" style={{ paddingTop: 0 }}>
      <div className="wrap">
        <Reveal>
          <div className="sec-head">
            <span className="eyebrow">What you get</span>
            <h2 className="h2">The boring parts, done properly</h2>
          </div>
        </Reveal>
        <div className="grid3">
          {f.map((x, i) => (
            <Reveal key={x.title} delay={i * 60}>
              <div className="card" style={{ height: "100%" }}>
                <div className="ico">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    {x.icon}
                  </svg>
                </div>
                <h3 className="h3">{x.title}</h3>
                <p>{x.body}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

const EXAMPLES = ["A small 1,800 seat arena", "A 4,200 seat basketball arena with courtside seats", "A 3,000 seat venue, no courtside, tickets from $40 to $180"];

function Studio() {
  const [text, setText] = useState(EXAMPLES[1]!);
  const [built, setBuilt] = useState(EXAMPLES[1]!);
  const [tick, setTick] = useState(0);
  const result = useMemo(() => {
    const n = Number(built.replace(/,/g, "").match(/(\d{3,6})/)?.[1] ?? 4000);
    const prices = [...built.matchAll(/\$\s?(\d{2,4})/g)].map((m) => Number(m[1]));
    const options = fitArena(n, { courtside: !/no courtside|without courtside/i.test(built), maxPrice: prices.length > 1 ? Math.max(...prices) : undefined });
    const v = generateArena("Preview", options);
    return { v, seats: v.sections.reduce((a, s) => a + s.seats.length, 0), over: n > maxCapacity() };
  }, [built]);
  const b = result.v.bounds;
  const pad = 14;
  const fill = (t: string) => (t === "courtside" ? "var(--tan)" : t === "lower" ? "var(--accent)" : "color-mix(in srgb, var(--accent) 45%, transparent)");
  return (
    <section className="sec" id="ai">
      <div className="wrap">
        <Reveal>
          <div className="sec-head">
            <span className="eyebrow">AI venue setup</span>
            <h2 className="h2">Describe your venue. Get a seat map.</h2>
            <p className="lead">Tell Stalla about the venue, or upload the seating chart in the dashboard. It sets up the sections, rows and prices. This preview uses the same fitting step offline, so you can play with it now.</p>
          </div>
        </Reveal>
        <Reveal>
          <div className="studio">
            <form
              className="studio-form"
              onSubmit={(e) => {
                e.preventDefault();
                setBuilt(text);
                setTick((t) => t + 1);
              }}
            >
              <label className="eyebrow" htmlFor="venue-text">
                Describe the venue
              </label>
              <textarea id="venue-text" value={text} onChange={(e) => setText(e.target.value)} maxLength={300} />
              <div className="chips">
                {EXAMPLES.map((x) => (
                  <button
                    type="button"
                    key={x}
                    onClick={() => {
                      setText(x);
                      setBuilt(x);
                      setTick((t) => t + 1);
                    }}
                  >
                    {x.length > 34 ? x.slice(0, 33) + "…" : x}
                  </button>
                ))}
              </div>
              <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap", marginTop: 4 }}>
                <button className="pill solid" type="submit" style={{ height: 44 }}>
                  Build venue
                </button>
                <a className="link" href={`${DASH}/try`}>
                  Do it in the dashboard
                </a>
              </div>
              <p className="muted" style={{ fontSize: 13, margin: 0 }}>
                Stalla fits the arena template: courtside, lower and upper tiers. Other shapes, like theatres, are on the roadmap.
              </p>
            </form>
            <div className="studio-out">
              <svg key={tick} viewBox={`${b.minX - pad} ${b.minY - pad} ${b.maxX - b.minX + pad * 2} ${b.maxY - b.minY + pad * 2}`} role="img" aria-label="Generated seat map preview">
                <rect x={-result.v.court.width / 2} y={-result.v.court.height / 2} width={result.v.court.width} height={result.v.court.height} rx="10" fill="none" stroke="var(--line-strong)" strokeWidth="1.5" />
                {result.v.sections.map((s, i) => (
                  <polygon
                    key={s.id}
                    className="sec-poly"
                    points={s.outline.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")}
                    fill={fill(s.tier)}
                    opacity="0"
                    style={{ animation: `sec-in .5s ${Math.min(i * 14, 700)}ms forwards` }}
                  />
                ))}
              </svg>
              <div className="studio-meta">
                <span>
                  <b>{result.seats.toLocaleString()}</b> seats · {result.v.sections.length} sections
                  {result.over && " · capped at this template's maximum"}
                </span>
                <span className="legend">
                  <span>
                    <i style={{ background: "var(--tan)" }} />
                    Courtside
                  </span>
                  <span>
                    <i style={{ background: "var(--accent)" }} />
                    Lower
                  </span>
                  <span>
                    <i style={{ background: "color-mix(in srgb, var(--accent) 45%, transparent)" }} />
                    Upper
                  </span>
                </span>
              </div>
            </div>
          </div>
        </Reveal>
        <style>{`@keyframes sec-in { from { opacity: 0; transform: scale(.98); } to { opacity: .9; transform: none; } }`}</style>
      </div>
    </section>
  );
}

const FAQ = [
  ["Do I have to use Stalla for payments?", "No. Stalla only handles seats: showing the map, holding seats and confirming bookings. Your own checkout takes payment, then your server confirms the hold with one API call."],
  ["Why 2D instead of a 3D venue?", "Full 3D looks great in a demo and falls over on a mid-range phone. The map and the view from the seat are drawn in 2D with layered depth, so they stay smooth on the devices most buyers actually use."],
  ["What happens when two people want the same seat?", "Only one gets it. Holds lock all the seats in a request together inside the database, in a fixed order, so the loser is told straight away and picks again. We test this with hundreds of simultaneous buyers."],
  ["What kinds of venues does it work for?", "Arenas, stadiums and concert halls, where seating wraps around a middle area. You choose what's in the middle (a court, a concert stage, a football pitch or an open floor) and the view from every seat matches. Theatres with a fan of rows facing a stage are not supported yet."],
  ["Can I use my own venue layout?", "You set the number of sections and rows for each tier and the prices, or describe the venue (or upload the seating chart) and let the AI set it up. Free-form shapes are on the roadmap."],
  ["Where does my data live?", "On Google Cloud, in your own tenant's rows in a managed Postgres database. We don't store card data, because payment stays with your provider. See the security page for the full picture."],
  ["How much does it cost?", "Start free in the sandbox with test keys. Growth is $199 a month with 20,000 seats included. Enterprise is custom. Details are on the pricing page."],
];

export function Home() {
  return (
    <>
      <Hero />
      <Strip />
      <HowItWorks />
      <Features />
      <Studio />
      <section className="sec" id="faq" style={{ paddingTop: 0 }}>
        <div className="wrap">
          <Reveal>
            <div className="sec-head">
              <span className="eyebrow">Questions</span>
              <h2 className="h2">Straight answers</h2>
            </div>
          </Reveal>
          <Reveal>
            <div className="faq">
              {FAQ.map(([q, a]) => (
                <details key={q}>
                  <summary>{q}</summary>
                  <p>{a}</p>
                </details>
              ))}
            </div>
          </Reveal>
        </div>
      </section>
      <section className="sec" style={{ paddingTop: 0 }}>
        <div className="wrap">
          <Reveal>
            <div className="band">
              <span className="eyebrow">Ready when you are</span>
              <h2 className="h2" style={{ maxWidth: 14 + "ch" }}>
                See it with your own events
              </h2>
              <p className="lead">Open the dashboard with a ready-made demo account, or create a free account and get test keys in a minute.</p>
              <div className="hero-cta">
                <Cta href={`${DASH}/try`}>Open the demo dashboard</Cta>
                <Cta href={`${DASH}/signup`} ghost>
                  Create free account
                </Cta>
              </div>
            </div>
          </Reveal>
        </div>
      </section>
    </>
  );
}
