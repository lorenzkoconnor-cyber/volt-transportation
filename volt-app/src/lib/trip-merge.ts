// ─── Merged trips ─────────────────────────────────────────────────────────────
// A van that drops riders at ATL and brings others back counts as one trip.
// Staff choose which departures to merge (Dispatch); rows live in trip_merges
// (migration 044). Pure rules plus one loader that works with any client.

import { legTimes, minutesBetween, formatDuration } from "./trip-timeline.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface TripMerge { dropoff_trip_id: string; pickup_trip_id: string }

/** Up to this wait, the van is treated as going straight from drop-off to pickup. */
export const STRAIGHT_THROUGH_MINUTES = 30;
/** A wait this short may cross midnight; longer ones must be the same day. */
const OVERNIGHT_WAIT_MINUTES = 120;

/**
 * Minutes the van waits at ATL between dropping off `dropoff` and picking up
 * `pickup` (trips rows with route), or null when one van can't do both.
 */
export function mergeWait(dropoff: any, pickup: any): number | null {
  if (!dropoff || !pickup || dropoff.route?.origin_key === "atl" || pickup.route?.origin_key !== "atl") return null;
  if (dropoff.status === "cancelled" || pickup.status === "cancelled") return null;
  const a = legTimes("columbus", dropoff.departure_date, dropoff.departure_time, dropoff.route?.duration_minutes ?? 120).atAtl;
  const b = legTimes("atl", pickup.departure_date, pickup.departure_time, pickup.route?.duration_minutes ?? 120).atAtl;
  const wait = minutesBetween(a, b);
  if (wait < 0) return null;
  const sameDay = a.date === b.date || dropoff.departure_date === pickup.departure_date;
  return sameDay || wait <= OVERNIGHT_WAIT_MINUTES ? wait : null;
}

export function waitLabel(minutes: number): string {
  return minutes === 0 ? "no wait" : `${formatDuration(minutes)} wait at ATL`;
}

/** How many of these trips are the second half of a merge with another of them. */
export function mergedPairs(tripIds: Iterable<string>, merges: TripMerge[]): number {
  const ids = new Set(tripIds);
  return merges.filter((m) => ids.has(m.dropoff_trip_id) && ids.has(m.pickup_trip_id)).length;
}

/** Trips counted the way the business counts them: a merged pair is one. */
export function countTrips(tripIds: Iterable<string>, merges: TripMerge[]): number {
  const ids = new Set(tripIds);
  return ids.size - mergedPairs(ids, merges);
}

/** The other trip in this trip's merge, or null. */
export function mergePartner(tripId: string, merges: TripMerge[]): string | null {
  const m = merges.find((x) => x.dropoff_trip_id === tripId || x.pickup_trip_id === tripId);
  return m ? (m.dropoff_trip_id === tripId ? m.pickup_trip_id : m.dropoff_trip_id) : null;
}

/** Merges touching any of these trips. Before migration 044 this is just empty. */
export async function loadMerges(sb: any, tripIds: string[]): Promise<TripMerge[]> {
  const out = new Map<string, TripMerge>();
  // Chunked so a 90-day report doesn't make an over-long URL.
  for (let i = 0; i < tripIds.length; i += 80) {
    const list = tripIds.slice(i, i + 80).join(",");
    const { data } = await sb.from("trip_merges").select("dropoff_trip_id, pickup_trip_id")
      .or(`dropoff_trip_id.in.(${list}),pickup_trip_id.in.(${list})`);
    for (const m of data ?? []) out.set(m.dropoff_trip_id, m);
  }
  return [...out.values()];
}
