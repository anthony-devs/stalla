import { buildApp } from "./app";
import { config } from "./config";
import { migrate } from "./db/migrate";
import { createPool, waitForDb } from "./db/pool";
import { purgeDemoAccounts } from "./growth";
import { sweepExpired } from "./holds";
import { Realtime } from "./realtime";
import { deliverWebhooks } from "./webhooks";

const db = createPool();
const realtime = new Realtime(config.databaseUrl);

function every(ms: number, name: string, job: () => Promise<unknown>) {
  let running = false;
  return setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await job();
    } catch (e) {
      console.error(`[${name}]`, (e as Error).message);
    } finally {
      running = false;
    }
  }, ms);
}

let ready = false;

async function main() {
  // Listen first, so Cloud Run sees the container as started and requests get a quick,
  // retryable "waking up" answer while a sleeping database comes back.
  const server = buildApp(db, realtime, () => ready).listen(config.port, () => console.log(`stalla api listening on :${config.port}`));
  const timers: ReturnType<typeof setInterval>[] = [];

  const boot = async () => {
    // Keep trying for as long as this container lives: a stopped demo database is started by
    // the first real visitor (see sleep.ts), which can take a few minutes.
    await waitForDb(db, { tries: Infinity, delayMs: 5000, quietEvery: 12 });
    const applied = await migrate(db);
    if (applied.length) console.log(`migrations applied: ${applied.join(", ")}`);
    await realtime.start();
    timers.push(every(config.sweepEveryMs, "sweep", () => sweepExpired(db)), every(config.webhookEveryMs, "webhooks", () => deliverWebhooks(db)), every(3_600_000, "demo-purge", () => purgeDemoAccounts(db)));
    ready = true;
    console.log("database ready");
  };
  boot().catch((e) => {
    console.error("boot failed, exiting so Cloud Run retries:", (e as Error).message);
    process.exit(1);
  });

  // Cloud Run sends SIGTERM before stopping a container.
  const shutdown = async () => {
    timers.forEach(clearInterval);
    server.close();
    await realtime.stop().catch(() => {});
    await db.end().catch(() => {});
    process.exit(0);
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
