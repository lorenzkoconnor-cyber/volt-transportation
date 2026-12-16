// ─── What a driver may see about a customer (pure — unit-tested) ──────────────
// Owner's rule (2026-12-16): drivers see rider names, flights, requests and
// rider notes, but never a phone number or email. A street address is shown
// only to the driver doing that house pickup or drop-off. Drivers contact the
// office, and the office contacts the rider.

const EMAIL = /[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/gi;
// 10-digit US numbers (with or without +1), in any usual punctuation.
const PHONE = /(?<!\d)(?:\+?1[\s.-]*)?\(?\d{3}\)?[\s.-]*\d{3}[\s.-]*\d{4}(?!\d)/g;

export const HIDDEN_CONTACT = "[contact hidden, ask the office]";

/** Typed text (notes, rider messages) with any phone number or email taken out. */
export function hideContactDetails(text: string): string {
  return text.replace(EMAIL, HIDDEN_CONTACT).replace(PHONE, HIDDEN_CONTACT);
}

/** A run's riders as a driver may see them. */
export function ridersForDriver<R extends { notes: string; canText: boolean; messages: { body: string }[] }>(riders: R[]): R[] {
  return riders.map((r) => ({
    ...r,
    notes: hideContactDetails(r.notes),
    canText: false,
    messages: r.messages.map((m) => ({ ...m, body: hideContactDetails(m.body) })),
  }));
}
