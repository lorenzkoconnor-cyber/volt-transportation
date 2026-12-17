-- 049 — Infantry Museum stop + VIP Suburban trips.
--   • reservations.columbus_stop: where the rider gets on / off in Columbus.
--     'museum' = National Infantry Museum, 1775 Legacy Way (no extra charge);
--     the van stops there before leaving Volt (src/lib/columbus-stop.ts).
--     A house pickup / drop-off on a leg takes the place of this stop.
--   • vip_trips: private Chevy Suburban trips, added by hand by owners, from
--     anywhere to anywhere. Shown in purple on the Calendar and Dispatch. Read
--     and written only through /api/vip-trips (service role), which hides the
--     price and customer details from roles that may not see them.
--   Apply BEFORE deploying the code that uses these.

alter table public.reservations
  add column if not exists columbus_stop text not null default 'office'
    check (columbus_stop in ('office', 'museum'));

create table if not exists public.vip_trips (
  id              uuid primary key default gen_random_uuid(),
  trip_date       date not null,
  trip_time       time not null,
  from_address    text not null,
  to_address      text not null,
  customer_name   text not null,
  customer_phone  text,
  passengers      integer not null default 1 check (passengers between 1 and 7),
  price_cents     integer not null check (price_cents >= 0),
  is_paid         boolean not null default false,
  driver_id       uuid references public.drivers(id) on delete set null,
  notes           text,
  created_by      uuid references public.employees(id) on delete set null,
  created_by_name text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists idx_vip_trips_date on public.vip_trips(trip_date, trip_time);

drop trigger if exists set_vip_trips_updated_at on public.vip_trips;
create trigger set_vip_trips_updated_at before update on public.vip_trips
  for each row execute function set_updated_at();

-- No policies: only the service role (API routes) can read or write.
alter table public.vip_trips enable row level security;
revoke all on public.vip_trips from anon, authenticated;
