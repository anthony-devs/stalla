import type { Db } from "./db/pool";

/**
 * Auto wake and auto sleep for the demo database.
 *
 * Cloud SQL can be stopped (activation policy NEVER) so it costs only storage. When a real
 * visitor arrives and the database is down, the API asks Cloud SQL to start. A Cloud Scheduler
 * job calls POST /internal/idle-check every 15 minutes, and the API stops the database once
 * nobody has used it for IDLE_MINUTES. Turned on by GCP_PROJECT + SQL_INSTANCE; off in dev and tests.
 */
const META = "http://metadata.google.internal/computeMetadata/v1";

export function sqlControl(env: NodeJS.ProcessEnv = process.env, fetchImpl: typeof fetch = fetch) {
  const project = env.GCP_PROJECT;
  const instance = env.SQL_INSTANCE;
  const enabled = Boolean(project && instance);
  const url = `https://sqladmin.googleapis.com/v1/projects/${project}/instances/${instance}`;
  let lastWake = 0;

  async function token(): Promise<string> {
    const r = await fetchImpl(`${META}/instance/service-accounts/default/token`, { headers: { "Metadata-Flavor": "Google" } });
    if (!r.ok) throw new Error(`metadata token ${r.status}`);
    return ((await r.json()) as { access_token: string }).access_token;
  }
  async function policy(auth: string): Promise<string> {
    const r = await fetchImpl(url, { headers: { authorization: `Bearer ${auth}` } });
    if (!r.ok) throw new Error(`sqladmin get ${r.status}: ${await r.text()}`);
    return ((await r.json()) as { settings?: { activationPolicy?: string } }).settings?.activationPolicy ?? "";
  }
  async function setPolicy(want: "ALWAYS" | "NEVER") {
    const auth = await token();
    if ((await policy(auth)) === want) return false;
    const r = await fetchImpl(url, {
      method: "PATCH",
      headers: { authorization: `Bearer ${auth}`, "content-type": "application/json" },
      body: JSON.stringify({ settings: { activationPolicy: want } }),
    });
    if (!r.ok) throw new Error(`sqladmin patch ${r.status}: ${await r.text()}`);
    return true;
  }

  return {
    enabled,
    /** Asks Cloud SQL to start. At most once a minute; never throws. */
    wake() {
      if (!enabled || Date.now() - lastWake < 60_000) return;
      lastWake = Date.now();
      setPolicy("ALWAYS")
        .then((changed) => changed && console.log("[sleep] database was stopped, asked Cloud SQL to start it"))
        .catch((e) => console.error("[sleep] wake failed:", (e as Error).message));
    },
    stop: () => setPolicy("NEVER"),
  };
}

export const sql = sqlControl();

let lastTouch = 0;
/** Records real use, at most once a minute per container. Never throws. */
export function touchActivity(db: Db) {
  if (Date.now() - lastTouch < 60_000) return;
  lastTouch = Date.now();
  db.query("update app_activity set last_seen = now() where id = 1").catch(() => {
    lastTouch = 0;
  });
}

/** Minutes since the last visitor, and since the database itself started. Null if it can't be reached. */
export async function idleMinutes(db: Db): Promise<{ sinceUse: number; sinceStart: number } | null> {
  try {
    const { rows } = await db.query<{ use: number; start: number }>(
      `select extract(epoch from now() - last_seen) / 60 as use,
              extract(epoch from now() - pg_postmaster_start_time()) / 60 as start
         from app_activity where id = 1`,
    );
    return rows[0] ? { sinceUse: Number(rows[0].use), sinceStart: Number(rows[0].start) } : null;
  } catch {
    return null;
  }
}
