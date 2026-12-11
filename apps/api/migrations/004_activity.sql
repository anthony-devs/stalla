-- One row: when a real visitor last used the API. The idle check stops the demo database
-- once this, and the database's own uptime, are both older than IDLE_MINUTES.
create table if not exists app_activity (
  id int primary key default 1 check (id = 1),
  last_seen timestamptz not null default now()
);
insert into app_activity (id) values (1) on conflict do nothing;
