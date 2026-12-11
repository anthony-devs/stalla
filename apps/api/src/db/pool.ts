import pg from "pg";
import { config } from "../config";

// Return bigint counts as numbers; our counts never get near 2^53.
pg.types.setTypeParser(20, (v) => Number(v));

export type Db = pg.Pool;
export type Tx = pg.PoolClient;

/**
 * A small pool: the demo database may be a free or stopped-when-idle one, and a few
 * connections is plenty for it. Raise PG_POOL_MAX for real traffic.
 */
export function createPool(url = config.databaseUrl): Db {
  const pool = new pg.Pool({
    connectionString: url,
    max: Number(process.env.PG_POOL_MAX ?? 5),
    connectionTimeoutMillis: Number(process.env.PG_CONNECT_TIMEOUT_MS ?? 8000),
    idleTimeoutMillis: 30_000,
    keepAlive: true,
  });
  // An idle connection can be dropped when the database stops or sleeps. Without this
  // handler Node would treat it as a crash.
  pool.on("error", (e) => console.warn("[pool] idle connection dropped:", e.message));
  return pool;
}

/** Waits for the database to accept connections, retrying while it wakes up. */
export async function waitForDb(db: Db, { tries = 40, delayMs = 3000, quietEvery = 1, log = console.log } = {}) {
  for (let i = 1; ; i++) {
    try {
      await db.query("select 1");
      return;
    } catch (e) {
      if (i >= tries) throw e;
      if (i % quietEvery === 1 || quietEvery === 1) log(`database not ready (${(e as Error).message}); retry ${i} in ${delayMs / 1000}s`);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

const RETRYABLE = new Set(["40P01", "40001"]); // deadlock detected, serialization failure

/**
 * Runs fn in a transaction, rolling back on any error. If Postgres aborts it
 * because of a deadlock (two transactions locking the same rows in a different
 * order, e.g. a hold racing the expiry sweeper), the whole thing is retried.
 */
export async function tx<T>(db: Db, fn: (c: Tx) => Promise<T>, attempts = 4): Promise<T> {
  for (let i = 1; ; i++) {
    const c = await db.connect();
    try {
      await c.query("begin");
      const out = await fn(c);
      await c.query("commit");
      return out;
    } catch (e) {
      await c.query("rollback").catch(() => {});
      const code = (e as { code?: string }).code;
      if (i < attempts && code && RETRYABLE.has(code)) {
        await new Promise((r) => setTimeout(r, 5 + Math.random() * 20 * i));
        continue;
      }
      throw e;
    } finally {
      c.release();
    }
  }
}
