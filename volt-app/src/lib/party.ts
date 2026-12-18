// ─── People booked but not named ──────────────────────────────────────────────
// Staff often enter only the lead passenger. The Boarding List still needs a
// line per person, so the rest show as "Guest of <lead>". A guest's row is only
// saved once someone on that booking is checked in (POST /api/trips/<id>/riders).

import { createHash } from "node:crypto";

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface GuestRow {
  id: string; reservation_id: string; name: string; is_primary: false;
  is_boarded: boolean; is_no_show: boolean; return_is_boarded: boolean; return_is_no_show: boolean;
}

/** Same booking and seat always gives the same id, so two phones can't add a guest twice. */
function guestId(reservationId: string, seat: number): string {
  const h = createHash("sha256").update(`${reservationId}:guest:${seat}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/**
 * Rows for everyone booked beyond the names entered. Until they're saved they
 * follow the lead: a driver's "boarded" tap covers the whole party.
 */
export function missingGuests(r: { id: string; adults: number | null; children: number | null; reservation_passengers: any[] | null }): GuestRow[] {
  const named = r.reservation_passengers ?? [];
  const missing = (r.adults ?? 0) + (r.children ?? 0) - named.length;
  const lead = named.find((p) => p.is_primary) ?? named[0];
  if (missing <= 0 || !lead) return [];
  return Array.from({ length: missing }, (_, i) => ({
    id: guestId(r.id, named.length + 1 + i),
    reservation_id: r.id,
    name: `Guest of ${lead.name}${missing > 1 ? ` (${i + 1})` : ""}`,
    is_primary: false as const,
    is_boarded: !!lead.is_boarded, is_no_show: !!lead.is_no_show,
    return_is_boarded: !!lead.return_is_boarded, return_is_no_show: !!lead.return_is_no_show,
  }));
}
