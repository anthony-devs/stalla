import { Link } from "react-router-dom";
import { Reveal } from "../ui";

const Item = ({ title, status = "live", children }: { title: string; status?: "live" | "soon"; children: import("react").ReactNode }) => (
  <>
    <h3>
      {title}
      <span className={`status ${status}`}>{status === "live" ? "In place" : "Planned"}</span>
    </h3>
    <p>{children}</p>
  </>
);

export function Security() {
  return (
    <div className="wrap">
      <div className="page-head">
        <span className="eyebrow">Security</span>
        <h1 className="h1" style={{ fontSize: "clamp(36px,6vw,72px)" }}>
          Built so a rush
          <br />
          can't break it
        </h1>
        <p className="lead">What protects your events and your team's accounts today, and what we haven't done yet. We label both.</p>
      </div>
      <Reveal>
        <div className="prose">
          <h2>Seats and data</h2>
          <Item title="Seats can't be double-sold">
            Holds lock every seat in a request in one database transaction, in a fixed order. A test fires 300 simultaneous buyers at one seat and checks that exactly one wins.
          </Item>
          <Item title="No card data">
            Payment stays with your provider. Stalla only knows which seats were booked and your own order reference.
          </Item>
          <Item title="Encrypted in transit and at rest">
            Traffic uses HTTPS end to end. The database is managed Postgres on Google Cloud, which encrypts data at rest by default.
          </Item>
          <Item title="Separate keys, separate powers">
            Public keys (<code>pk_</code>) can read a map and hold seats, nothing else. Secret keys (<code>sk_</code>) confirm bookings and manage events, and only ever live on your server. Keys are stored as hashes and shown once. Test and live modes are separate.
          </Item>
          <h2>Accounts</h2>
          <Item title="Sign-in">
            Passwords are hashed with scrypt. Sessions use HTTP-only cookies, writes need a custom header against cross-site attacks, and password reset links are single-use and expire in an hour.
          </Item>
          <Item title="Two-factor sign-in">
            Authenticator app codes (TOTP) can be turned on for any account, with limited attempts per sign-in.
          </Item>
          <Item title="Roles and audit log">
            Owner, admin, developer and viewer roles limit who can do what. Key changes, bookings, price changes, team changes and sign-ins are written to an audit log you can read.
          </Item>
          <Item title="Abuse limits">
            Hold requests and sign-in attempts are rate limited per IP to slow down seat-hoarding bots and password guessing.
          </Item>
          <h2>Integration</h2>
          <Item title="Signed webhooks">
            Every webhook carries an HMAC-SHA256 signature with a timestamp, so you can reject forged or replayed calls. Our Node SDK verifies it in one line.
          </Item>
          <Item title="Safe retries">
            Confirming a booking accepts an idempotency key, so a retried payment callback never books twice.
          </Item>
          <h2>Operations</h2>
          <Item title="Structured logs, health checks, graceful shutdown">
            Logs are structured JSON for Google Cloud Logging. Health and readiness endpoints back the load balancer, and servers drain cleanly during deploys.
          </Item>
          <Item title="Backups">
            Cloud SQL automated backups with point-in-time recovery are part of the deployment guide.
          </Item>
          <h2>Not yet</h2>
          <Item title="SOC 2" status="soon">
            Not certified. We're a new product and won't claim it before an audit. Enterprise buyers can request our security questionnaire answers.
          </Item>
          <Item title="Single sign-on (SAML/OIDC)" status="soon">
            On the roadmap for the Enterprise plan.
          </Item>
          <Item title="Independent penetration test" status="soon">
            Planned before large-scale launches.
          </Item>
          <p style={{ marginTop: 40 }}>
            Found a vulnerability? Email <a className="accent" href="mailto:security@askpinda.com">security@askpinda.com</a>. Read the full <Link className="accent" to="/privacy">privacy policy</Link>.
          </p>
        </div>
      </Reveal>
    </div>
  );
}
