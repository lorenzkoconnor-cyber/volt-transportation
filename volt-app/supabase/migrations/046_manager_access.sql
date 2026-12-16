-- 046: Manager access (owner's decision, 2026-12-16)
--   Managers no longer open Payments, Reports or Settings. The pages and API
--   routes already refuse them; this closes the direct database path too.
--   • Settings tables and the Profit Calculator's company costs → owners only.
--   • Server routes use the service role, so bookings, tips and van photos are
--     unaffected. booking_settings and active routes stay readable.
--   • Payments stay readable by staff: each reservation shows its own payments.

alter policy booking_settings_admin_update on public.booking_settings
  using (is_employee_with_roles(array['owner']));

alter policy routes_admin_all on public.routes
  using (is_employee_with_roles(array['owner']));

alter policy message_templates_staff_read on public.message_templates
  using (is_employee_with_roles(array['owner']));

alter policy settings_changes_read on public.settings_changes
  using (is_employee_with_roles(array['owner']));

alter policy system_status_staff_read on public.system_status
  using (is_employee_with_roles(array['owner']));

alter policy staff_alert_subscriptions_manage on public.staff_alert_subscriptions
  using (is_employee_with_roles(array['owner']))
  with check (is_employee_with_roles(array['owner']));

alter policy business_expenses_admin_read on public.business_expenses
  using (is_employee_with_roles(array['owner']));

alter policy business_expenses_admin_insert on public.business_expenses
  with check (is_employee_with_roles(array['owner']));

alter policy business_expenses_admin_update on public.business_expenses
  using (is_employee_with_roles(array['owner']))
  with check (is_employee_with_roles(array['owner']));
