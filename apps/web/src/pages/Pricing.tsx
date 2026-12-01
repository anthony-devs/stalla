import { useState } from "react";
import { DASH } from "../config";
import { Cta, Reveal } from "../ui";

// Keep in step with apps/api/src/plans.ts, which is what the dashboard enforces.
const GROWTH = { base: 199, included: 20000, over: 0.03 };

function Calculator() {
  const [seats, setSeats] = useState(12000);
  const cost = seats <= 2000 ? 0 : GROWTH.base + Math.max(0, seats - GROWTH.included) * GROWTH.over;
  const plan = seats <= 2000 ? "Sandbox (test keys)" : "Growth";
  return (
    <Reveal>
      <div className="calc">
        <div>
          <span className="eyebrow">Estimate your month</span>
          <h3 className="h3" style={{ margin: "10px 0 18px" }}>
            Seats booked per month: <span className="accent">{seats.toLocaleString()}</span>
          </h3>
          <input type="range" min={500} max={100000} step={500} value={seats} onChange={(e) => setSeats(Number(e.target.value))} aria-label="Seats booked per month" />
          <p className="muted" style={{ fontSize: 13, marginTop: 10 }}>
            You're billed for seats that become bookings, not for browsing or holds that expire.
          </p>
        </div>
        <div className="calc-out">
          <span className="eyebrow">{plan}</span>
          <b>{cost === 0 ? "$0" : `$${cost.toLocaleString(undefined, { maximumFractionDigits: 0 })}`}</b>
          <span className="muted" style={{ fontSize: 13 }}>
            {seats > 100_000 - 1 ? "Above this, talk to us for volume pricing." : "per month, before tax"}
          </span>
        </div>
      </div>
    </Reveal>
  );
}

export function Pricing() {
  return (
    <div className="wrap">
      <div className="page-head">
        <span className="eyebrow">Pricing</span>
        <h1 className="h1" style={{ fontSize: "clamp(36px,6vw,72px)" }}>
          Start free.
          <br />
          Pay when you ship.
        </h1>
        <p className="lead">Simple, per-month pricing based on the seats you actually sell.</p>
      </div>
      <div className="plans">
        <Reveal>
          <div className="plan">
            <span className="eyebrow">Sandbox</span>
            <div className="price">
              $0<small> / month</small>
            </div>
            <p className="muted" style={{ margin: 0 }}>Build and demo with test keys. No card.</p>
            <ul>
              <li>Full widget with view from seat</li>
              <li>Test API keys and webhooks</li>
              <li>Up to 2 venues, 3 teammates</li>
              <li>2,000 seats a month</li>
              <li>AI venue setup</li>
            </ul>
            <Cta href={`${DASH}/signup`} ghost>
              Start free
            </Cta>
          </div>
        </Reveal>
        <Reveal delay={80}>
          <div className="plan hot">
            <span className="eyebrow accent">Growth</span>
            <div className="price">
              $199<small> / month</small>
            </div>
            <p className="muted" style={{ margin: 0 }}>For teams selling real tickets.</p>
            <ul>
              <li>Live keys for production events</li>
              <li>20,000 seats a month, then $0.03 a seat</li>
              <li>Up to 20 venues, 15 teammates</li>
              <li>Webhook delivery logs and retries</li>
              <li>Audit log and two-factor sign-in</li>
              <li>Email support</li>
            </ul>
            <Cta href={`${DASH}/signup`}>Get started</Cta>
          </div>
        </Reveal>
        <Reveal delay={160}>
          <div className="plan">
            <span className="eyebrow">Enterprise</span>
            <div className="price" style={{ fontSize: 40 }}>Let's talk</div>
            <p className="muted" style={{ margin: 0 }}>For platforms and large venues.</p>
            <ul>
              <li>Custom volume pricing</li>
              <li>Single sign-on (on the roadmap)</li>
              <li>Uptime commitment and priority support</li>
              <li>Security review and custom terms</li>
              <li>Help with venue setup and migration</li>
            </ul>
            <Cta href="mailto:hello@askpinda.com?subject=Stalla%20Enterprise" ghost>
              Contact us
            </Cta>
          </div>
        </Reveal>
      </div>
      <Calculator />
      <Reveal>
        <div style={{ margin: "72px 0 0" }}>
          <h2 className="h2" style={{ fontSize: 30 }}>What counts as a seat</h2>
          <table className="cmp">
            <thead>
              <tr>
                <th>Event</th>
                <th>Billed?</th>
              </tr>
            </thead>
            <tbody>
              <tr><td>A buyer opens the map</td><td className="muted">No</td></tr>
              <tr><td>A buyer holds seats and the hold expires</td><td className="muted">No</td></tr>
              <tr><td>Your server confirms a hold into a booking</td><td className="muted">Yes, per seat in the booking</td></tr>
              <tr><td>Test-mode bookings in the sandbox</td><td className="muted">No</td></tr>
            </tbody>
          </table>
        </div>
      </Reveal>
    </div>
  );
}
