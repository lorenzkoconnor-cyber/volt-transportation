// ─── Role-based access control ───────────────────────────────────────────────
// Single source of truth for which employee roles may reach each dashboard route
// and who may see financial figures. Mirrors the role matrix in
// VOLT_PROJECT_REQUIREMENTS.md (Employee Roles) so the UI and the guards can't
// drift apart. Enforced in the dashboard layout, the sidebar, and quick actions.

import type { EmployeeRole } from "@/lib/supabase/types";

export const ALL_ROLES: EmployeeRole[] = ["owner", "manager", "office_staff", "driver"];

// Route → roles allowed to open it. Ordered most-specific-prefix first so the
// first match wins (see canAccessRoute). Every dashboard path should be covered
// by an entry here; anything unmatched is denied by default.
const ROUTE_ACCESS: { prefix: string; roles: EmployeeRole[] }[] = [
  // Everyone sees the calendar; only owners/managers add or change events (RLS on calendar_events).
  { prefix: "/dashboard/calendar",     roles: ["owner", "manager", "office_staff", "driver"] },
  // Owners/managers plan shifts and log hours; everyone else sees only their own schedule (RLS on employee_shifts).
  { prefix: "/dashboard/schedule",     roles: ["owner", "manager", "office_staff", "driver"] },
  { prefix: "/dashboard/reservations", roles: ["owner", "manager", "office_staff"] },
  { prefix: "/dashboard/customers",    roles: ["owner", "manager"] },
  { prefix: "/dashboard/my-trips",     roles: ["owner", "manager", "office_staff", "driver"] },
  { prefix: "/dashboard/dispatch",     roles: ["owner", "manager", "office_staff", "driver"] },
  { prefix: "/dashboard/manifest",     roles: ["owner", "manager", "office_staff", "driver"] },
  { prefix: "/dashboard/ride-along",   roles: ["owner", "manager", "office_staff", "driver"] },
  { prefix: "/dashboard/messages",     roles: ["owner", "manager", "office_staff"] },
  { prefix: "/dashboard/vehicles",     roles: ["owner", "manager"] },
  { prefix: "/dashboard/drivers",      roles: ["owner", "manager"] },
  { prefix: "/dashboard/payments",     roles: ["owner"] },
  { prefix: "/dashboard/verifications", roles: ["owner", "manager", "office_staff"] },
  { prefix: "/dashboard/discount-codes", roles: ["owner", "manager"] },
  { prefix: "/dashboard/reviews",      roles: ["owner", "manager"] },
  { prefix: "/dashboard/reports",      roles: ["owner"] },
  // Drivers see only their own tips (the API filters).
  { prefix: "/dashboard/tips",         roles: ["owner", "manager", "driver"] },
  { prefix: "/dashboard/settings",     roles: ["owner"] },
  // Managers: add, edit, reset passwords, (de)activate and delete office staff & drivers only
  // (enforced in /api/employees/invite).
  { prefix: "/dashboard/employees",    roles: ["owner", "manager"] },
  { prefix: "/dashboard",              roles: ["owner", "manager", "office_staff", "driver"] },
];

/** True if `role` may open `path`. Unmatched paths are denied. */
export function canAccessRoute(path: string, role: EmployeeRole | null | undefined): boolean {
  if (!role) return false;
  const match = ROUTE_ACCESS.find(
    (r) => path === r.prefix || path.startsWith(r.prefix + "/")
  );
  return match ? match.roles.includes(role) : false;
}

/**
 * True if `role` may see booking-level money — reservation totals, payment
 * amounts, refunds, staff pay rates. Only owners and managers can. Office staff and drivers cannot
 * (per the owner's directive). Note: office staff still see prices *inside the
 * take-payment flow* (New Reservation) so they can collect the correct amount —
 * that page opts in explicitly and does not use this flag.
 */
export function canViewFinancials(role: EmployeeRole | null | undefined): boolean {
  return role === "owner" || role === "manager";
}

/**
 * True if `role` may see company-wide revenue (today's revenue, collected today,
 * revenue and lifetime totals). Owners only — managers see single bookings, not
 * the overall figures (owner's decision, 2026-12-16).
 */
export function canViewRevenue(role: EmployeeRole | null | undefined): boolean {
  return role === "owner";
}

/**
 * True if `role` may add, edit, reset the password of, (de)activate or delete an
 * employee whose role is `targetRole`. Owners manage everyone; managers only
 * office staff and drivers. Changing someone's role is always owner-only.
 */
export function canManageEmployee(role: string | null | undefined, targetRole: string): boolean {
  if (role === "owner") return true;
  return role === "manager" && (targetRole === "office_staff" || targetRole === "driver");
}
