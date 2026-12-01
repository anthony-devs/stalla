import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { config } from "../config";
import { createPool, type Db } from "./pool";

/** Applies every .sql file in migrations/ once, in name order, each in its own transaction. */
export async function migrate(db: Db, dir = config.migrationsDir): Promise<string[]> {
  // One connection for the whole run: advisory locks belong to a session, so lock and
  // unlock must happen on the same connection. This stops two Cloud Run containers
  // that boot together from migrating at the same time.
  const c = await db.connect();
  try {
    await c.query("select pg_advisory_lock(727001)");
    await c.query("create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())");
    const done = new Set((await c.query<{ name: string }>("select name from schema_migrations")).rows.map((r) => r.name));
    const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
    const applied: string[] = [];
    for (const f of files) {
      if (done.has(f)) continue;
      const sql = await readFile(path.join(dir, f), "utf8");
      try {
        await c.query("begin");
        await c.query(sql);
        await c.query("insert into schema_migrations (name) values ($1)", [f]);
        await c.query("commit");
        applied.push(f);
      } catch (e) {
        await c.query("rollback");
        throw new Error(`Migration ${f} failed: ${(e as Error).message}`);
      }
    }
    return applied;
  } finally {
    await c.query("select pg_advisory_unlock(727001)").catch(() => {});
    c.release();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const db = createPool();
  migrate(db)
    .then((a) => console.log(a.length ? `Applied: ${a.join(", ")}` : "Database is up to date"))
    .finally(() => db.end());
}
