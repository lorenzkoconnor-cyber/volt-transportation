// ─── House (door-to-door) stops per trip ──────────────────────────────────────
// Which leg each stop rides is decided in columbus-stop.ts (legStops): house
// pickup when leaving Columbus, house drop-off when coming back.

import { legStops, type LegStops } from "@/lib/columbus-stop";

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface HouseStops { pickups: number; dropoffs: number; museum: number }   // museum = riders getting on / off at the Infantry Museum

/** Where a booking gets on / off in Columbus on this trip. `resv.trip` is its first leg, with route(origin_key). */
export function stopsForTrip(tripId: string, resv: {
  trip_id: string | null; is_round_trip?: boolean | null;
  pickup_address: string | null; dropoff_address: string | null; columbus_stop?: string | null;
  trip?: { route?: { origin_key?: string | null } | null } | null;
}): LegStops {
  const first = resv.trip?.route?.origin_key ?? "columbus";
  return legStops(resv, resv.trip_id === tripId ? first : first === "atl" ? "columbus" : "atl");
}

/** House stops on each of these trips, keyed by trip id (trips with none are left out). */
export async function loadHouseStops(sb: any, tripIds: string[]): Promise<Record<string, HouseStops>> {
  const ids = [...new Set(tripIds.filter(Boolean))];
  if (!ids.length) return {};
  const list = ids.join(",");
  const { data } = await sb
    .from("reservations")
    .select("trip_id, return_trip_id, is_round_trip, adults, children, pickup_address, dropoff_address, columbus_stop, trip:trips!reservations_trip_id_fkey(route:routes(origin_key))")
    .or(`trip_id.in.(${list}),return_trip_id.in.(${list})`)
    .neq("status", "cancelled")
    .is("deleted_at", null);
  const out: Record<string, HouseStops> = {};
  for (const r of data ?? []) {
    for (const id of ids) {
      if (r.trip_id !== id && !(r.is_round_trip && r.return_trip_id === id)) continue;
      const s = stopsForTrip(id, r);
      if (!s.pickup && !s.dropoff && !s.museum) continue;
      const cur = out[id] ?? { pickups: 0, dropoffs: 0, museum: 0 };
      out[id] = {
        pickups: cur.pickups + (s.pickup ? 1 : 0),
        dropoffs: cur.dropoffs + (s.dropoff ? 1 : 0),
        museum: cur.museum + (s.museum ? (r.adults ?? 0) + (r.children ?? 0) : 0),
      };
    }
  }
  return out;
}

// ─── Special requests per trip ────────────────────────────────────────────────
// A booking with anything in its notes is flagged on every leg it rides, so a
// request ("pick us up at the Chevron, Exit 19") can't be skipped over.

/** Bookings with notes on each of these trips, keyed by trip id (trips with none are left out). */
export async function loadSpecialRequests(sb: any, tripIds: string[]): Promise<Record<string, number>> {
  const ids = [...new Set(tripIds.filter(Boolean))];
  if (!ids.length) return {};
  const list = ids.join(",");
  const { data } = await sb
    .from("reservations")
    .select("trip_id, return_trip_id, is_round_trip, special_notes")
    .or(`trip_id.in.(${list}),return_trip_id.in.(${list})`)
    .not("special_notes", "is", null)
    .neq("status", "cancelled")
    .is("deleted_at", null);
  const out: Record<string, number> = {};
  for (const r of data ?? []) {
    if (!String(r.special_notes ?? "").trim()) continue;
    const legs = new Set([r.trip_id, r.is_round_trip ? r.return_trip_id : null]);
    for (const id of ids) if (legs.has(id)) out[id] = (out[id] ?? 0) + 1;
  }
  return out;
}

// ─── In the browser ──────────────────────────────────────────────────────────
/** Both counts above, through the server (drivers can't read reservations directly). */
export async function fetchTripTags(tripIds: string[]): Promise<{ house: Record<string, HouseStops>; requests: Record<string, number> }> {
  if (!tripIds.length) return { house: {}, requests: {} };
  try {
    const res = await fetch("/api/trips/tags", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tripIds }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err) {
    console.error("[trip-tags]", err);
    return { house: {}, requests: {} };
  }
}
