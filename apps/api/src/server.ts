import { buildApp } from "./app";
import { config } from "./config";
import { migrate } from "./db/migrate";
import { createPool } from "./db/pool";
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

async function main() {
  const applied = await migrate(db);
  if (applied.length) console.log(`migrations applied: ${applied.join(", ")}`);
  await realtime.start();

  const timers = [every(config.sweepEveryMs, "sweep", () => sweepExpired(db)), every(config.webhookEveryMs, "webhooks", () => deliverWebhooks(db)), every(3_600_000, "demo-purge", () => purgeDemoAccounts(db))];
  const server = buildApp(db, realtime).listen(config.port, () => console.log(`stalla api listening on :${config.port}`));

  // Cloud Run sends SIGTERM before stopping a container.
  const shutdown = async () => {
    timers.forEach(clearInterval);
    server.close();
    await realtime.stop();
    await db.end();
    process.exit(0);
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
