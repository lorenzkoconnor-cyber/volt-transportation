/** A stand-in name for someone booked without one (src/lib/party.ts). Kept off receipts and the edit form. */
export function isGuestName(name: string | null | undefined): boolean {
  return /^Guest of /.test(name ?? "");
}
