# Stalla

**Pick your seat. See your view. On any device.**

Stalla is an embeddable seat map for event ticketing. Fans pick seats on a fast 2D venue map and preview the view from their seat before they buy, and it runs smoothly on cheap phones and old laptops. No heavy 3D engine needed.

A product by [AskPinda](https://askpinda.com) · `stalla.askpinda.com` (coming soon)

> **Status:** live API, business dashboard (teams, roles, audit log, keys, webhooks) and widget working. Deploy next.

## Why

Most seat maps are either flat and confusing, or 3D showpieces that melt low-end devices. Stalla aims for the middle: an SVG + Canvas map that feels premium, a 2.5D view-from-seat preview, and seat holds that can never double-book.

## Features (planned)

- **Venue map**: SVG sections with price heatmap, budget filter and group-seat finder
- **Seat grid**: thousands of seats drawn on Canvas, smooth on budget phones
- **View from your seat**: a 2.5D preview from every seat, with parallax
- **Safe holds**: all-or-nothing seat holds with a timer, so two buyers can never get the same seat
- **Embed anywhere**: one web component (`<stalla-map>`), REST API and webhooks
- **Light and dark**: follows the system, or set `theme="light" | "dark"`
- **AI venue setup**: upload a floor plan, get a draft seat map

## Monorepo

```
packages/
  core/     venue model, seat holds, seating logic (framework-free TypeScript)
  widget/   <stalla-map> web component (SVG + Canvas), offline or live mode
apps/
  api/        REST API: Node, Express 5, Postgres
  dashboard/  business dashboard: React + Vite
  demo/       demo site
```

## How seat holds work

Two fans tapping the same seat at the same moment must never both get it. Every hold is one Postgres transaction:

1. Lock the requested seat rows with `SELECT … FOR UPDATE`, always in seat-id order so racing buyers queue up instead of deadlocking.
2. A seat can be taken if it's open, already yours, or its hold has expired. Expiry is checked right there, so the background sweeper isn't needed for correctness.
3. All seats or none: if any seat is taken, nothing changes and the API answers `409` with the seats that were lost.
4. On commit, `NOTIFY` sends the change to every API instance, and each pushes it to its connected browsers over Server-Sent Events.

The test suite fires 300 simultaneous buyers at 40 overlapping seats and checks that no seat ever has two owners.

## API at a glance

| Method | Path | Key | What it does |
| --- | --- | --- | --- |
| `POST` | `/v1/venues` | secret | Create a venue (arena template for now) |
| `POST` | `/v1/events` | secret | Create an event with section prices |
| `GET` | `/v1/events/:id` | public | Venue layout, prices and seats for the widget |
| `GET` | `/v1/events/:id/seats` | public | Seats that are held or sold right now |
| `GET` | `/v1/events/:id/stream` | public | Live seat changes (SSE) |
| `POST` | `/v1/holds` | public | Hold seats for a session (all-or-nothing) |
| `DELETE` | `/v1/holds/:id` | public | Release a hold |
| `POST` | `/v1/holds/:id/confirm` | secret | Turn a hold into a booking after payment |
| `POST` | `/v1/webhooks` | secret | Subscribe to `hold.*` and `booking.confirmed` |

Webhooks are signed with HMAC-SHA256 (`stalla-signature: t=…,v1=…`) and retried with backoff.

## Embed

```html
<!-- a standalone widget.js bundle ships with the next release; for now import @stalla/widget -->
<stalla-map api="https://api.stalla.askpinda.com" key="pk_live_…" event="EVENT_ID"></stalla-map>
```

Listen for `checkout:ready`, take payment, then confirm the hold from your server with your secret key.

## Getting started

```bash
pnpm install
pnpm dev                 # offline demo with a simulated crowd
```

With the live backend (needs Docker for Postgres):

```bash
pnpm db:up               # Postgres on :5432
pnpm seed                # prints a public key and event id
cp apps/demo/.env.example apps/demo/.env.local   # paste them in
pnpm dev:api             # API on :8080
pnpm dev                 # demo now uses the API
```

Open two browser windows and hold seats in one: the other updates live.

Requires Node 20+ and pnpm 9. Deploying: see [docs/DEPLOY.md](docs/DEPLOY.md).

## Tech

TypeScript · pnpm + Turborepo · Vite · SVG + Canvas · Node + Express 5 · PostgreSQL (LISTEN/NOTIFY) · Server-Sent Events · Vitest + Supertest · GitHub Actions · Docker → Cloud Run · Firebase Hosting. Coming next: business dashboard, venue map editor, Claude-powered floor-plan import, Flutter SDK.

## Roadmap

1. **Demo**: one arena, map, seat grid, view from seat, holds ✓
2. **MVP**: live API, holds in Postgres, realtime, webhooks ✓ · dashboard ← *next*
3. **Venue editor**: map editor, AI floor-plan import, analytics
4. **Scale**: React, Node, Flutter and React Native SDKs

## License

© 2026 Anthony Ude / AskPinda. All rights reserved.
