-- 050 — A departure's seats come from the vehicle assigned to it.
--   • Vehicle(s) assigned: total_capacity = the vehicles' capacities added up.
--   • None assigned yet:   total_capacity = booking_settings.default_van_capacity
--     (now 10, the smallest Transit, so any van can run a trip that sold out early).
--   • Never below the seats already booked, so a small vehicle on a busy trip
--     closes it to new bookings instead of failing. Dispatch warns staff.
--   • Customers online can only fill a van to 8; staff can use every seat.
--   Kept in step by triggers on trip_vehicles, vehicles and booking_settings.
--   Past trips keep the size they ran with, so Reports don't change.
--   Apply together with the code that drops the "8 passengers" wording.

create or replace function public.trip_seat_limit(p_trip_id uuid, p_booked integer)
returns integer language sql stable security definer set search_path = public, pg_temp as $$
  select greatest(
    coalesce(p_booked, 0),
    coalesce(
      (select sum(v.capacity)::integer
         from trip_vehicles tv join vehicles v on v.id = tv.vehicle_id
        where tv.trip_id = p_trip_id),
      (select default_van_capacity from booking_settings limit 1),
      10));
$$;
revoke all on function public.trip_seat_limit(uuid, integer) from public, anon, authenticated;

-- Same guard as before, plus: new departures always start at the right size, and
-- office staff may assign vans (which resizes the trip) without being a manager.
create or replace function public.trips_guard()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null and coalesce(get_employee_role(), '') not in ('owner', 'manager') then
    if tg_op in ('INSERT', 'DELETE') then
      raise exception 'Only an owner or manager can add or remove departures.';
    end if;
    if new.departure_date is distinct from old.departure_date
      or new.departure_time is distinct from old.departure_time
      or new.route_id is distinct from old.route_id
      or (new.total_capacity is distinct from old.total_capacity
          and new.total_capacity is distinct from trip_seat_limit(new.id, new.seats_booked))
      or new.is_custom is distinct from old.is_custom
      or new.is_private is distinct from old.is_private then
      raise exception 'Only an owner or manager can change a departure''s time, seats or privacy.';
    end if;
  end if;

  if tg_op = 'DELETE' then return old; end if;

  if tg_op = 'INSERT' then
    new.total_capacity := trip_seat_limit(new.id, new.seats_booked);
  end if;
  if tg_op = 'INSERT' or new.departure_time is distinct from old.departure_time or new.route_id is distinct from old.route_id then
    new.is_custom := not trip_on_schedule(new.route_id, new.departure_time);
  end if;
  if tg_op = 'UPDATE' and new.is_private and not new.is_custom and new.seats_booked = 0 and old.seats_booked > 0 then
    new.is_private := false;
  end if;
  return new;
end;
$$;

create or replace function public.sync_trip_seats()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_today date := (now() at time zone 'America/New_York')::date;
begin
  if tg_table_name = 'trip_vehicles' then
    update trips t set total_capacity = trip_seat_limit(t.id, t.seats_booked)
    where t.departure_date >= v_today
      and ((tg_op <> 'DELETE' and t.id = new.trip_id) or (tg_op <> 'INSERT' and t.id = old.trip_id))
      and t.total_capacity is distinct from trip_seat_limit(t.id, t.seats_booked);
  elsif tg_table_name = 'vehicles' then
    update trips t set total_capacity = trip_seat_limit(t.id, t.seats_booked)
    where t.departure_date >= v_today
      and t.status in ('scheduled', 'boarding')
      and exists (select 1 from trip_vehicles tv where tv.trip_id = t.id and tv.vehicle_id = new.id)
      and t.total_capacity is distinct from trip_seat_limit(t.id, t.seats_booked);
  else -- booking_settings: departures with no vehicle yet
    update trips t set total_capacity = greatest(t.seats_booked, new.default_van_capacity)
    where t.departure_date >= v_today
      and t.status in ('scheduled', 'boarding')
      and not exists (select 1 from trip_vehicles tv where tv.trip_id = t.id)
      and t.total_capacity is distinct from greatest(t.seats_booked, new.default_van_capacity);
  end if;
  return null;
end;
$$;
revoke all on function public.sync_trip_seats() from public, anon, authenticated;

drop trigger if exists trip_vehicles_sync_seats on public.trip_vehicles;
create trigger trip_vehicles_sync_seats
  after insert or delete or update of vehicle_id, trip_id on public.trip_vehicles
  for each row execute function public.sync_trip_seats();

drop trigger if exists vehicles_sync_seats on public.vehicles;
create trigger vehicles_sync_seats
  after update of capacity on public.vehicles
  for each row when (new.capacity is distinct from old.capacity)
  execute function public.sync_trip_seats();

drop trigger if exists settings_sync_seats on public.booking_settings;
create trigger settings_sync_seats
  after update of default_van_capacity on public.booking_settings
  for each row when (new.default_van_capacity is distinct from old.default_van_capacity)
  execute function public.sync_trip_seats();

-- Customers booking online can only fill a van to p_max riders (the app passes 8);
-- staff use increment_seats_booked and can fill the vehicle. Server-only.
create or replace function public.increment_seats_booked_online(p_trip_id uuid, p_count integer, p_max integer)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_count is null or p_count <= 0 or p_max is null then
    raise exception 'Seat count must be positive';
  end if;
  update trips set seats_booked = seats_booked + p_count
  where id = p_trip_id and seats_booked + p_count <= least(total_capacity, p_max);
  if not found then
    raise exception 'Trip % is full online or does not exist', p_trip_id;
  end if;
end;
$$;
revoke all on function public.increment_seats_booked_online(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.increment_seats_booked_online(uuid, integer, integer) to service_role;

-- Bring upcoming departures into line.
alter table public.booking_settings alter column default_van_capacity set default 10;
update public.booking_settings set default_van_capacity = 10;
update public.trips t set total_capacity = trip_seat_limit(t.id, t.seats_booked)
where t.departure_date >= (now() at time zone 'America/New_York')::date
  and t.status in ('scheduled', 'boarding')
  and t.total_capacity is distinct from trip_seat_limit(t.id, t.seats_booked);
