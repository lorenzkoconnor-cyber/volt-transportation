import { NextRequest, NextResponse } from "next/server";
import { requireStaff } from "@/lib/staff-booking";
import { ALL_STAFF } from "@/lib/driver-runs-auth";
import { UUID_RE, applyRunAction, loadRuns } from "@/lib/driver-runs-server";
import { easternInstant } from "@/lib/driver-run";

// POST /api/trips/<trip id>/depart
// Boarding List "Mark Trip Departed". Besides setting the trip to in progress,
// it records "Left Volt" for every van on the trip whose driver hasn't tapped
// it yet — so riders waiting at ATL still get the on-the-way text with their
// tracking link if the driver forgets (owner, 2026-11-29). A rider is only
// ever texted once per trip, whoever taps first.
export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireStaff(ALL_STAFF);
  if (ctx instanceof NextResponse) return ctx;
  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Trip not found." }, { status: 404 });

  const { data: trip } = await ctx.sb.from("trips")
    .select("id, status, departure_date, departure_time, route:routes(origin_key)").eq("id", id).maybeSingle();
  if (!trip) return NextResponse.json({ error: "Trip not found." }, { status: 404 });
  if (!["scheduled", "boarding", "in_progress"].includes(trip.status)) {
    return NextResponse.json({ error: "This trip can't be marked departed." }, { status: 409 });
  }

  const { data: tvs } = await ctx.sb.from("trip_vehicles").select("id").eq("trip_id", id);
  const runs = tvs?.length ? await loadRuns(ctx.sb, { tripVehicleIds: tvs.map((t: { id: string }) => t.id) }) : [];
  const action = { actor: "office" as const, employeeId: ctx.employee.id, employeeName: ctx.employee.name };

  let vansMarked = 0;
  for (const run of runs) {
    if (run.events.some((e) => e.kind === "left_volt")) continue; // driver already tapped it
    const r = await applyRunAction(ctx.sb, run, action, { kind: "left_volt", clientId: `office-depart:${run.tripVehicleId}` });
    if (r.ok && !r.duplicate) vansMarked++;
  }

  // An ATL pickup marked before its pickup time means the van just left Volt:
  // keep the trip open (staff can still book / add ride-alongs at ATL). The
  // status job sets it in progress at the pickup time.
  const fromAtl = (trip.route as { origin_key?: string } | null)?.origin_key === "atl";
  const beforePickup = easternInstant(trip.departure_date, String(trip.departure_time).slice(0, 5)) > new Date().toISOString();
  const statusChanged = !(fromAtl && beforePickup);
  if (statusChanged) {
    const { error } = await ctx.sb.from("trips").update({ status: "in_progress" }).eq("id", id).in("status", ["scheduled", "boarding"]);
    if (error) {
      console.error("[trips/depart]", error);
      return NextResponse.json({ error: "Couldn't mark the trip departed." }, { status: 500 });
    }
  }
  return NextResponse.json({ ok: true, vans: runs.length, vansMarked, fromAtl, statusChanged });
}
