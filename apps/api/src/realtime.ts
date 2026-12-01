import type { Response } from "express";
import pg from "pg";
import { CHANNEL, type SeatChange } from "./holds";

/**
 * Live seat updates over Server-Sent Events.
 *
 * Every API instance LISTENs on one Postgres channel. Whichever instance commits
 * a hold, the NOTIFY reaches all of them, and each pushes it to the browsers
 * connected to it. No Redis needed, and it works the same on one Cloud Run
 * container or twenty.
 */
export class Realtime {
  private clients = new Map<string, Set<Response>>();
  private listener: pg.Client | undefined;
  private beat: ReturnType<typeof setInterval> | undefined;
  private stopped = false;

  constructor(private databaseUrl: string) {}

  async start() {
    this.stopped = false;
    await this.connect();
    // Comment lines keep proxies and load balancers from closing idle streams.
    this.beat = setInterval(() => this.each((res) => res.write(": ping\n\n")), 20_000);
  }

  private async connect() {
    const client = new pg.Client({ connectionString: this.databaseUrl });
    client.on("notification", (msg) => {
      if (msg.channel !== CHANNEL || !msg.payload) return;
      try {
        const { eventId, changes } = JSON.parse(msg.payload) as { eventId: string; changes: SeatChange[] };
        this.send(eventId, "changes", changes);
      } catch {
        /* ignore malformed payloads */
      }
    });
    client.on("error", () => this.reconnect());
    client.on("end", () => this.reconnect());
    await client.connect();
    await client.query(`listen ${CHANNEL}`);
    this.listener = client;
  }

  private reconnect() {
    if (this.stopped) return;
    this.listener?.removeAllListeners();
    this.listener = undefined;
    setTimeout(() => this.connect().catch(() => this.reconnect()), 1000);
  }

  subscribe(eventId: string, res: Response) {
    let set = this.clients.get(eventId);
    if (!set) this.clients.set(eventId, (set = new Set()));
    set.add(res);
    res.on("close", () => {
      set!.delete(res);
      if (!set!.size) this.clients.delete(eventId);
    });
  }

  send(eventId: string, type: string, data: unknown) {
    const set = this.clients.get(eventId);
    if (!set) return;
    const frame = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of set) res.write(frame);
  }

  get connections() {
    let n = 0;
    for (const s of this.clients.values()) n += s.size;
    return n;
  }

  private each(fn: (res: Response) => void) {
    for (const set of this.clients.values()) for (const res of set) fn(res);
  }

  async stop() {
    this.stopped = true;
    clearInterval(this.beat);
    this.each((res) => res.end());
    this.clients.clear();
    await this.listener?.end().catch(() => {});
  }
}
