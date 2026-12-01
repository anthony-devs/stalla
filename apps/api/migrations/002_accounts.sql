-- Dashboard accounts, teams, audit trail and idempotent writes

create table users (
  id             uuid primary key default gen_random_uuid(),
  email          text not null unique,
  name           text not null,
  password_hash  text not null,              -- scrypt, see src/accounts.ts
  created_at     timestamptz not null default now()
);

create table memberships (
  org_id      uuid not null references organizations(id) on delete cascade,
  user_id     uuid not null references users(id) on delete cascade,
  role        text not null check (role in ('owner', 'admin', 'developer', 'viewer')),
  created_at  timestamptz not null default now(),
  primary key (org_id, user_id)
);

create table sessions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references users(id) on delete cascade,
  org_id      uuid not null references organizations(id) on delete cascade,
  token_hash  text not null unique,
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now(),
  user_agent  text,
  ip          text
);
create index sessions_user on sessions (user_id);

create table invites (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references organizations(id) on delete cascade,
  email       text not null,
  role        text not null check (role in ('admin', 'developer', 'viewer')),
  token_hash  text not null unique,
  invited_by  uuid references users(id) on delete set null,
  expires_at  timestamptz not null,
  accepted_at timestamptz,
  created_at  timestamptz not null default now()
);

create table audit_logs (
  id          bigint generated always as identity primary key,
  org_id      uuid not null references organizations(id) on delete cascade,
  actor_type  text not null check (actor_type in ('user', 'api_key', 'system')),
  actor_id    text,
  actor_label text,
  action      text not null,                 -- e.g. event.created, api_key.revoked
  target      text,
  meta        jsonb not null default '{}',
  ip          text,
  created_at  timestamptz not null default now()
);
create index audit_org_time on audit_logs (org_id, created_at desc);

-- Same Idempotency-Key + same org = same response, so retried payments never double-confirm.
create table idempotency_keys (
  org_id      uuid not null references organizations(id) on delete cascade,
  key         text not null,
  method      text not null,
  path        text not null,
  status      int,
  response    jsonb,
  created_at  timestamptz not null default now(),
  primary key (org_id, key)
);

alter table api_keys add column label text;
alter table api_keys add column last_used_at timestamptz;
alter table organizations add column plan text not null default 'trial';

create index bookings_event_time on bookings (event_id, created_at desc);
