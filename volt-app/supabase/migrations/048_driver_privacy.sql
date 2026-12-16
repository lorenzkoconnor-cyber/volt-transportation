-- 048 — Drivers can't read customers' personal details (owner, 2026-12-16).
--   Until now any active employee could read customers, reservations, payments
--   and message logs straight from the database. Drivers lose that: their
--   pages get what they need from server routes that leave out phone numbers,
--   emails and addresses (src/lib/driver-privacy.ts).
--   Drivers keep trips, vans, passenger names and boarding.
--   Customers reading their own records is a separate policy, unchanged.
--   Apply AFTER deploying the code that goes with it: the older Boarding List
--   and Calendar read these tables directly and would look empty to drivers.

alter policy customers_employee_read on public.customers
  using (is_employee_with_roles(array['owner', 'manager', 'office_staff']));

alter policy reservations_employee_read on public.reservations
  using (is_employee_with_roles(array['owner', 'manager', 'office_staff']));

alter policy payments_employee_read on public.payments
  using (is_employee_with_roles(array['owner', 'manager', 'office_staff']));

alter policy notifications_employee_read on public.notifications
  using (is_employee_with_roles(array['owner', 'manager', 'office_staff']));

alter policy trip_messages_employee_read on public.trip_messages
  using (is_employee_with_roles(array['owner', 'manager', 'office_staff']));

alter policy trip_rider_updates_employee_read on public.trip_rider_updates
  using (is_employee_with_roles(array['owner', 'manager', 'office_staff']));

alter policy reservation_flights_employee_all on public.reservation_flights
  using (is_employee_with_roles(array['owner', 'manager', 'office_staff']));
