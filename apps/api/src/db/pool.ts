import pg from "pg";
import { config } from "../config";

// Return bigint counts as numbers; our counts never get near 2^53.
pg.types.setTypeParser(20, (v) => Number(v));

export type Db = pg.Pool;
export type Tx = pg.PoolClient;

export function createPool(url = config.databaseUrl): Db {
  return new pg.Pool({ connectionString: url, max: Number(process.env.PG_POOL_MAX ?? 10) });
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
