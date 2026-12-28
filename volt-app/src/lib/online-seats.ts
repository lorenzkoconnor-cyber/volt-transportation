// Customers booking online can fill a van to 8 riders; only staff can book the
// rest of the vehicle's seats (owner, 2026-12-28). A smaller vehicle's own
// capacity still applies. QR ride-alongs are opened by staff, so they aren't capped.
export const ONLINE_MAX_SEATS = 8;

/** Seats a customer may still book online. Riders staff booked count toward the 8. */
export function onlineSeatsLeft(totalCapacity: number, seatsBooked: number): number {
  return Math.max(0, Math.min(totalCapacity, ONLINE_MAX_SEATS) - seatsBooked);
}
