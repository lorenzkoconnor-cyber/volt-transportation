import { NextRequest, NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { getSupabaseUrl, SUPABASE_ANON_KEY } from "@/lib/supabase/url";
import {
  DEFAULT_FLIGHT_TIMING, DEFAULT_ONLINE_CUTOFF_MINUTES, arrivalFor, canJoinScheduledVan, displayTime12h, runsAroundTheClock,
  type FlightTimingSettings, type RouteSchedule,
} from "@/lib/booking";
import { canCustomizeBookings, easternInstant } from "@/lib/staff-pricing";
import { requireStaff } from "@/lib/staff-booking";
import { ONLINE_MAX_SEATS, onlineSeatsLeft } from "@/lib/online-seats";
import { isClosedDay, isOwnerOnlyTrip, ownerCanReopen } from "@/lib/holiday";
import { onlineCutoffFor, settingsFromRow } from "@/lib/settings";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function createClient(): Promise<any> {
  return createSupabaseClient(
    getSupabaseUrl(),
    SUPABASE_ANON_KEY
  );
}

// GET /api/trips/availability?route_key=columbus-atl&date=2026-07-10[&staff=1]
// Customers see seats up to the online limit; with staff=1 a signed-in staff
// member sees every seat on the vehicle. Custom-time and private departures are
// never offered online; owners/managers get them too (flagged on each slot). Closed holiday
// departures are left out for everyone but a signed-in owner.
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const routeKey = searchParams.get("route_key");   // "columbus-atl" or "atl-columbus"
  const date = searchParams.get("date");             // "2026-07-10"

  if (!routeKey || !date) {
    return NextResponse.json({ error: "route_key and date are required" }, { status: 400 });
  }

  // Parse the route key into origin/destination
  const [originKey, destinationKey] = routeKey.split("-");

  try {
    const supabase = await createClient();
    const staff = searchParams.get("staff") === "1" ? await requireStaff() : null;
    const isStaff = !!staff && !(staff instanceof NextResponse);
    const staffView = isStaff && canCustomizeBookings(staff.employee.role);
    const isOwner = staffView && staff.employee.role === "owner";
    const ownerHoliday = isOwner && isClosedDay(date);

    // Find the route
    const { data: route, error: routeError } = await supabase
      .from("routes")
      .select("id, duration_minutes, first_departure_time, last_departure_time, departure_interval_minutes")
      .eq("origin_key", originKey)
      .eq("destination_key", destinationKey)
      .eq("is_active", true)
      .single();

    if (routeError || !route) {
      return NextResponse.json({ error: "Route not found" }, { status: 404 });
    }

    // Get all trips for this route and date with availability, plus the
    // flight-fit settings the booking flow uses to match departures to flights.
    let tripsQuery = supabase
      .from("trips")
      .select("id, departure_time, total_capacity, seats_booked, status, is_custom, is_private, blackout_id")
      .eq("route_id", route.id)
      .eq("departure_date", date)
      // A van that's boarding hasn't left yet — staff can still put riders on it.
      .in("status", ownerHoliday ? ["scheduled", "boarding", "cancelled"] : ["scheduled", "boarding"])
      .order("departure_time");
    if (!staffView) tripsQuery = tripsQuery.eq("is_custom", false).eq("is_private", false);
    const [{ data: trips, error: tripsError }, { data: settings }] = await Promise.all([
      tripsQuery,
      supabase.from("booking_settings").select("*").maybeSingle(),
    ]);

    if (tripsError) throw tripsError;

    const routeMinutes = route.duration_minutes ?? DEFAULT_FLIGHT_TIMING.routeMinutes;
    // Times are judged in Eastern time on the server — never the rider's clock.
    //   departed: already left (never offered)
    //   closed:   inside the online cutoff — staff can still book it, riders must call
    //   joinable: inside the cutoff, but someone is already booked and seats remain —
    //             riders can book it online (owner, 2026-12-21)
    const cutoffMinutes = settings?.online_booking_cutoff_minutes ?? DEFAULT_ONLINE_CUTOFF_MINUTES;
    // Some Columbus → ATL times stay bookable online until shortly before departure.
    const cutoffRules = { ...settingsFromRow(settings), onlineCutoffMinutes: cutoffMinutes };
    const now = Date.now();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const asTrip = (t: any) => ({ ...t, departure_date: date, route: { origin_key: originKey } });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const offered = (trips || []).filter((t: any) =>
      t.status === "cancelled" ? isOwner && ownerCanReopen(asTrip(t)) : isOwner || !isOwnerOnlyTrip(asTrip(t)));

    // Format response
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const slots = offered.map((trip: any) => {
      const seatsLeft = isStaff
        ? trip.total_capacity - trip.seats_booked
        : onlineSeatsLeft(trip.total_capacity, trip.seats_booked);
      const departsIn = easternInstant(date, trip.departure_time.slice(0, 5)) - now;
      const insideCutoff = departsIn < onlineCutoffFor(cutoffRules, originKey, trip.departure_time) * 60_000;
      const joinable = insideCutoff && !trip.is_private &&
        canJoinScheduledVan({ seatsBooked: trip.seats_booked, seatsLeft, departsInMs: departsIn, status: trip.status });

      return {
        id: trip.id,
        date,
        time: trip.departure_time.slice(0, 5),
        displayTime: displayTime12h(trip.departure_time),
        ...arrivalFor(date, trip.departure_time.slice(0, 5), routeMinutes),
        // A private van is full to everyone but the booking already on it.
        available: seatsLeft > 0 && !(trip.is_private && trip.seats_booked > 0),
        seatsLeft,
        totalSeats: isStaff ? trip.total_capacity : Math.min(trip.total_capacity, ONLINE_MAX_SEATS),
        ...(staffView ? { custom: !!trip.is_custom, private: !!trip.is_private } : {}),
        ...(isOwner && isOwnerOnlyTrip(asTrip(trip)) ? { ownerOnly: true } : {}),
        departed: departsIn <= 0,
        closed: (insideCutoff && !joinable) || trip.status === "boarding",
        joinable,
      };
    });

    const timing: FlightTimingSettings = {
      routeMinutes,
      departMinBufferMinutes: settings?.depart_min_buffer_minutes ?? DEFAULT_FLIGHT_TIMING.departMinBufferMinutes,
      departMaxBufferMinutes: settings?.depart_max_buffer_minutes ?? DEFAULT_FLIGHT_TIMING.departMaxBufferMinutes,
      arriveMinWaitMinutes: settings?.arrive_min_wait_minutes ?? DEFAULT_FLIGHT_TIMING.arriveMinWaitMinutes,
      arriveMaxWaitMinutes: settings?.arrive_max_wait_minutes ?? DEFAULT_FLIGHT_TIMING.arriveMaxWaitMinutes,
    };

    // Daily service hours for this direction, e.g. "12:00 AM", "10:00 PM", 120, true.
    const schedule: RouteSchedule | null = route.first_departure_time && route.last_departure_time
      ? {
          firstDisplayTime: displayTime12h(route.first_departure_time),
          lastDisplayTime: displayTime12h(route.last_departure_time),
          intervalMinutes: route.departure_interval_minutes,
          aroundTheClock: runsAroundTheClock(
            route.first_departure_time, route.last_departure_time, route.departure_interval_minutes,
          ),
        }
      : null;

    return NextResponse.json({ slots, timing, schedule, cutoffMinutes });
  } catch (err) {
    console.error("[trips/availability]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
