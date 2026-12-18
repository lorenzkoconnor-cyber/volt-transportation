import { NextRequest, NextResponse } from "next/server";
import { requireStaff, type StaffContext } from "@/lib/staff-booking";
import { OFFICE } from "@/lib/driver-runs-auth";
import { UUID_RE, applyRunAction, loadRuns } from "@/lib/driver-runs-server";
import { easternToday } from "@/lib/format";
import { mergeWait, STRAIGHT_THROUGH_MINUTES } from "@/lib/trip-merge";

/* eslint-disable @typescript-eslint/no-explicit-any */

// POST   /api/trips/merge { dropoffTripId, pickupTripId, switchVan? } — count both as one trip
// DELETE /api/trips/merge { tripId }                                  — separate them again
//
// Merging puts the same van and driver on both departures. If each already has
// a different van, the first call answers 409 { needsSwitch } so staff can
// confirm moving the pickup onto the drop-off's van.
//
// Allowed right up to and during the trip, or after it, as long as it's today.

const fail = (error: string, status: number, extra = {}) => NextResponse.json({ error, ...extra }, { status });

export async function POST(request: NextRequest) {
  const ctx = await requireStaff(OFFICE);
  if (ctx instanceof NextResponse) return ctx;
  const body = await request.json().catch(() => ({}));
  const dropId = String(body.dropoffTripId ?? "");
  const pickId = String(body.pickupTripId ?? "");
  if (!UUID_RE.test(dropId) || !UUID_RE.test(pickId)) return fail("Trip not found.", 404);

  const { data: rows } = await ctx.sb.from("trips")
    .select("id, status, departure_date, departure_time, route:routes(origin_key, duration_minutes), " +
      "trip_vehicles(id, vehicle_id, driver_id, vehicle:vehicles(name))")
    .in("id", [dropId, pickId]);
  const drop = (rows ?? []).find((t: any) => t.id === dropId) as any;
  const pick = (rows ?? []).find((t: any) => t.id === pickId) as any;
  if (!drop || !pick) return fail("Trip not found.", 404);
  if (mergeWait(drop, pick) === null) return fail("One van can't do both of these: the pickup has to be after the drop-off, on the same day.", 400);
  if (pick.departure_date < easternToday()) return fail("Past trips can't be merged.", 400);

  // Same van + driver on both.
  const dv = drop.trip_vehicles ?? [];
  const pv = pick.trip_vehicles ?? [];
  const shared = dv.find((a: any) => pv.some((b: any) => b.vehicle_id === a.vehicle_id));
  let assign: (() => PromiseLike<{ error: any }>) | null = null;
  if (shared) {
    const other = pv.find((b: any) => b.vehicle_id === shared.vehicle_id);
    if (shared.driver_id && !other.driver_id) {
      assign = () => ctx.sb.from("trip_vehicles").update({ driver_id: shared.driver_id }).eq("id", other.id);
    } else if (other.driver_id && !shared.driver_id) {
      assign = () => ctx.sb.from("trip_vehicles").update({ driver_id: other.driver_id }).eq("id", shared.id);
    } else if (shared.driver_id && other.driver_id !== shared.driver_id) {
      return fail("These two trips have different drivers on the same van. Pick the same driver for both, then merge.", 409);
    }
  } else if (dv.length && !pv.length) {
    if (dv.length > 1) return fail("The drop-off has more than one van. Assign the van that's staying to the pickup first, then merge.", 409);
    assign = () => ctx.sb.from("trip_vehicles").insert({ trip_id: pickId, vehicle_id: dv[0].vehicle_id, driver_id: dv[0].driver_id });
  } else if (pv.length && !dv.length) {
    if (pv.length > 1) return fail("The pickup has more than one van. Assign the same van to the drop-off first, then merge.", 409);
    assign = () => ctx.sb.from("trip_vehicles").insert({ trip_id: dropId, vehicle_id: pv[0].vehicle_id, driver_id: pv[0].driver_id });
  } else if (dv.length && pv.length) {
    if (dv.length > 1 || pv.length > 1) return fail("These trips share no van. Assign the same van to both first, then merge.", 409);
    const { count } = await ctx.sb.from("trip_run_events").select("id", { count: "exact", head: true }).eq("trip_vehicle_id", pv[0].id);
    if (count) return fail("The pickup's van has already started. Remove that van from the pickup, then merge.", 409);
    if (!body.switchVan) {
      return fail(`The pickup has ${pv[0].vehicle?.name ?? "another van"}. Merging moves it to the drop-off's van (${dv[0].vehicle?.name ?? "van"}) and driver.`, 409, { needsSwitch: true });
    }
    assign = () => ctx.sb.from("trip_vehicles").update({ vehicle_id: dv[0].vehicle_id, driver_id: dv[0].driver_id }).eq("id", pv[0].id);
  }

  const { error } = await ctx.sb.from("trip_merges").insert({ dropoff_trip_id: dropId, pickup_trip_id: pickId, merged_by: ctx.employee.id });
  if (error) {
    if (error.code === "23505") return fail("One of these trips is already merged. Unmerge it first.", 409);
    console.error("[trips/merge]", error);
    return fail("Couldn't merge these trips.", 500);
  }
  if (assign) {
    const r = await assign();
    if (r.error) {
      console.error("[trips/merge] van", r.error);
      await ctx.sb.from("trip_merges").delete().eq("dropoff_trip_id", dropId);
      return fail("Couldn't put the same van on both trips, so they weren't merged.", 500);
    }
  }
  try {
    await startLatePickup(ctx, drop, pick);
  } catch (err) {
    console.error("[trips/merge] start pickup", err); // the merge itself is saved
  }
  return NextResponse.json({ ok: true });
}

/**
 * Merged after the van already left Volt: the "Left Volt" tap that would have
 * started the pickup too has been and gone, so start it now. Its riders get
 * their on-the-way text, the same as when the merge was made beforehand.
 */
async function startLatePickup(ctx: StaffContext, drop: any, pick: any) {
  if (pick.status === "completed" || (mergeWait(drop, pick) ?? Infinity) > STRAIGHT_THROUGH_MINUTES) return;
  const { data: tvs } = await ctx.sb.from("trip_vehicles").select("id, trip_id, vehicle_id").in("trip_id", [drop.id, pick.id]);
  for (const d of (tvs ?? []).filter((t: any) => t.trip_id === drop.id)) {
    const p = (tvs ?? []).find((t: any) => t.trip_id === pick.id && t.vehicle_id === d.vehicle_id);
    if (!p) continue;
    const runs = await loadRuns(ctx.sb, { tripVehicleIds: [d.id, p.id] });
    const left = runs.find((r) => r.tripVehicleId === d.id)?.events.find((e) => e.kind === "left_volt");
    const pickup = runs.find((r) => r.tripVehicleId === p.id);
    if (!left || !pickup || pickup.events.some((e) => e.kind === "left_volt")) continue;
    await applyRunAction(ctx.sb, pickup, { actor: "office", employeeId: ctx.employee.id, employeeName: ctx.employee.name },
      { kind: "left_volt", at: left.at, clientId: `merge:${d.id}` });
  }
}

export async function DELETE(request: NextRequest) {
  const ctx = await requireStaff(OFFICE);
  if (ctx instanceof NextResponse) return ctx;
  const body = await request.json().catch(() => ({}));
  const id = String(body.tripId ?? "");
  if (!UUID_RE.test(id)) return fail("Trip not found.", 404);
  const { error } = await ctx.sb.from("trip_merges").delete().or(`dropoff_trip_id.eq.${id},pickup_trip_id.eq.${id}`);
  if (error) return fail("Couldn't unmerge these trips.", 500);
  return NextResponse.json({ ok: true });
}
