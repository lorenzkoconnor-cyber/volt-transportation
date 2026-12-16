import { NextRequest, NextResponse } from "next/server";
import { requireStaff } from "@/lib/staff-booking";
import { ALL_STAFF } from "@/lib/driver-runs-auth";
import { UUID_RE } from "@/lib/driver-runs-server";
import { loadTripRiders } from "@/lib/trip-riders-server";

// GET /api/trips/<trip id>/riders → { riders } for the Boarding List and Calendar.
// Drivers get names, flights and notes but no phone numbers, and a house address
// only on trips they're driving.
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireStaff(ALL_STAFF);
  if (ctx instanceof NextResponse) return ctx;
  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Trip not found." }, { status: 404 });
  try {
    const riders = await loadTripRiders(ctx.sb, id, { role: ctx.employee.role, employeeId: ctx.employee.id });
    return NextResponse.json({ riders }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[trip-riders] load", err);
    return NextResponse.json({ error: "Couldn't load the riders." }, { status: 500 });
  }
}
