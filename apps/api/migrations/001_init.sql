-- Stalla core schema
create extension if not exists pgcrypto;

create table organizations (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  created_at  timestamptz not null default now()
);

create table api_keys (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references organizations(id) on delete cascade,
  kind        text not null check (kind in ('public', 'secret')),
  mode        text not null check (mode in ('test', 'live')),
  prefix      text not null,               -- first characters, safe to show in a dashboard
  hash        text not null unique,        -- sha256 of the full key; the key itself is never stored
  created_at  timestamptz not null default now(),
  revoked_at  timestamptz
);

create table venues (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references organizations(id) on delete cascade,
  name        text not null,
  layout      jsonb not null,              -- court, bounds, section outlines (no seats)
  created_at  timestamptz not null default now()
);

create table venue_seats (
  venue_id    uuid not null references venues(id) on delete cascade,
  seat_id     text not null,
  ord         int  not null,               -- original drawing order inside the venue
  section_id  text not null,
  row         text not null,
  number      int  not null,
  x           real not null,
  y           real not null,
  angle       real not null,
  depth       real not null,
  primary key (venue_id, seat_id)
);
create index venue_seats_section on venue_seats (venue_id, section_id);

create table events (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references organizations(id) on delete cascade,
  venue_id      uuid not null references venues(id),
  name          text not null,
  starts_at     timestamptz not null,
  hold_seconds  int  not null default 600 check (hold_seconds between 30 and 3600),
  max_seats     int  not null default 8 check (max_seats between 1 and 50),
  created_at    timestamptz not null default now()
);

create table event_sections (
  event_id     uuid not null references events(id) on delete cascade,
  section_id   text not null,
  price_cents  int  not null check (price_cents >= 0),
  primary key (event_id, section_id)
);

create table holds (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references events(id) on delete cascade,
  session_id  text not null,
  seat_ids    text[] not null,
  status      text not null default 'active' check (status in ('active', 'released', 'expired', 'confirmed', 'replaced')),
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now()
);
create index holds_active on holds (event_id, session_id) where status = 'active';
create index holds_expiry on holds (expires_at) where status = 'active';

create table event_seats (
  event_id    uuid not null references events(id) on delete cascade,
  seat_id     text not null,
  section_id  text not null,
  status      text not null default 'open' check (status in ('open', 'held', 'sold', 'blocked')),
  hold_id     uuid references holds(id),
  updated_at  timestamptz not null default now(),
  primary key (event_id, seat_id),
  -- a held seat always points at its hold, an open or sold seat never does
  check ((status = 'held') = (hold_id is not null))
);
create index event_seats_hold on event_seats (hold_id) where hold_id is not null;
create index event_seats_taken on event_seats (event_id) where status <> 'open';

create table bookings (
  id            uuid primary key default gen_random_uuid(),
  hold_id       uuid not null unique references holds(id),
  event_id      uuid not null references events(id) on delete cascade,
  seat_ids      text[] not null,
  external_ref  text,
  created_at    timestamptz not null default now()
);

create table webhook_endpoints (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references organizations(id) on delete cascade,
  url         text not null,
  secret      text not null,
  events      text[] not null,
  created_at  timestamptz not null default now()
);

create table webhook_deliveries (
  id               uuid primary key default gen_random_uuid(),
  endpoint_id      uuid not null references webhook_endpoints(id) on delete cascade,
  event_type       text not null,
  payload          jsonb not null,
  attempts         int  not null default 0,
  next_attempt_at  timestamptz not null default now(),
  delivered_at     timestamptz,
  last_error       text,
  created_at       timestamptz not null default now()
);
create index webhook_due on webhook_deliveries (next_attempt_at) where delivered_at is null;
