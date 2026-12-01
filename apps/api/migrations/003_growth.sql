-- Password reset, two-factor sign-in, billing requests

create table password_resets (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references users(id) on delete cascade,
  token_hash  text not null unique,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);

alter table users add column totp_secret text;
alter table users add column totp_enabled boolean not null default false;

-- Step between "password ok" and "code ok" for accounts with 2FA on.
create table login_challenges (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references users(id) on delete cascade,
  org_id      uuid not null references organizations(id) on delete cascade,
  token_hash  text not null unique,
  attempts    int not null default 0,
  expires_at  timestamptz not null
);

alter table organizations add column plan_requested text;
alter table organizations add column is_demo boolean not null default false;
alter table venues add column source text not null default 'template';
