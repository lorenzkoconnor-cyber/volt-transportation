// ─── Child booster seats (pure — shared by checkout, staff booking and tests) ──
// A booking can ask for up to 2 booster seats, one per child, at a flat price
// per seat per BOOKING (a round trip isn't charged twice). Like door service it
// is never discounted. The request is also written as the first line of the
// booking's special notes, so every place staff and drivers already see the
// "Special Request" tag shows it.

export const BOOSTER_FEE_CENTS = 1500;
export const MAX_BOOSTERS = 2;

/** Boosters this booking may have: whole numbers, one per child, never more than 2. */
export function clampBoosters(requested: unknown, children: number): number {
  const n = Math.floor(Number(requested) || 0);
  return Math.max(0, Math.min(n, MAX_BOOSTERS, Math.max(0, Math.floor(children) || 0)));
}

export const boosterFeeCents = (seats: number): number => seats * BOOSTER_FEE_CENTS;

/** "2 booster seats" */
export const boosterLabel = (seats: number): string => `${seats} booster seat${seats === 1 ? "" : "s"}`;

const NOTE_RE = /^CHILD BOOSTER SEAT NEEDED × \d+$/;
const boosterNote = (seats: number) => `CHILD BOOSTER SEAT NEEDED × ${seats}`;

/** The notes as someone typed them, without the automatic booster line. */
export function withoutBoosterNote(notes: string | null | undefined): string {
  return String(notes ?? "").split("\n").filter((l) => !NOTE_RE.test(l.trim())).join("\n").trim();
}

/** The notes with the booster line first (or none when no seats are asked for). */
export function withBoosterNote(notes: string | null | undefined, seats: number): string {
  const rest = withoutBoosterNote(notes);
  return seats > 0 ? [boosterNote(seats), rest].filter(Boolean).join("\n") : rest;
}
