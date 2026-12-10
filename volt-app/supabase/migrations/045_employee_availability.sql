-- 045: Employee availability → driver picks on Dispatch (owner, 2026-12-10)
--   • employee_availability: a standing weekly pattern. One row per window,
--     weekday 1 = Monday … 7 = Sunday, Eastern wall-clock times. An end time
--     at or before the start means the window runs past midnight. A day with
--     no rows is a day off.
--   • employee_availability_days: one-off changes for a single date. Any rows
--     on a date REPLACE that weekday's pattern: kind 'off' = off all day,
--     kind 'available' = only these hours that day.
--   • Dispatch lists drivers whose availability covers the whole run (leave
--     Volt → back at Volt) and who aren't on another run. Nothing is assigned
--     automatically: office staff / managers / owners pick the driver, and can
--     still pick someone unavailable after a warning.
--   • Everyone on staff can read availability (office staff assign drivers).
--     Owners/managers change anyone's; each employee changes their own.

create table if not exists public.employee_availability (
  id           uuid primary key default gen_random_uuid(),
  employee_id  uuid not null references public.employees(id) on delete cascade,
  weekday      smallint not null check (weekday between 1 and 7),
  start_time   time not null,
  end_time     time not null check (end_time <> start_time),
  updated_by   uuid references public.employees(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists idx_employee_availability_emp on public.employee_availability(employee_id, weekday);

create table if not exists public.employee_availability_days (
  id           uuid primary key default gen_random_uuid(),
  employee_id  uuid not null references public.employees(id) on delete cascade,
  avail_date   date not null,
  kind         text not null check (kind in ('off', 'available')),
  start_time   time,
  end_time     time,
  notes        text,
  updated_by   uuid references public.employees(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (
    (kind = 'off' and start_time is null and end_time is null) or
    (kind = 'available' and start_time is not null and end_time is not null and end_time <> start_time)
  )
);
create index if not exists idx_employee_availability_days on public.employee_availability_days(avail_date, employee_id);

drop trigger if exists set_employee_availability_updated_at on public.employee_availability;
create trigger set_employee_availability_updated_at before update on public.employee_availability
  for each row execute function set_updated_at();
drop trigger if exists set_employee_availability_days_updated_at on public.employee_availability_days;
create trigger set_employee_availability_days_updated_at before update on public.employee_availability_days
  for each row execute function set_updated_at();

alter table public.employee_availability enable row level security;
alter table public.employee_availability_days enable row level security;

-- Read: all active staff.
drop policy if exists employee_availability_staff_read on public.employee_availability;
create policy employee_availability_staff_read on public.employee_availability
  for select using (is_employee());
drop policy if exists employee_availability_days_staff_read on public.employee_availability_days;
create policy employee_availability_days_staff_read on public.employee_availability_days
  for select using (is_employee());

-- Write: owners/managers for anyone.
drop policy if exists employee_availability_admin_write on public.employee_availability;
create policy employee_availability_admin_write on public.employee_availability
  for all using (is_employee_with_roles(array['owner', 'manager']))
  with check (is_employee_with_roles(array['owner', 'manager']));
drop policy if exists employee_availability_days_admin_write on public.employee_availability_days;
create policy employee_availability_days_admin_write on public.employee_availability_days
  for all using (is_employee_with_roles(array['owner', 'manager']))
  with check (is_employee_with_roles(array['owner', 'manager']));

-- Write: each employee their own.
drop policy if exists employee_availability_own_write on public.employee_availability;
create policy employee_availability_own_write on public.employee_availability
  for all using (employee_id in (select e.id from public.employees e where e.user_id = auth.uid() and e.is_active))
  with check (employee_id in (select e.id from public.employees e where e.user_id = auth.uid() and e.is_active));
drop policy if exists employee_availability_days_own_write on public.employee_availability_days;
create policy employee_availability_days_own_write on public.employee_availability_days
  for all using (employee_id in (select e.id from public.employees e where e.user_id = auth.uid() and e.is_active))
  with check (employee_id in (select e.id from public.employees e where e.user_id = auth.uid() and e.is_active));
