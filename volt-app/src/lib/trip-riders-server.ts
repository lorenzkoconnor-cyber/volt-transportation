// ─── Riders on one trip, for the Boarding List and the Calendar (server-only) ──
// Drivers have no direct database access to customers or reservations
// (migration 048), so these pages read through /api/trips/<id>/riders, which
// leaves out what a driver may not see (src/lib/driver-privacy.ts).

import { hideContactDetails } from "@/lib/driver-privacy";
import { driverForEmployee } from "@/lib/driver-runs-server";
import { stopsForTrip } from "@/lib/house-stops";
import { missingGuests } from "@/lib/party";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Db = any;

export interface TripRiderBooking {
  reservationId: string;
  confirmation: string;
  name: string;               // the booking's customer, full name
  phone: string;              // "" for drivers
  adults: number;
  children: number;
  isReturnLeg: boolean;       // riding this trip as the return half of a round trip
  notes: string;
  rideAlong: boolean;
  housePickup: boolean;       // door service on this trip
  houseDropoff: boolean;
  pickupAddress: string;      // "" unless door service on this trip (and, for drivers, they're driving it)
  dropoffAddress: string;
  museum: "pickup" | "dropoff" | null;   // gets on / off at the Infantry Museum on this trip
  flight: { direction: string; airline: string; flightNumber: string; terminal: string; time: string } | null;
  passengers: { id: string; name: string; isPrimary: boolean; isBoarded: boolean; isNoShow: boolean; unsaved: boolean }[]; // unsaved = guest with no row yet
}

export async function loadTripRiders(
  sb: Db, tripId: string, viewer: { role: string; employeeId: string },
): Promise<TripRiderBooking[]> {
  const isDriver = viewer.role === "driver";
  const [resvRes, flightRes, driving] = await Promise.all([
    sb.from("reservations")
      .select(
        "id, confirmation_number, adults, children, trip_id, return_trip_id, is_round_trip, special_notes, is_ride_along, " +
        "pickup_address, dropoff_address, columbus_stop, trip:trips!reservations_trip_id_fkey(route:routes(origin_key)), customer:customers(first_name, last_name, phone), " +
        "reservation_passengers(id, name, is_primary, is_boarded, is_no_show, return_is_boarded, return_is_no_show)"
      )
      .or(`trip_id.eq.${tripId},return_trip_id.eq.${tripId}`)
      .neq("status", "cancelled")
      .is("deleted_at", null),
    sb.from("reservation_flights")
      .select("reservation_id, direction, airline, flight_number, terminal, flight_time")
      .eq("trip_id", tripId),
    isDriver ? isDriving(sb, tripId, viewer.employeeId) : true,
  ]);
  if (resvRes.error) throw resvRes.error;
  if (flightRes.error) throw flightRes.error;

  return (resvRes.data ?? []).map((r: any): TripRiderBooking => {
    const isReturnLeg = r.trip_id !== tripId;
    const house = stopsForTrip(tripId, r);
    const f = (flightRes.data ?? []).find((x: any) => x.reservation_id === r.id);
    const notes = String(r.special_notes ?? "").trim();
    return {
      reservationId: r.id,
      confirmation: r.confirmation_number ?? "",
      name: `${r.customer?.first_name ?? ""} ${r.customer?.last_name ?? ""}`.trim() || "Customer",
      phone: isDriver ? "" : r.customer?.phone ?? "",
      adults: r.adults ?? 0,
      children: r.children ?? 0,
      isReturnLeg,
      notes: isDriver ? hideContactDetails(notes) : notes,
      rideAlong: !!r.is_ride_along,
      housePickup: !!house.pickup,
      houseDropoff: !!house.dropoff,
      pickupAddress: driving && house.pickup ? house.pickup : "",
      dropoffAddress: driving && house.dropoff ? house.dropoff : "",
      museum: house.museum,
      flight: f ? {
        direction: f.direction, airline: f.airline, flightNumber: f.flight_number, terminal: f.terminal,
        time: String(f.flight_time).slice(0, 5),
      } : null,
      passengers: [...(r.reservation_passengers ?? []), ...missingGuests(r).map((g) => ({ ...g, unsaved: true }))].map((p: any) => ({
        id: p.id, name: p.name, isPrimary: p.is_primary, unsaved: !!p.unsaved,
        isBoarded: isReturnLeg ? p.return_is_boarded : p.is_boarded,
        isNoShow: isReturnLeg ? p.return_is_no_show : p.is_no_show,
      })),
    };
  });
}

/** Save a row for each unnamed guest on these bookings, so they can be checked in one by one. */
export async function saveGuests(sb: Db, tripId: string, reservationIds: string[]): Promise<void> {
  const { data, error } = await sb.from("reservations")
    .select("id, adults, children, reservation_passengers(name, is_primary, is_boarded, is_no_show, return_is_boarded, return_is_no_show)")
    .in("id", reservationIds)
    .or(`trip_id.eq.${tripId},return_trip_id.eq.${tripId}`)
    .neq("status", "cancelled").is("deleted_at", null);
  if (error) throw error;
  const rows = (data ?? []).flatMap(missingGuests);
  if (!rows.length) return;
  const { error: insErr } = await sb.from("reservation_passengers").upsert(rows, { onConflict: "id", ignoreDuplicates: true });
  if (insErr) throw insErr;
}

/** Is this signed-in driver assigned to one of the trip's vans? */
async function isDriving(sb: Db, tripId: string, employeeId: string): Promise<boolean> {
  const me = await driverForEmployee(sb, employeeId);
  if (!me) return false;
  const { data } = await sb.from("trip_vehicles").select("id").eq("trip_id", tripId).eq("driver_id", me.id).limit(1);
  return !!data?.length;
}
