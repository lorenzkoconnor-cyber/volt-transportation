import { NextRequest, NextResponse } from "next/server";
import { requireStaff } from "@/lib/staff-booking";
import { ALL_STAFF } from "@/lib/driver-runs-auth";
import { UUID_RE, driverForEmployee } from "@/lib/driver-runs-server";
import { hideContactDetails } from "@/lib/driver-privacy";
import { canViewFinancials } from "@/lib/permissions";
import type { EmployeeRole } from "@/lib/supabase/types";
import { VIP_MAX_PASSENGERS, type VipTrip } from "@/lib/vip";

// VIP Chevy Suburban trips. Everyone on the team can see them; only owners add,
// change or delete them. Drivers never get the price or phone, and get the
// addresses only for a trip they're driving.

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/* eslint-disable @typescript-eslint/no-explicit-any */

// GET /api/vip-trips?from=2026-12-01&to=2026-12-31
export async function GET(request: NextRequest) {
  const ctx = await requireStaff(ALL_STAFF);
  if (ctx instanceof NextResponse) return ctx;
  const from = request.nextUrl.searchParams.get("from") ?? "";
  const to = request.nextUrl.searchParams.get("to") ?? "";
  if (!DATE_RE.test(from) || !DATE_RE.test(to)) return bad("Choose the dates.");

  const role = ctx.employee.role as EmployeeRole;
  const isDriver = role === "driver";
  const showMoney = canViewFinancials(role);
  const [{ data, error }, me] = await Promise.all([
    ctx.sb.from("vip_trips").select("*, driver:drivers(first_name, last_name)")
      .gte("trip_date", from).lte("trip_date", to).order("trip_date").order("trip_time").limit(1000),
    isDriver ? driverForEmployee(ctx.sb, ctx.employee.id) : null,
  ]);
  if (error) {
    console.error("[vip-trips]", error);
    return bad("Couldn't load the VIP trips.", 500);
  }
  const trips = (data ?? []).map((t: any): VipTrip => {
    const mine = !isDriver || (!!me && t.driver_id === me.id);
    return {
      id: t.id,
      date: t.trip_date,
      time: String(t.trip_time).slice(0, 5),
      from: mine ? t.from_address : "",
      to: mine ? t.to_address : "",
      customerName: t.customer_name,
      customerPhone: isDriver ? "" : t.customer_phone ?? "",
      passengers: t.passengers,
      priceCents: showMoney ? t.price_cents : null,
      isPaid: showMoney ? t.is_paid : null,
      driverId: t.driver_id,
      driverName: t.driver ? `${t.driver.first_name} ${t.driver.last_name}`.trim() : null,
      notes: isDriver ? (mine ? hideContactDetails(t.notes ?? "") : "") : t.notes ?? "",
    };
  });
  return NextResponse.json({ trips });
}

// POST /api/vip-trips { id?, date, time, from, to, … } — add, or change when there's an id
export async function POST(request: NextRequest) {
  const ctx = await requireStaff(["owner"]);
  if (ctx instanceof NextResponse) return ctx;
  const b = await request.json().catch(() => ({}));

  const row = {
    trip_date: text(b.date, 10),
    trip_time: text(b.time, 5),
    from_address: text(b.from, 300),
    to_address: text(b.to, 300),
    customer_name: text(b.customerName, 120),
    customer_phone: text(b.customerPhone, 30) || null,
    passengers: Number(b.passengers),
    price_cents: typeof b.priceCents === "number" ? b.priceCents : NaN,
    is_paid: b.isPaid === true,
    driver_id: typeof b.driverId === "string" && UUID_RE.test(b.driverId) ? b.driverId : null,
    notes: text(b.notes, 1000) || null,
  };
  if (!DATE_RE.test(row.trip_date) || !TIME_RE.test(row.trip_time)) return bad("Choose the date and time.");
  if (!row.from_address || !row.to_address) return bad("Choose where the trip starts and ends.");
  if (row.from_address === row.to_address) return bad("The start and end are the same place.");
  if (!row.customer_name) return bad("Enter the customer's name.");
  if (!Number.isInteger(row.passengers) || row.passengers < 1 || row.passengers > VIP_MAX_PASSENGERS) {
    return bad(`The Suburban takes 1 to ${VIP_MAX_PASSENGERS} passengers.`);
  }
  if (!Number.isInteger(row.price_cents) || row.price_cents < 0 || row.price_cents > 10_000_000) return bad("Enter the price.");

  if (b.id !== undefined) {
    if (typeof b.id !== "string" || !UUID_RE.test(b.id)) return bad("Trip not found.", 404);
    const { data, error } = await ctx.sb.from("vip_trips").update(row).eq("id", b.id).select("id").maybeSingle();
    if (error) { console.error("[vip-trips]", error); return bad("Couldn't save the trip.", 500); }
    return data ? NextResponse.json({ id: data.id }) : bad("That trip was deleted.", 404);
  }
  const { data, error } = await ctx.sb.from("vip_trips")
    .insert({ ...row, created_by: ctx.employee.id, created_by_name: ctx.employee.name }).select("id").single();
  if (error) { console.error("[vip-trips]", error); return bad("Couldn't save the trip.", 500); }
  return NextResponse.json({ id: data.id });
}

// DELETE /api/vip-trips?id=…
export async function DELETE(request: NextRequest) {
  const ctx = await requireStaff(["owner"]);
  if (ctx instanceof NextResponse) return ctx;
  const id = request.nextUrl.searchParams.get("id") ?? "";
  if (!UUID_RE.test(id)) return bad("Trip not found.", 404);
  const { error } = await ctx.sb.from("vip_trips").delete().eq("id", id);
  if (error) { console.error("[vip-trips]", error); return bad("Couldn't delete the trip.", 500); }
  return NextResponse.json({ ok: true });
}
