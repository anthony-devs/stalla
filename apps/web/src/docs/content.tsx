import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { API_URL, DASH, SITE } from "../config";
import { Code, Tabs } from "../ui";
import { C, Ep, H2, H3, Note, P } from "./kit";

export interface DocPage {
  slug: string;
  group: string;
  title: string;
  blurb: string;
  body: () => ReactNode;
}

const A = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link className="l" to={to}>
    {children}
  </Link>
);

export const PAGES: DocPage[] = [
  {
    slug: "",
    group: "Start",
    title: "Quickstart",
    blurb: "From zero to a working seat map in about ten minutes.",
    body: () => (
      <>
        <H2>1. Get your keys</H2>
        <P>
          <a className="l" href={`${DASH}/signup`}>Create a free account</a>. Every new organisation starts with a test key pair: a public key <C>pk_test_…</C> for the browser and a secret key <C>sk_test_…</C> for your server. Not ready to sign up? <a className="l" href={`${DASH}/try`}>Open the demo dashboard</a> instead.
        </P>
        <H2>2. Create an event</H2>
        <P>In the dashboard, open Events and press New event. Pick a venue (or create one with AI setup), a date and prices. Copy the event id from the event page.</P>
        <H2>3. Embed the map</H2>
        <Code
          label="index.html"
          code={`<script type="module" src="${SITE}/widget.js"></script>

<stalla-map
  api="${API_URL}"
  key="pk_test_…"
  event="YOUR_EVENT_ID"
  checkout="external"
  style="height: 640px"
></stalla-map>`}
        />
        <P>Buyers can now pick seats and hold them. The widget fires <C>checkout:ready</C> when they press checkout.</P>
        <H2>4. Take payment, then confirm</H2>
        <Code
          label="server.ts"
          code={`import { Stalla } from "@stalla/node";
const stalla = new Stalla({ secretKey: process.env.STALLA_SECRET_KEY! });

// called after your payment provider confirms the charge
await stalla.holds.confirm(holdId, { externalRef: order.id });`}
        />
        <Note title="Test keys are free.">Bookings made with test keys never count toward billing. Switch to live keys on the Growth plan when you go on sale.</Note>
        <H2>Try it without writing code</H2>
        <P>
          The <A to="/demo">live demo</A> is the same widget in offline mode with a simulated crowd. The demo dashboard has two events and two weeks of bookings so you can see what your team will see.
        </P>
      </>
    ),
  },
  {
    slug: "tutorial",
    group: "Start",
    title: "Tutorial: your first sale",
    blurb: "Build a working ticket page in about 15 minutes, with a seat map, holds and a confirmed booking.",
    body: () => (
      <>
        <Note title="What you'll have at the end:">a web page with a live seat map, a tiny server that confirms bookings, and a booking showing up in your dashboard. You need Node 20 and a text editor.</Note>
        <H2>Step 1 · Open the dashboard</H2>
        <P>
          Fastest: <a className="l" href={`${DASH}/try`}>open the demo dashboard</a>. It has sample data, and the tour will walk you around. To use your own keys, <a className="l" href={`${DASH}/signup`}>create a free account</a> instead. Keep the keys it shows you (you'll need the secret key later).
        </P>
        <H2>Step 2 · Create a venue</H2>
        <P>Open Venues, then New venue. Type something like <C>A 3,000 seat concert hall, tickets from $30 to $120</C> and press Set it up, or upload a picture of your seating chart. Check the preview, choose what's in the middle (court, concert stage, football pitch or open floor), and create it.</P>
        <Note>Venues work for arenas, stadiums and concert halls with seating around a middle area. Theatres with a fan of rows facing a stage aren't supported yet.</Note>
        <H2>Step 3 · Create an event and set prices</H2>
        <P>Open Events, then New event. Pick your venue and a date. On the event page, set one price for each zone. Press Load the live seat map to see exactly what your buyers will see. Copy the event id from the address bar.</P>
        <H2>Step 4 · Put the seat map on a page</H2>
        <P>Make a file called <C>index.html</C>. Use a public key from the Developers page (the one starting <C>pk_test_</C>). If you only have the demo dashboard, create a key there with New key, then choose Public and Test.</P>
        <Code
          label="index.html"
          code={`<!doctype html>
<meta charset="utf-8" />
<title>My first ticket page</title>
<body style="margin:0;font-family:system-ui">
  <stalla-map
    api="${API_URL}"
    key="pk_test_PASTE_YOURS"
    event="PASTE_EVENT_ID"
    checkout="external"
    style="height:100vh"
  ></stalla-map>

  <script type="module" src="${SITE}/widget.js"></script>
  <script type="module">
    const map = document.querySelector("stalla-map");
    map.addEventListener("checkout:ready", async (e) => {
      // In a real shop you'd take payment here first.
      const res = await fetch("http://localhost:4000/confirm", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ holdId: e.detail.holdId }),
      });
      const out = await res.json();
      alert(res.ok ? "Booked! Reference " + out.id : out.error);
    });
  </script>
</body>`}
        />
        <P>Open it in your browser. Pick a section, choose seats, and press the hold button. The seats are now yours for 10 minutes.</P>
        <H2>Step 5 · Confirm the booking from a server</H2>
        <P>Browsers must never see your secret key, so the confirm step runs on a server. Make a folder, run <C>npm init -y && npm i express cors @stalla/node</C>, and save this as <C>server.mjs</C>:</P>
        <Code
          label="server.mjs"
          code={`import express from "express";
import cors from "cors";
import { Stalla, StallaError } from "@stalla/node";

const stalla = new Stalla({ secretKey: process.env.STALLA_SECRET_KEY, baseUrl: "${API_URL}" });
const app = express();
app.use(cors(), express.json());

app.post("/confirm", async (req, res) => {
  try {
    // Real shop: only do this after your payment provider says the charge succeeded.
    const booking = await stalla.holds.confirm(req.body.holdId, { externalRef: "TEST-" + Date.now() });
    res.json(booking);
  } catch (e) {
    const status = e instanceof StallaError ? e.status : 500;
    res.status(status).json({ error: e.message });
  }
});

app.listen(4000, () => console.log("confirm server on :4000"));`}
        />
        <Code label="terminal" code={`STALLA_SECRET_KEY=sk_test_PASTE_YOURS node server.mjs`} />
        <Note title="Building from this repo?">The Node SDK isn't on npm yet. Until it is, call the API with <C>fetch</C> (see the <A to="/docs/api">API reference</A>), or use <C>@stalla/node</C> from the workspace.</Note>
        <H2>Step 6 · Check it worked</H2>
        <ol>
          <li>Go back to your page, hold seats, and press checkout. You should see an alert with a booking reference.</li>
          <li>Open the dashboard Bookings page. The order is there with its reference.</li>
          <li>Open the page in a second window. The seats you booked are shown as taken, without a refresh.</li>
        </ol>
        <H2>Step 7 · Get told about every sale</H2>
        <P>In Developers, add a webhook endpoint for <C>booking.confirmed</C>. Verify its signature on your server as shown in the <A to="/docs/webhooks">webhooks guide</A>. A tool like ngrok gives your laptop a public https address for testing.</P>
        <H2>Step 8 · Go live</H2>
        <ul>
          <li>Upgrade to Growth in Billing to unlock live keys.</li>
          <li>Create a live public key and secret key. Swap them into your page and server.</li>
          <li>Take payment before you confirm. If the confirm call returns <C>hold_expired</C>, refund the buyer.</li>
          <li>Add your own domain's checkout styling and set <C>theme</C> to match your site.</li>
        </ul>
        <P>Stuck on any step? Email <a className="l" href="mailto:hello@askpinda.com">hello@askpinda.com</a>.</P>
      </>
    ),
  },
  {
    slug: "concepts",
    group: "Start",
    title: "Core concepts",
    blurb: "Venues, events, holds, bookings and keys.",
    body: () => (
      <>
        <H2>Venue</H2>
        <P>A seating layout: sections, rows and seats. Create venues in the dashboard or with <C>POST /v1/venues</C>. A venue is reusable across events.</P>
        <H2>Event</H2>
        <P>One date at one venue, with a price per section, a hold length (default 10 minutes) and a limit on seats per buyer (default 8). Each event tracks the status of every seat: open, held or sold.</P>
        <H2>Hold</H2>
        <P>A temporary, all-or-nothing reservation of seats for one buyer session. If any seat in the request is taken, none are held and you get <C>seats_unavailable</C> with the seats that were. Holds expire on their own and the seats return to the map.</P>
        <H2>Booking</H2>
        <P>A confirmed hold. Your server creates one after payment, with <C>POST /v1/holds/:id/confirm</C>. Confirming twice with the same idempotency key returns the same booking.</P>
        <H2>Public and secret keys</H2>
        <table className="params">
          <tbody>
            <tr><td>pk_…</td><td>Public. Goes in the browser. Can read an event, stream seat changes, and create or release holds for a session.</td></tr>
            <tr><td>sk_…</td><td>Secret. Server only. Confirms bookings, creates venues, events and webhooks.</td></tr>
            <tr><td>_test_ / _live_</td><td>Mode. Test and live data are separate; live keys need the Growth plan.</td></tr>
          </tbody>
        </table>
      </>
    ),
  },
  {
    slug: "widget",
    group: "Widget",
    title: "The widget",
    blurb: "Attributes, events and styling for <stalla-map>.",
    body: () => (
      <>
        <P>The widget is a web component with no framework dependency (about 22 KB gzipped). It works in plain HTML, React, Vue, Svelte and anything else that renders HTML.</P>
        <H2>Attributes</H2>
        <table className="params">
          <tbody>
            <tr><td>api</td><td>Your Stalla API base URL, e.g. <C>{API_URL}</C>.</td></tr>
            <tr><td>key</td><td>A public key. Never put a secret key here.</td></tr>
            <tr><td>event</td><td>The event id.</td></tr>
            <tr><td>checkout</td><td><C>external</C> (default): your checkout takes over. <C>demo</C>: built-in fake checkout, only for test keys on a server with <C>DEMO_CHECKOUT=true</C>.</td></tr>
            <tr><td>theme</td><td><C>light</C> or <C>dark</C>. Follows the visitor's system if left out.</td></tr>
          </tbody>
        </table>
        <Note>With no attributes the widget runs a self-contained demo arena with a simulated crowd. That's what the <A to="/demo">live demo</A> shows.</Note>
        <H2>Events</H2>
        <P>All events bubble from the element and carry data in <C>event.detail</C>.</P>
        <table className="params">
          <tbody>
            <tr><td>seat:selected</td><td><C>{`{ seatId, sectionId, price }`}</C> when a buyer picks a seat.</td></tr>
            <tr><td>hold:created</td><td>The hold: <C>{`{ id, seatIds, expiresAt }`}</C>.</td></tr>
            <tr><td>hold:expired</td><td>The hold ran out; seats went back on sale.</td></tr>
            <tr><td>checkout:ready</td><td><C>{`{ holdId, seatIds }`}</C>. Start your payment here.</td></tr>
          </tbody>
        </table>
        <Code
          label="listen.js"
          code={`const map = document.querySelector("stalla-map");
map.addEventListener("checkout:ready", (e) => {
  const { holdId, seatIds } = e.detail;
  startPayment({ holdId, seatIds }); // then confirm from your server
});`}
        />
        <H2>Sizing</H2>
        <P>The map fills its container. Give it a height (<C>style="height: 640px"</C>) or place it in a flex or grid cell. On narrow screens it switches to a full-width layout with a bottom panel.</P>
        <H2>Browser support</H2>
        <P>Current Chrome, Safari, Firefox and Edge, on desktop and mobile. It uses Canvas and Shadow DOM, with no WebGL requirement.</P>
      </>
    ),
  },
  {
    slug: "react",
    group: "Widget",
    title: "React and the Node SDK",
    blurb: "Typed helpers for both sides of the integration.",
    body: () => (
      <>
        <H2>React</H2>
        <Code
          label="Event.tsx"
          code={`import { StallaMap } from "@stalla/react";

<StallaMap
  api="${API_URL}"
  publicKey="pk_live_…"
  eventId={eventId}
  theme="dark"
  onHoldCreated={(hold) => console.log(hold.expiresAt)}
  onCheckoutReady={({ holdId }) => startPayment(holdId)}
/>`}
        />
        <P>The widget loads on first render, so it stays out of your main bundle.</P>
        <H2>Node</H2>
        <Code
          label="server.ts"
          code={`import { Stalla, StallaError } from "@stalla/node";

const stalla = new Stalla({ secretKey: process.env.STALLA_SECRET_KEY! });

const venue = await stalla.venues.create({ name: "Kestrel Arena" });
const event = await stalla.events.create({
  venueId: venue.id,
  name: "Hawks vs Owls",
  startsAt: "2027-03-14T19:30:00Z",
  prices: { CS1: 150000 }, // cents
});

try {
  await stalla.holds.confirm(holdId, { externalRef: "ORD-1042" });
} catch (e) {
  if (e instanceof StallaError && e.code === "hold_expired") {
    // refund, then ask the buyer to pick again
  }
}`}
        />
        <Note>Both packages live in the repo under <C>packages/react</C> and <C>packages/node</C>. They'll be published to npm as <C>@stalla/react</C> and <C>@stalla/node</C>.</Note>
      </>
    ),
  },
  {
    slug: "payments",
    group: "Guides",
    title: "Take payment, then confirm",
    blurb: "The full buyer flow, and how to handle the edge cases.",
    body: () => (
      <>
        <H2>The flow</H2>
        <ol>
          <li>Buyer picks seats. The widget creates a hold (10 minutes by default).</li>
          <li>The widget fires <C>checkout:ready</C> with the hold id.</li>
          <li>Your checkout takes payment. Show the hold's <C>expiresAt</C> so the buyer knows how long they have.</li>
          <li>On payment success, your server calls <C>POST /v1/holds/:id/confirm</C> with an idempotency key.</li>
          <li>Stalla marks the seats sold on every screen and sends a <C>booking.confirmed</C> webhook.</li>
        </ol>
        <H2>When payment is slow</H2>
        <P>If payment completes after the hold expired, confirming returns <C>410 hold_expired</C> and the seats may already belong to someone else. Refund the buyer. To avoid this, start payment only if the hold has comfortably more time than your slowest payment method.</P>
        <H2>Retries</H2>
        <P>Always send an <C>Idempotency-Key</C> (the Node SDK uses <C>confirm-&lt;holdId&gt;</C>). A repeated call with the same key returns the same booking instead of an error, so payment-callback retries are safe.</P>
        <H2>Releasing</H2>
        <P>If the buyer cancels, the widget releases the hold. You can release from your server with <C>DELETE /v1/holds/:id</C> and a secret key.</P>
      </>
    ),
  },
  {
    slug: "webhooks",
    group: "Guides",
    title: "Webhooks",
    blurb: "Signed events with retries and a delivery log.",
    body: () => (
      <>
        <P>Add endpoints in the dashboard under Developers, or with <C>POST /v1/webhooks</C>. The signing secret is shown once.</P>
        <H2>Events</H2>
        <table className="params">
          <tbody>
            <tr><td>hold.created</td><td>A buyer reserved seats.</td></tr>
            <tr><td>hold.released</td><td>A buyer let go of a hold.</td></tr>
            <tr><td>hold.expired</td><td>A hold ran out of time.</td></tr>
            <tr><td>booking.confirmed</td><td>Your server confirmed a hold.</td></tr>
          </tbody>
        </table>
        <H2>Verifying the signature</H2>
        <P>Each request has a <C>stalla-signature</C> header: <C>t=&lt;unix time&gt;,v1=&lt;hex&gt;</C>. The value is an HMAC-SHA256, keyed with your endpoint secret, over <C>{`"<t>.<raw body>"`}</C>. Check it against the raw body, and reject requests older than five minutes.</P>
        <Tabs
          tabs={[
            {
              name: "Node SDK",
              label: "webhook.ts",
              code: `import { verifyWebhook } from "@stalla/node";

app.post("/stalla", express.raw({ type: "*/*" }), (req, res) => {
  if (!verifyWebhook(req.body, req.header("stalla-signature"), process.env.STALLA_WEBHOOK_SECRET!)) {
    return res.sendStatus(400);
  }
  const event = JSON.parse(req.body.toString());
  res.sendStatus(200);
});`,
            },
            {
              name: "By hand",
              label: "verify.js",
              code: `import { createHmac, timingSafeEqual } from "node:crypto";

function verify(rawBody, header, secret) {
  const { t, v1 } = Object.fromEntries(header.split(",").map((p) => p.split("=")));
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const want = createHmac("sha256", secret).update(\`\${t}.\${rawBody}\`).digest("hex");
  return want.length === v1.length && timingSafeEqual(Buffer.from(want), Buffer.from(v1));
}`,
            },
          ]}
        />
        <H2>Delivery and retries</H2>
        <P>Return any 2xx within 8 seconds. Failures retry with growing delays. The dashboard shows each delivery, the last error, and a retry button.</P>
      </>
    ),
  },
  {
    slug: "venues",
    group: "Guides",
    title: "Venues and AI setup",
    blurb: "Build an arena by hand, or describe it and let the AI do it.",
    body: () => (
      <>
        <H2>The arena template</H2>
        <P>Venues are built from an arena template with up to three tiers: four courtside sections, a lower bowl (8 to 32 sections, 3 to 12 rows) and an upper level (8 to 40 sections, 3 to 14 rows). You choose the counts and the price range for each tier, and the map and seat positions are generated, including the view from each seat.</P>
        <H2>What it works for</H2>
        <P>Arenas, stadiums and concert halls: venues where seating wraps around a middle area. Choose what's in the middle and the view from every seat matches it: a basketball court, a concert stage, a football pitch, or an open floor. The front ring is named for the venue (courtside, front floor or pitchside).</P>
        <Note title="Not supported yet:">theatres and cinemas with a fan of rows facing one stage, and flat general-admission rooms. These are next on the roadmap.</Note>
        <H2>AI setup</H2>
        <P>In the dashboard, go to Venues, then New venue, then the AI tab. Type a description ("a 6,000 seat arena with courtside, upper tier tickets from $45") or upload a picture of the seating chart. Claude reads it, picks the closest configuration, and shows a live preview with the seat count before anything is saved.</P>
        <Note title="Be aware:">The AI chooses tiers, section counts, rows and prices. It does not trace arbitrary shapes. Theatres and stadiums with unusual geometry are on the roadmap, and you can contact us if you need one now.</Note>
        <P>Without an <C>ANTHROPIC_API_KEY</C> on the server, setup falls back to reading a seat count from your text and fitting the template to it.</P>
      </>
    ),
  },
  {
    slug: "realtime",
    group: "Guides",
    title: "Live updates and scale",
    blurb: "How seats stay in sync and how holds stay correct under load.",
    body: () => (
      <>
        <H2>Realtime</H2>
        <P>The widget opens a Server-Sent Events stream to <C>/v1/events/:id/stream</C>. It first receives a snapshot of every sold and held seat, then a small message each time one changes. If the connection drops, the browser reconnects and gets a fresh snapshot.</P>
        <H2>Holds under load</H2>
        <P>A hold request locks the rows for all requested seats in a single database transaction, always in seat-id order, then updates them together. Two buyers who want overlapping seats can't deadlock each other, and a hold that loses a race is rejected immediately. Expired holds are swept every few seconds, and also rejected at hold time, so a stuck sweeper can't keep seats locked.</P>
        <H2>Abuse protection</H2>
        <P>Public hold requests are rate limited per IP. Seats per buyer are capped per event. For a very high-demand on-sale, ask us about a waiting room in front of the map.</P>
      </>
    ),
  },
  {
    slug: "api",
    group: "API reference",
    title: "API reference",
    blurb: "REST over HTTPS, JSON in and out.",
    body: () => (
      <>
        <P>
          Base URL: <C>{API_URL}</C>. A machine-readable <a className="l" href="/openapi.json">OpenAPI spec</a> is available.
        </P>
        <H2>Authentication</H2>
        <Code label="header" code={`Authorization: Bearer sk_live_…`} />
        <P>Browsers can also pass the public key as <C>?key=pk_…</C>, which EventSource needs for the live stream.</P>
        <H2>Errors</H2>
        <Code
          label="400"
          code={`{ "error": { "code": "seats_unavailable", "message": "Some seats were just taken", "details": { "seatIds": ["111-C-4"] } } }`}
        />
        <table className="params">
          <tbody>
            <tr><td>invalid_request 400</td><td>Body or query failed validation. <C>details</C> lists the fields.</td></tr>
            <tr><td>unauthorized 401</td><td>Missing, wrong or revoked key.</td></tr>
            <tr><td>forbidden 403</td><td>Key kind can't do this, or the hold belongs to another session.</td></tr>
            <tr><td>not_found 404</td><td>No such resource in your organisation.</td></tr>
            <tr><td>seats_unavailable 409</td><td>One or more seats were taken. <C>details.seatIds</C> says which.</td></tr>
            <tr><td>hold_expired 410</td><td>The hold ran out or was released.</td></tr>
            <tr><td>too_many_seats 422</td><td>Over the event's per-buyer limit.</td></tr>
            <tr><td>rate_limited 429</td><td>Slow down; see the <C>retry-after</C> header.</td></tr>
          </tbody>
        </table>
        <H2>Idempotency</H2>
        <P>Send <C>Idempotency-Key: &lt;unique string&gt;</C> on <C>POST /v1/holds</C> and confirm. Repeating the call with the same key returns the original response.</P>
        <H2>Events</H2>
        <Ep id="get-event" method="GET" path="/v1/events/:id" auth="public key" summary="Everything the widget needs to draw an event: venue layout, prices and seats." response={`{ "event": { "id": "…", "name": "Hawks vs Owls", "startsAt": "…", "holdSeconds": 600, "maxSeats": 8 },\n  "venue": { "name": "Kestrel Arena", "sections": [ … ] } }`} />
        <Ep id="get-seats" method="GET" path="/v1/events/:id/seats" auth="public key" summary="Current status of every seat that isn't open." response={`{ "sold": ["CS1-A-1", "…"], "held": [["111-C-4", "hold id"]] }`} />
        <Ep id="stream" method="GET" path="/v1/events/:id/stream?key=pk_…" auth="public key" summary="Server-Sent Events. First a snapshot event, then a message per change." />
        <Ep id="create-event" method="POST" path="/v1/events" auth="secret key" summary="Create an event at a venue." params={[["venueId", "uuid, required"], ["name", "string, required"], ["startsAt", "ISO 8601 with offset, required"], ["prices", "object: section id → price in cents. Sections left out use the venue default."], ["holdSeconds", "30 to 3600, default 600"], ["maxSeats", "1 to 50, default 8"]]} response={`{ "id": "event uuid" }`} />
        <H2>Venues</H2>
        <Ep id="create-venue" method="POST" path="/v1/venues" auth="secret key" summary="Create a venue from the arena template." body={`{ "name": "Kestrel Arena" }`} response={`{ "id": "…", "name": "Kestrel Arena", "sections": 52, "seats": 4260 }`} />
        <H2>Holds</H2>
        <Ep id="create-hold" method="POST" path="/v1/holds" auth="public key" summary="Hold seats for a buyer session. All or nothing. Replaces that session's previous active hold." params={[["eventId", "uuid"], ["sessionId", "8 to 100 chars, identifies the buyer's browser session"], ["seatIds", "1 to 50 seat ids"]]} body={`{ "eventId": "…", "sessionId": "sess_8f3k29xa", "seatIds": ["111-C-4", "111-C-5"] }`} response={`{ "hold": { "id": "…", "eventId": "…", "seatIds": ["111-C-4", "111-C-5"], "status": "active", "expiresAt": "2027-03-01T10:10:00.000Z" } }`} />
        <Ep id="release-hold" method="DELETE" path="/v1/holds/:id?sessionId=…" auth="public key or secret key" summary="Release a hold. Public keys must pass the session id that owns it; secret keys can release any." response={`{ "ok": true }`} />
        <Ep id="confirm-hold" method="POST" path="/v1/holds/:id/confirm" auth="secret key" summary="Turn a hold into a booking after payment. Send an Idempotency-Key." params={[["externalRef", "optional, your order id, up to 200 chars"]]} body={`{ "externalRef": "ORD-1042" }`} response={`{ "id": "booking uuid", "holdId": "…", "eventId": "…", "seatIds": ["111-C-4"], "externalRef": "ORD-1042", "createdAt": "…" }`} />
        <H2>Webhooks</H2>
        <Ep id="create-webhook" method="POST" path="/v1/webhooks" auth="secret key" summary="Register an endpoint. The signing secret is returned once." params={[["url", "https URL"], ["events", "array of hold.created, hold.released, hold.expired, booking.confirmed"]]} response={`{ "id": "…", "url": "https://…", "events": ["booking.confirmed"], "secret": "whsec_…" }`} />
        <Ep id="list-webhooks" method="GET" path="/v1/webhooks" auth="secret key" summary="List your endpoints (secrets are not returned)." />
        <H2>Health</H2>
        <Ep id="health" method="GET" path="/health" auth="none" summary="Liveness. /ready also checks the database." response={`{ "ok": true }`} />
      </>
    ),
  },
  {
    slug: "changelog",
    group: "More",
    title: "Changelog",
    blurb: "What's new in Stalla.",
    body: () => (
      <>
        <H3>Launch release</H3>
        <ul>
          <li>Embeddable <C>&lt;stalla-map&gt;</C> widget with view from your seat, best seats together, light and dark themes.</li>
          <li>REST API: events, holds with atomic locking, bookings, signed webhooks, live seat stream.</li>
          <li>Dashboard: events, pricing, bookings, API keys, webhooks, team roles, audit log, billing.</li>
          <li>Venue builder with AI setup from a description or seating-chart image.</li>
          <li>Password reset, authenticator-app two-factor sign-in, one-click demo account.</li>
          <li>Node SDK with webhook verification, and a React component.</li>
        </ul>
        <H3>On the roadmap</H3>
        <ul>
          <li>Single sign-on (SAML/OIDC) for Enterprise.</li>
          <li>Theatre and stadium templates; free-form venue editor.</li>
          <li>Flutter and Swift SDKs, waiting-room integration.</li>
        </ul>
      </>
    ),
  },
];
