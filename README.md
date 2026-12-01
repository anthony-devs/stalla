# Stalla

**Pick your seat. See your view. On any device.**

Stalla is an embeddable seat map for event ticketing. Fans pick seats on a fast 2D venue map and preview the view from their seat before they buy, and it runs smoothly on cheap phones and old laptops. No heavy 3D engine needed.

A product by [AskPinda](https://askpinda.com) · `stalla.askpinda.com` (coming soon)

> 🚧 **Status:** Phase 1 (demo) in progress.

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
  widget/   <stalla-map> web component (SVG + Canvas)
apps/
  demo/     demo site
```

## Getting started

```bash
pnpm install
pnpm test        # run all tests
pnpm dev         # start the demo
```

Requires Node 20+ and pnpm 9.

## Tech

TypeScript · pnpm + Turborepo · Vite · SVG + Canvas · Vitest · GitHub Actions. Coming next: Next.js dashboard, Hono API, Supabase (Postgres + Realtime), Claude API, Flutter SDK.

## Roadmap

1. **Demo**: one arena, map, seat grid, view from seat, holds ← *now*
2. **MVP**: embeddable widget, REST API, webhooks, dashboard
3. **Venue editor**: map editor, AI floor-plan import, analytics
4. **Scale**: React, Node, Flutter and React Native SDKs

## License

© 2026 Anthony Ude / AskPinda. All rights reserved.
