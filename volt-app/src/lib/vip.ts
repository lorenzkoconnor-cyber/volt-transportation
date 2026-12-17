// ─── VIP Chevy Suburban trips (client-safe) ───────────────────────────────────
// Private trips owners add by hand, from anywhere to anywhere (migration 049,
// vip_trips). Read and written through /api/vip-trips.

import { EMPTY_ADDRESS, addressError, formatAddress, parseAddress, type AddressParts } from "./address.ts";

export interface VipTrip {
  id: string;
  date: string;
  time: string;                 // "14:30"
  from: string;                 // "" when hidden from this driver
  to: string;
  customerName: string;
  customerPhone: string;        // "" for drivers
  passengers: number;
  priceCents: number | null;    // null when this role can't see prices
  isPaid: boolean | null;
  driverId: string | null;
  driverName: string | null;
  notes: string;
}

export const VIP_MAX_PASSENGERS = 7;
export const ATL_PLACE = "ATL Airport";
const OFFICE_PLACE = "Volt's office";

/** One end of the trip: a quick pick, or a typed address. */
export interface VipPlace { kind: "office" | "atl" | "other"; address: AddressParts }

export function placeText(p: VipPlace, officeAddress: string): string {
  if (p.kind === "office") return `${OFFICE_PLACE}, ${officeAddress}`;
  return p.kind === "atl" ? ATL_PLACE : formatAddress(p.address);
}

export function parsePlace(text: string): VipPlace {
  if (text.startsWith(OFFICE_PLACE)) return { kind: "office", address: EMPTY_ADDRESS };
  if (text === ATL_PLACE) return { kind: "atl", address: EMPTY_ADDRESS };
  return { kind: "other", address: parseAddress(text) };
}

export const placeError = (p: VipPlace): string | null => (p.kind === "other" ? addressError(p.address) : null);

/** Short name for cards: "Volt's office", "ATL Airport", or the street. */
export const placeShort = (text: string): string => (text.startsWith(OFFICE_PLACE) ? OFFICE_PLACE : text.split(",")[0]);

export async function fetchVipTrips(from: string, to: string): Promise<{ trips: VipTrip[]; error: string }> {
  try {
    const res = await fetch(`/api/vip-trips?from=${from}&to=${to}`, { cache: "no-store" });
    const json = await res.json().catch(() => ({}));
    return res.ok ? { trips: json.trips ?? [], error: "" } : { trips: [], error: json.error ?? "Couldn't load the VIP trips." };
  } catch {
    return { trips: [], error: "Couldn't load the VIP trips." };
  }
}
