export const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ?? "";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

// While the demo database is asleep the API answers 503 "waking_up". Requests wait and
// retry on their own, and the banner in the app listens here to say what is happening.
let waiting = 0;
const wakeListeners = new Set<(on: boolean) => void>();
export const onWaking = (fn: (on: boolean) => void) => (wakeListeners.add(fn), () => void wakeListeners.delete(fn));
const setWaiting = (d: number) => {
  const was = waiting > 0;
  waiting += d;
  if (was !== waiting > 0) wakeListeners.forEach((f) => f(waiting > 0));
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Calls the dashboard API with the session cookie and the anti-CSRF header. */
export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  let res!: Response;
  let json: any = {};
  let counted = false;
  try {
    for (let attempt = 0; attempt < 30; attempt++) {
      res = await fetch(`${BASE}/v1/dash${path}`, {
        method: opts.method ?? "GET",
        credentials: "include",
        headers: { "x-stalla-client": "dashboard", ...(opts.body ? { "content-type": "application/json" } : {}) },
        body: opts.body ? JSON.stringify(opts.body) : undefined,
      });
      json = await res.json().catch(() => ({}));
      if (res.status !== 503 || json?.error?.code !== "waking_up") break;
      if (!counted) (counted = true), setWaiting(1);
      await sleep(3000);
    }
  } finally {
    if (counted) setWaiting(-1);
  }
  if (!res.ok) {
    const e = json.error ?? {};
    const first = Array.isArray(e.details) ? e.details[0]?.message : undefined;
    throw new ApiError(res.status, e.code ?? "error", first ?? e.message ?? `Request failed (${res.status})`, e.details);
  }
  return json as T;
}

export const money = (cents: number | string) =>
  `$${(Number(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

export const num = (n: number | string) => Number(n).toLocaleString("en-US");

export function when(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function ago(iso: string | null) {
  if (!iso) return "Never";
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return "Just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
