// ─── Where a rider gets on / off in Columbus (client-safe, pure) ──────────────
// Volt's office, or the National Infantry Museum (owner, 2026-12-17; no extra
// charge). Heading to ATL the van picks up at the museum first, then leaves
// Volt at the scheduled time. Coming home it stops at Volt first, then the
// museum. A round trip uses the same stop both ways.

import { shiftClock, type ClockPoint } from "./trip-timeline.ts";

export type ColumbusStop = "office" | "museum";

export const MUSEUM = {
  name: "National Infantry Museum",
  street: "1775 Legacy Way",
  cityLine: "Columbus, GA 31903",
  address: "1775 Legacy Way, Columbus, GA 31903",
} as const;

/** The museum pickup is this long before the van leaves Volt, and the drop-off this long after it gets back. */
export const MUSEUM_LEAD_MINUTES = 30;

export const normalizeColumbusStop = (v: unknown): ColumbusStop => (v === "museum" ? "museum" : "office");

/** When the van is at the museum for a departure leaving Volt at `date` `time` (can be the day before). */
export function museumPickupAt(date: string, time: string): ClockPoint {
  return shiftClock(date, time.slice(0, 5), -MUSEUM_LEAD_MINUTES);
}

/** About when the van is at the museum on the way home, from when it reaches Volt. */
export function museumDropoffAt(arriveDate: string, arriveTime: string): ClockPoint {
  return shiftClock(arriveDate, arriveTime.slice(0, 5), MUSEUM_LEAD_MINUTES);
}

/** The same, from when the van leaves ATL and how long the drive takes. */
export function museumDropoffFromAtl(date: string, time: string, driveMinutes?: number | null): ClockPoint {
  return shiftClock(date, time.slice(0, 5), (driveMinutes ?? 120) + MUSEUM_LEAD_MINUTES);
}

/** "4:30 PM", or "12:30 AM the next day" when it's past midnight. */
export function clockText(at: ClockPoint, tripDate: string): string {
  const [h, m] = at.time.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}${at.date > tripDate ? " the next day" : ""}`;
}

// ── Stops on one leg ──────────────────────────────────────────────────────────
export interface StopBooking {
  is_round_trip?: boolean | null;
  pickup_address?: string | null;
  dropoff_address?: string | null;
  columbus_stop?: string | null;
}
export interface LegStops {
  pickup: string | null;                  // house pickup address on this leg
  dropoff: string | null;                 // house drop-off address on this leg
  museum: "pickup" | "dropoff" | null;    // museum stop on this leg
}

/**
 * The Columbus-side stops of a booking on the leg leaving from `originKey`.
 * On a round trip the house pickup is on the leg leaving Columbus and the house
 * drop-off on the leg coming back, whichever is first. House service on a leg
 * replaces the museum stop.
 */
export function legStops(b: StopBooking, originKey: string | null | undefined): LegStops {
  const leaving = originKey !== "atl";
  const pickup = b.pickup_address && (!b.is_round_trip || leaving) ? b.pickup_address : null;
  const dropoff = b.dropoff_address && (!b.is_round_trip || !leaving) ? b.dropoff_address : null;
  const museum = b.columbus_stop === "museum" && !pickup && !dropoff ? (leaving ? "pickup" : "dropoff") : null;
  return { pickup, dropoff, museum };
}

/** A leg as the rider should read it: from / to and the time to be there (and about when they reach the museum). */
export function riderLeg(
  b: StopBooking,
  leg: { originKey: string | null | undefined; date: string; time: string; from: string; to: string; driveMinutes?: number | null },
): { date: string; time: string; from: string; to: string; museum: LegStops["museum"] } {
  const { museum } = legStops(b, leg.originKey);
  if (museum === "pickup") return { ...museumPickupAt(leg.date, leg.time), from: `${MUSEUM.name} (${MUSEUM.address})`, to: leg.to, museum };
  const to = museum === "dropoff"
    ? `${MUSEUM.name} (${MUSEUM.address}), around ${clockText(museumDropoffFromAtl(leg.date, leg.time, leg.driveMinutes), leg.date)}`
    : leg.to;
  return { date: leg.date, time: leg.time, from: leg.from, to, museum };
}
