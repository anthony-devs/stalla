const num = (v: string | undefined, d: number) => (v ? Number(v) : d);

export const config = {
  port: num(process.env.PORT, 8080),
  databaseUrl: process.env.DATABASE_URL ?? "postgres://stalla:stalla@localhost:5432/stalla",
  /** Comma-separated list of allowed browser origins, or * for any. */
  corsOrigins: (process.env.CORS_ORIGINS ?? "*").split(",").map((s) => s.trim()),
  /** Lets the public demo confirm holds with a public key. Never enable for real events. */
  demoCheckout: process.env.DEMO_CHECKOUT === "true",
  /** Shared secret for Cloud Scheduler calls to /internal/*. */
  internalToken: process.env.INTERNAL_TOKEN ?? "",
  /** Hold requests per IP per minute on the public endpoint. */
  holdRatePerMin: num(process.env.HOLD_RATE_PER_MIN, 60),
  sweepEveryMs: num(process.env.SWEEP_EVERY_MS, 5000),
  webhookEveryMs: num(process.env.WEBHOOK_EVERY_MS, 3000),
  /** Origins allowed to call the dashboard API with cookies, e.g. https://dashboard.stalla.askpinda.com */
  dashboardOrigins: (process.env.DASHBOARD_ORIGINS ?? "http://localhost:5174").split(",").map((s) => s.trim()),
  /** Set to ".askpinda.com" in production so the API and dashboard subdomains share the session. */
  cookieDomain: process.env.COOKIE_DOMAIN ?? "",
  cookieSecure: process.env.NODE_ENV === "production",
  migrationsDir: process.env.MIGRATIONS_DIR ?? "migrations",
};
