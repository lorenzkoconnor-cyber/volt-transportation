-- 044: Merged trips (owner, 2026-12-08)
-- A van that drops riders at ATL and brings others back is ONE trip, not two.
-- Staff link the Columbus → ATL departure to the ATL → Columbus pickup on
-- Dispatch. Each departure is in at most one merge. Writes go through
-- /api/trips/merge (service role); employees can read.

create table if not exists public.trip_merges (
  dropoff_trip_id uuid primary key references public.trips(id) on delete cascade,
  pickup_trip_id  uuid not null unique references public.trips(id) on delete cascade,
  merged_by       uuid references public.employees(id) on delete set null,
  created_at      timestamptz not null default now(),
  check (dropoff_trip_id <> pickup_trip_id)
);

alter table public.trip_merges enable row level security;
drop policy if exists trip_merges_employee_read on public.trip_merges;
create policy trip_merges_employee_read on public.trip_merges for select using (is_employee());

-- Cancelling either departure, or moving it to another time, ends the merge
-- (staff can merge again if it still fits).
create or replace function public.clear_trip_merge() returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  delete from trip_merges where dropoff_trip_id = new.id or pickup_trip_id = new.id;
  return null;
end $$;
revoke execute on function public.clear_trip_merge() from public, anon, authenticated;

drop trigger if exists trips_clear_merge on public.trips;
create trigger trips_clear_merge after update on public.trips
  for each row when (
    (new.status = 'cancelled' and old.status is distinct from new.status)
    or new.departure_date is distinct from old.departure_date
    or new.departure_time is distinct from old.departure_time
    or new.route_id is distinct from old.route_id
  ) execute function public.clear_trip_merge();
