import { migrate } from "./migrate";
import { createPool } from "./pool";

const db = createPool();
migrate(db)
  .then((a) => console.log(a.length ? `Applied: ${a.join(", ")}` : "Database is up to date"))
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.end());
