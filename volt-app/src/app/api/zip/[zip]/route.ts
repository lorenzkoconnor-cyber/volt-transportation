import { NextRequest, NextResponse } from "next/server";
import { requireStaff } from "@/lib/staff-booking";
import { localZip } from "@/lib/address";

// GET /api/zip/31904 → { city, state } for the Team Portal address fields.
// Columbus ZIPs are answered here; others are looked up (only the ZIP code is
// sent). If the lookup is down, staff just type the city and state.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ zip: string }> }) {
  const ctx = await requireStaff();
  if (ctx instanceof NextResponse) return ctx;
  const { zip } = await params;
  if (!/^\d{5}$/.test(zip)) return NextResponse.json({ error: "Enter a 5-digit ZIP code." }, { status: 400 });
  const local = localZip(zip);
  if (local) return NextResponse.json(local);
  try {
    const res = await fetch(`https://api.zippopotam.us/us/${zip}`, { signal: AbortSignal.timeout(4000), next: { revalidate: 86_400 * 30 } });
    const place = res.ok ? (await res.json()).places?.[0] : null;
    if (place?.["place name"] && place?.["state abbreviation"]) {
      return NextResponse.json({ city: String(place["place name"]), state: String(place["state abbreviation"]) });
    }
    if (res.status !== 404) console.error("[zip] lookup failed", res.status);
  } catch (err) {
    console.error("[zip] lookup failed", err);
  }
  return NextResponse.json({ error: "Couldn't find that ZIP. Type the city and state." }, { status: 404 });
}
