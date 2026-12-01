import { generateArena, initialSoldSeats } from "@stalla/core";
import { createApiKey } from "./auth";
import { migrate } from "./db/migrate";
import { createPool } from "./db/pool";
import { createArenaVenue, createEvent } from "./venues";

/** Creates a demo org, API keys, the Kestrel Arena venue and one on-sale event. */
async function main() {
  const db = createPool();
  await migrate(db);
  const org = (await db.query<{ id: string }>("insert into organizations (name) values ('AskPinda Demo') returning id")).rows[0]!;
  const pk = await createApiKey(db, org.id, "public");
  const sk = await createApiKey(db, org.id, "secret");
  const venue = await createArenaVenue(db, org.id, "Kestrel Arena");
  const startsAt = new Date(Date.now() + 30 * 864e5).toISOString();
  const ev = await createEvent(db, org.id, { venueId: venue.id, name: "Kestrel Hawks vs Ashford Owls", startsAt });

  // Same pre-sold pattern as the offline demo, so the map doesn't start empty.
  const sold = [...initialSoldSeats(generateArena())];
  await db.query("update event_seats set status = 'sold' where event_id = $1 and seat_id = any($2::text[])", [ev.id, sold]);

  console.log(`
Seeded ${venue.seats} seats in ${venue.sections} sections.

  STALLA_PUBLIC_KEY=${pk}
  STALLA_SECRET_KEY=${sk}
  STALLA_EVENT_ID=${ev.id}

For the demo app, put these in apps/demo/.env.local:

  VITE_STALLA_API=http://localhost:8080
  VITE_STALLA_KEY=${pk}
  VITE_STALLA_EVENT=${ev.id}
`);
  await db.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
