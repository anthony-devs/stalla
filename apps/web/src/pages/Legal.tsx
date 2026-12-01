export function Legal({ kind }: { kind: "privacy" | "terms" }) {
  const privacy = kind === "privacy";
  return (
    <div className="wrap">
      <div className="page-head">
        <span className="eyebrow">{privacy ? "Privacy" : "Terms"}</span>
        <h1 className="h1" style={{ fontSize: "clamp(34px,5vw,60px)" }}>{privacy ? "Privacy policy" : "Terms of service"}</h1>
      </div>
      <div className="prose">
        <div className="callout">
          <b>Draft.</b> This is a plain-language starting point and has not been reviewed by a lawyer. Have it reviewed before taking real customers.
        </div>
        {privacy ? (
          <>
            <h2>What we collect</h2>
            <p>Account details (name, email, organisation), the events, venues and bookings you create, API usage, and security logs (IP address, browser). Buyers using an embedded map are identified by a random session id; Stalla does not collect names, emails or payment details from buyers.</p>
            <h2>What we do with it</h2>
            <p>We run the service, keep it secure, bill you, and contact you about your account. We don't sell personal data.</p>
            <h2>AI features</h2>
            <p>When you use AI venue setup, the description or seating-chart image you submit is sent to Anthropic's API to produce a configuration. It is not used to build a profile of you.</p>
            <h2>Where it lives</h2>
            <p>Data is stored in Google Cloud. You can ask us to export or delete your organisation's data at any time at <a href="mailto:hello@askpinda.com">hello@askpinda.com</a>.</p>
          </>
        ) : (
          <>
            <h2>The service</h2>
            <p>Stalla provides an embeddable seat map and an API for holding and confirming seats. You're responsible for your own checkout, payments, refunds and compliance with ticketing law.</p>
            <h2>Your account</h2>
            <p>Keep your keys and password safe. You're responsible for activity under your account, and for the content you put into it.</p>
            <h2>Fair use</h2>
            <p>Don't attack the service, probe other customers' data, or use it to run bots that hoard seats unfairly.</p>
            <h2>Availability and liability</h2>
            <p>We work to keep Stalla available but don't guarantee uninterrupted service on the Sandbox and Growth plans. Our liability is limited to the fees you paid in the previous three months, to the extent the law allows.</p>
          </>
        )}
      </div>
    </div>
  );
}
