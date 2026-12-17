// ─── House pickup / drop-off choices (client-safe, pure) ──────────────────────
// A round trip with house service gets both: pickup when they leave and
// drop-off when they come back ($50 + $50). A one-way gets the one that
// matches its direction ($50). Staff can still choose just one on a round trip.

import { EMPTY_ADDRESS, type AddressParts } from "./address.ts";

export interface DoorChoice {
  pickup: boolean;
  dropoff: boolean;
  sameAddress: boolean;         // drop-off address = pickup address (when both are on)
  pickupAddr: AddressParts;
  dropoffAddr: AddressParts;
}
export const NO_DOOR: DoorChoice = { pickup: false, dropoff: false, sameAddress: true, pickupAddr: EMPTY_ADDRESS, dropoffAddr: EMPTY_ADDRESS };

/** The address the customer is dropped off at. */
export const dropoffOf = (d: DoorChoice): AddressParts => (d.pickup && d.sameAddress ? d.pickupAddr : d.dropoffAddr);

/** Which house service the customer wants. Keeps the address already typed. */
export type DoorWant = "none" | "both" | "pickup" | "dropoff";
export function chooseDoor(d: DoorChoice, want: DoorWant): DoorChoice {
  const home = d.pickupAddr.street ? d.pickupAddr : d.dropoffAddr;
  const back = d.pickup && d.sameAddress ? home : d.dropoffAddr.street ? d.dropoffAddr : home;
  return {
    ...d,
    pickup: want === "both" || want === "pickup",
    dropoff: want === "both" || want === "dropoff",
    pickupAddr: home,
    dropoffAddr: want === "dropoff" ? back : d.dropoffAddr,
  };
}

/** The trip changed (round trip ⇄ one-way, or direction): keep house service matching it. */
export function doorForTrip(
  d: DoorChoice, before: { roundTrip: boolean; from: string }, after: { roundTrip: boolean; from: string },
): DoorChoice {
  if (!d.pickup && !d.dropoff) return d;
  if (before.roundTrip === after.roundTrip && (after.roundTrip || before.from === after.from)) return d;
  const addr = d.pickup ? d.pickupAddr : dropoffOf(d);
  if (after.roundTrip) return { pickup: true, dropoff: true, sameAddress: true, pickupAddr: addr, dropoffAddr: addr };
  const leaving = after.from !== "atl";
  const keep = leaving ? addr : d.dropoff ? dropoffOf(d) : addr;
  return { pickup: leaving, dropoff: !leaving, sameAddress: true, pickupAddr: keep, dropoffAddr: keep };
}
