import { NextRequest, NextResponse } from "next/server";
import { requireStaff } from "@/lib/staff-booking";
import { ALL_STAFF } from "@/lib/driver-runs-auth";
import { UUID_RE } from "@/lib/driver-runs-server";
import { loadHouseStops, loadSpecialRequests } from "@/lib/house-stops";

// POST /api/trips/tags { tripIds } → { house, requests } — how many house stops
// and special requests each trip has (counts only, no customer details). Used
// by the dashboard, Dispatch and the Calendar, for every role.
export async function POST(request: NextRequest) {
  const ctx = await requireStaff(ALL_STAFF);
  if (ctx instanceof NextResponse) return ctx;
  const body = await request.json().catch(() => ({}));
  const ids = (Array.isArray(body?.tripIds) ? body.tripIds : [])
    .filter((x: unknown): x is string => typeof x === "string" && UUID_RE.test(x)).slice(0, 2000);
  // Each trip is in the address of the query twice, so ask in small batches.
  const batches: string[][] = [];
  for (let i = 0; i < ids.length; i += 60) batches.push(ids.slice(i, i + 60));
  const parts = await Promise.all(batches.map((b) =>
    Promise.all([loadHouseStops(ctx.sb, b), loadSpecialRequests(ctx.sb, b)])));
  return NextResponse.json({
    house: Object.assign({}, ...parts.map((p) => p[0])),
    requests: Object.assign({}, ...parts.map((p) => p[1])),
  });
}
