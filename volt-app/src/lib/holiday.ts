// ─── Holiday emergency trips (client-safe, pure) ──────────────────────────────
// Vans leaving on December 25, December 31 and January 1 cost a flat $200 per
// seat each way, adults and children alike (owner, 2026-12-17). Pets and extra
// bags keep their usual price, and a round trip pays $200 only for the leg that
// leaves on one of those days.
//
// Which dates a booking paid the holiday price for is kept in its
// pricing_snapshot (holiday_dates), so bookings made before this price existed
// are never re-priced by an edit that leaves their date alone.

export const HOLIDAY_SEAT = 200; // dollars, per seat per leg

const HOLIDAYS = ["12-25", "12-31", "01-01"];
export const HOLIDAY_DAYS_TEXT = "December 25, December 31 and January 1";

// The $200 trips are closed to new bookings (owner, 2026-12-21), except that an
// OWNER may still book anything on these days (2026-12-22). Empty departures are
// also cancelled by a service blackout per date in the database; an owner's
// booking reopens just the departure it uses. To reopen for everyone, remove the
// blackouts in Settings AND set this to false.
export const HOLIDAY_SEATS_CLOSED: boolean = true;
// December 24 is closed the same way (owner, 2026-12-22) but keeps the usual price.
const CLOSED_DAYS = [...HOLIDAYS, "12-24"];
export const CLOSED_DAYS_TEXT = "December 24, December 25, December 31 and January 1";
export function isClosedDay(date: string | null | undefined): boolean {
  return HOLIDAY_SEATS_CLOSED && !!date && CLOSED_DAYS.includes(date.slice(5, 10));
}
export const HOLIDAY_TITLE = HOLIDAY_SEATS_CLOSED ? "Holidays: closed to new bookings" : `Holiday price: $${HOLIDAY_SEAT} per seat`;
export const HOLIDAY_CLOSED_SENTENCE =
  `We're not taking new bookings for ${CLOSED_DAYS_TEXT}, except on the few trips marked "Regular price" when you book.`;

// Holiday vans that already had riders at the usual price when holiday pricing
// started. Everyone on them, new riders too, pays the usual price so it stays
// fair (owner, 2026-12-17). The December 24 ones had riders when that day closed,
// so they stay open too. "date time from".
const REGULAR_PRICE_VANS = [
  "2026-12-24 04:00 columbus", "2026-12-24 06:00 columbus", "2026-12-24 12:00 columbus", "2026-12-24 18:00 atl",
  "2026-12-25 14:00 atl", "2026-12-25 22:00 atl", "2026-12-31 12:00 atl", "2027-01-01 14:00 atl",
];

export function isRegularPriceVan(date: string | null | undefined, time: string | null | undefined, from: string | null | undefined): boolean {
  return !!date && !!time && REGULAR_PRICE_VANS.includes(`${date.slice(0, 10)} ${time.slice(0, 5)} ${from}`);
}

/**
 * The date to price a leg by: its departure date, or null for a van that stays
 * at the usual price. Every `legDates` below is made of these.
 */
export function fareDate(date: string | null | undefined, time: string | null | undefined, from: string | null | undefined): string | null {
  return date && !isRegularPriceVan(date, time, from) ? date : null;
}

/** The same, for a trips row with its route. */
export function tripFareDate(t: { departure_date?: string; departure_time?: string; route?: { origin_key?: string } | null } | null | undefined): string | null {
  return t ? fareDate(t.departure_date, t.departure_time, t.route?.origin_key) : null;
}

export function isHoliday(date: string | null | undefined): boolean {
  return !!date && HOLIDAYS.includes(date.slice(5, 10));
}

interface TripLike { departure_date?: string; departure_time?: string; route?: { origin_key?: string } | null }

/**
 * A closed-holiday departure: only an owner may book it — not riders, office
 * staff or managers. The vans that already had riders (regular price) stay open.
 */
export function isOwnerOnlyTrip(t: TripLike | null | undefined): boolean {
  return isClosedDay(tripFareDate(t));
}

/** Emptied by a holiday blackout: closed, but an owner's booking may reopen it. */
export function ownerCanReopen(t: (TripLike & { status?: string; blackout_id?: string | null }) | null | undefined): boolean {
  return !!t && t.status === "cancelled" && !!t.blackout_id && isClosedDay(t.departure_date);
}

export const OWNER_ONLY_ERROR = `Only an owner can book trips on ${CLOSED_DAYS_TEXT}.`;

/**
 * The trip dates charged at the holiday price. `keep` = an existing booking
 * being edited: a date it already rides on stays at the price it was sold at.
 */
export function holidayDatesFor(
  legDates: (string | null | undefined)[],
  keep?: { currentDates: (string | null | undefined)[]; paidDates: string[] },
): string[] {
  const out = legDates.filter((d): d is string => isHoliday(d))
    .filter((d) => !keep || keep.paidDates.includes(d) || !keep.currentDates.includes(d));
  return [...new Set(out)];
}

/** How many of these legs are charged at the holiday price. */
export function holidayLegCount(legDates: (string | null | undefined)[], holidayDates: string[]): number {
  return legDates.filter((d) => !!d && holidayDates.includes(d)).length;
}

export interface FareCounts { adults: number; children: number; pets: number; extraBags: number }
export interface FarePrices { adult: number; child: number; pet: number; extraBag: number } // dollars

/** The whole fare in dollars, before discounts. `legs` is 1 or 2. */
export function fareDollars(c: FareCounts, P: FarePrices, legs: number, holidayLegs = 0): number {
  const h = Math.min(Math.max(0, holidayLegs), legs);
  return (c.adults * P.adult + c.children * P.child) * (legs - h) +
    (c.adults + c.children) * HOLIDAY_SEAT * h +
    (c.pets * P.pet + c.extraBags * P.extraBag) * legs;
}

const usd = (n: number) => (Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`);

/** Price lines for a booking with at least one holiday leg; they add up to fareDollars(). */
export function holidayFareLines(c: FareCounts, P: FarePrices, legs: number, holidayLegs: number): { label: string; amount: number }[] {
  const h = Math.min(holidayLegs, legs);
  const normal = legs - h;
  const lines: { label: string; amount: number }[] = [];
  const add = (n: number, one: string, many: string, price: number, times: number) => {
    if (n > 0 && times > 0) {
      lines.push({ label: `${n} ${n === 1 ? one : many} × ${usd(price)}${times === 2 ? " × 2 trips" : ""}`, amount: n * price * times });
    }
  };
  add(c.adults + c.children, "Holiday Seat", "Holiday Seats", HOLIDAY_SEAT, h);
  add(c.adults, "Adult", "Adults", P.adult, normal);
  add(c.children, "Child", "Children", P.child, normal);
  add(c.pets, "Pet", "Pets", P.pet, legs);
  add(c.extraBags, "Extra Bag", "Extra Bags", P.extraBag, legs);
  return lines;
}
