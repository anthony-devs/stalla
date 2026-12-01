export interface Plan {
  id: "trial" | "growth" | "enterprise";
  name: string;
  /** USD per month, null = talk to us. */
  priceUsd: number | null;
  /** Seats booked per month before overage. */
  includedSeats: number | null;
  overageUsdPerSeat: number | null;
  venues: number | null;
  members: number | null;
  live: boolean;
  blurb: string;
}

// One place to change pricing. The marketing site and dashboard read this through /v1/dash/billing.
export const PLANS: Plan[] = [
  { id: "trial", name: "Sandbox", priceUsd: 0, includedSeats: 2000, overageUsdPerSeat: null, venues: 2, members: 3, live: false, blurb: "Test keys, full widget, no card. Build and demo." },
  { id: "growth", name: "Growth", priceUsd: 199, includedSeats: 20000, overageUsdPerSeat: 0.03, venues: 20, members: 15, live: true, blurb: "Live keys, webhooks and audit log for shipping events." },
  { id: "enterprise", name: "Enterprise", priceUsd: null, includedSeats: null, overageUsdPerSeat: null, venues: null, members: null, live: true, blurb: "Custom volume, SSO, SLA, dedicated support." },
];

export const planById = (id: string) => PLANS.find((p) => p.id === id) ?? PLANS[0]!;
