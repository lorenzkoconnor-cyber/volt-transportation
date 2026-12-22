// ─── Volt Transportation Booking Logic ────────────────────────────────────────

import { BOOSTER_FEE_CENTS, boosterFeeCents, clampBoosters } from "@/lib/booster";
import type { ColumbusStop } from "@/lib/columbus-stop";
import { HOLIDAY_SEATS_CLOSED, fareDollars, holidayDatesFor, holidayFareLines, holidayLegCount } from "@/lib/holiday";

// The original fares. Live prices come from Dashboard → Settings
// (src/lib/settings.ts); these are the defaults and the prices of any booking
// made before bookings stored their own price snapshot.
export const PRICING = {
  adult: 59,
  child: 49,
  pet: 25,
  extraBag: 10,
} as const;

// Military discount — a flat $10 off the whole booking (one reservation, round
// trip or not, any party size) for active-duty and retired military, applied
// only for verified accounts (see src/lib/military.ts and /api/military/*).
// Volt donates the same amount to Warrior Outreach Ranch for every one.
// The live amount comes from Dashboard → Settings; this is the default.
export const MILITARY_DISCOUNT_AMOUNT = 10;
// Website booking closes this long before a departure unless
// booking_settings.online_booking_cutoff_minutes says otherwise (staff can still book).
export const DEFAULT_ONLINE_CUTOFF_MINUTES = 1440; // 24 hours notice (owner, 2026-12-21; was 12h)
// Inside that cutoff riders can still book online onto a departure that is
// already scheduled — someone is booked on it — while it has seats, until this
// long before it leaves (owner, 2026-12-21). Empty departures need a call.
export const JOIN_SCHEDULED_VAN_CLOSE_MINUTES = 30;

/** Inside the cutoff: may a rider still book this departure online? */
export function canJoinScheduledVan(t: { seatsBooked: number; seatsLeft: number; departsInMs: number; status: string }): boolean {
  return t.status === "scheduled" && t.seatsBooked > 0 && t.seatsLeft > 0 &&
    t.departsInMs >= JOIN_SCHEDULED_VAN_CLOSE_MINUTES * 60_000;
}
// Riders can cancel (for a refund minus the fee) until this long before their
// first departure; after that it's non-refundable and they must call.
export const CANCEL_NOTICE_HOURS = 24;

// Added to a booking's notes when the rider asks for mobility assistance
// (Step 3). Vans have no lift: riders must be able to transfer to a seat; a
// folding wheelchair or walker rides free as luggage.
export const MOBILITY_NOTE = "Mobility assistance: bringing a folding wheelchair or walker / needs help boarding";

/** The Military Discount in cents: the flat amount, but never more than the fare. */
export function militaryDiscountCents(subtotalCents: number, amountDollars: number): number {
  return Math.max(0, Math.min(subtotalCents, Math.round(amountDollars * 100)));
}

// Format a dollar amount that may be fractional (e.g. after a discount):
// "59" stays "59", but "56.05" keeps its cents.
export function money(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

export const LOCATIONS = {
  columbus: { label: "Volt Columbus", short: "Columbus" },
  atl: { label: "Hartsfield-Jackson Airport", short: "ATL" },
} as const;

export type LocationKey = keyof typeof LOCATIONS;

// The From / To menus. The Infantry Museum is the Columbus end of the trip, on
// the same vans, so it's kept as from/to "columbus" + columbusStop "museum".
export const PLACES = { columbus: LOCATIONS.columbus.label, museum: "National Infantry Museum", atl: LOCATIONS.atl.label } as const;
export type PlaceKey = keyof typeof PLACES;

export const placeKey = (loc: LocationKey, stop?: ColumbusStop): PlaceKey =>
  loc === "columbus" && stop === "museum" ? "museum" : loc;
export const placeLabel = (loc: LocationKey, stop?: ColumbusStop): string => PLACES[placeKey(loc, stop)];

/** A menu pick. The other end becomes the airport, or Columbus when the airport is picked. */
export function pickPlace(end: "from" | "to", place: PlaceKey, stop?: ColumbusStop): { from: LocationKey; to: LocationKey; columbusStop: ColumbusStop } {
  const loc: LocationKey = place === "atl" ? "atl" : "columbus";
  const other: LocationKey = loc === "atl" ? "columbus" : "atl";
  return {
    from: end === "from" ? loc : other,
    to: end === "from" ? other : loc,
    columbusStop: place === "atl" ? stop ?? "office" : place === "museum" ? "museum" : "office",
  };
}

export interface BookingSearch {
  from: LocationKey;
  to: LocationKey;
  date: string;
  returnDate: string;   // only used when roundTrip is true
  adults: number;
  children: number;
  pets: number;
  extraBags: number;
  boosterSeats?: number; // child booster seats asked for (see booster.ts)
  roundTrip: boolean;
  columbusStop?: ColumbusStop; // where they get on / off in Columbus (default: Volt's office)
  // Flight mode: when on, flight dates drive `date` / `returnDate` and step 2
  // only offers departures that fit the flight(s).
  hasFlight: boolean;
  outboundFlight: FlightInfo;
  returnFlight: FlightInfo;   // only used when roundTrip is true
  // Online riders must actively pick one way / round trip and flight / no
  // flight; these record that they have. Staff bookings skip the check.
  roundTripChosen?: boolean;
  hasFlightChosen?: boolean;
}

export interface FlightInfo {
  airline: string;
  flightNumber: string;
  terminal: string;
  date: string;   // "2026-10-02"
  time: string;   // "10:30" — departure time if flying out of ATL, arrival time if flying in
}

export const EMPTY_FLIGHT: FlightInfo = { airline: "", flightNumber: "", terminal: "", date: "", time: "" };

// A leg that ends at ATL is for a departing flight; one that starts at ATL
// meets an arriving flight.
export type FlightDirection = "departing" | "arriving";
export function flightDirection(from: LocationKey): FlightDirection {
  return from === "atl" ? "arriving" : "departing";
}

export const ATL_TERMINALS = [
  "Domestic – South",
  "Domestic – North",
  "International (Concourse F)",
] as const;

// Airlines serving ATL, with the terminal they normally use (pre-fills the
// terminal field; the rider can still change it, e.g. for international flights).
// Kept in alphabetical order — the airline picker lists them as-is.
export const ATL_AIRLINES: { name: string; terminal: (typeof ATL_TERMINALS)[number] }[] = [
  { name: "Aeroméxico", terminal: "International (Concourse F)" },
  { name: "Air Canada", terminal: "International (Concourse F)" },
  { name: "Air France", terminal: "International (Concourse F)" },
  { name: "Alaska", terminal: "Domestic – North" },
  { name: "American", terminal: "Domestic – North" },
  { name: "British Airways", terminal: "International (Concourse F)" },
  { name: "Copa Airlines", terminal: "International (Concourse F)" },
  { name: "Delta", terminal: "Domestic – South" },
  { name: "Frontier", terminal: "Domestic – North" },
  { name: "JetBlue", terminal: "Domestic – North" },
  { name: "KLM", terminal: "International (Concourse F)" },
  { name: "Korean Air", terminal: "International (Concourse F)" },
  { name: "Lufthansa", terminal: "International (Concourse F)" },
  { name: "Qatar Airways", terminal: "International (Concourse F)" },
  { name: "Southwest", terminal: "Domestic – North" },
  { name: "Spirit", terminal: "Domestic – North" },
  { name: "Turkish Airlines", terminal: "International (Concourse F)" },
  { name: "United", terminal: "Domestic – North" },
  { name: "Virgin Atlantic", terminal: "International (Concourse F)" },
];

// Owner/manager-adjustable timing (routes.duration_minutes + booking_settings).
// These defaults are only used if the settings can't be loaded.
export interface FlightTimingSettings {
  routeMinutes: number;            // scheduled Volt route time for this leg
  departMinBufferMinutes: number;  // earliest-acceptable: reach ATL ≥ this long before a flight
  departMaxBufferMinutes: number;  // don't offer shuttles reaching ATL earlier than this
  arriveMinWaitMinutes: number;    // leave ATL ≥ this long after landing
  arriveMaxWaitMinutes: number;    // don't offer shuttles leaving later than this
}

export const DEFAULT_FLIGHT_TIMING: FlightTimingSettings = {
  routeMinutes: 120,
  departMinBufferMinutes: 60,
  departMaxBufferMinutes: 240,
  arriveMinWaitMinutes: 30,
  arriveMaxWaitMinutes: 180,
};

// A route's daily departure schedule (routes.first/last_departure_time + interval).
export interface RouteSchedule {
  firstDisplayTime: string;  // "12:00 AM"
  lastDisplayTime: string;   // "10:00 PM"
  intervalMinutes: number;   // 120
  aroundTheClock?: boolean;  // departures run all day and night (see runsAroundTheClock)
}

// True when the daily schedule wraps the whole day — the next departure after
// the last one is the first one again (e.g. 12:00 AM–10:00 PM every 2 hours).
export function runsAroundTheClock(first: string, last: string, intervalMinutes: number): boolean {
  const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  return min(last) + intervalMinutes === min(first) + 1440;
}

export interface DepartureSlot {
  id: string;
  date?: string;        // "2026-10-02" — the Volt departure date (may differ from the flight date)
  time: string;         // "08:00"
  displayTime: string;  // "8:00 AM"
  // Estimated arrival at the destination, using the route time.
  arrivalDate?: string;
  arrivalTime?: string;
  arrivalDisplayTime?: string;
  available: boolean;
  seatsLeft: number;
  totalSeats: number;
  // Set by the availability API, in Eastern time:
  departed?: boolean;   // already left — never offered
  closed?: boolean;     // inside the online booking cutoff and not joinable — staff only, riders call
  joinable?: boolean;   // inside the cutoff, but a van is already scheduled with seats — riders may book
  // Owners/managers only (never sent to riders):
  custom?: boolean;     // off the regular schedule (a custom half-hour time)
  private?: boolean;    // private van — one booking only
  ownerOnly?: boolean;  // closed holiday — sent to owners only
}

export interface Passenger {
  name: string;
  phone: string;
  email: string;
  smsConsent?: boolean;   // optional opt-in to booking texts (never required)
}

export interface BookingState {
  search: BookingSearch;
  outboundDeparture: DepartureSlot | null;
  returnDeparture: DepartureSlot | null;
  primaryPassenger: Passenger;
  additionalPassengers: string[];
  specialRequests: string;
}

export interface PriceBreakdown {
  adultTotal: number;
  childTotal: number;
  petTotal: number;
  extraBagTotal: number;
  oneWaySubtotal: number;
  subtotal: number;          // pre-discount total (both legs), whole dollars
  discount: number;          // dollars off (may be fractional)
  total: number;             // amount due after discount (may be fractional)
  subtotalCents: number;
  discountCents: number;
  boosterCents: number;      // child booster seats (never discounted or doubled)
  totalCents: number;
  militaryDiscount: boolean; // whether the military discount was applied to these numbers
  lines: { label: string; amount: number }[];
}

// ─── Flight matching ─────────────────────────────────────────────────────────

// Minutes since the Unix epoch for a local date + "HH:MM" (timezone-agnostic:
// both sides of every comparison use the same basis).
function toMinutes(date: string, time: string): number {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  return Date.UTC(y, m - 1, d, hh, mm) / 60000;
}

function fromMinutes(total: number): { date: string; time: string } {
  const d = new Date(total * 60000);
  const date = d.toISOString().slice(0, 10);
  const time = d.toISOString().slice(11, 16);
  return { date, time };
}

export function shiftDate(date: string, days: number): string {
  return fromMinutes(toMinutes(date, "12:00") + days * 1440).date;
}

// "1 hr 45 min", "45 min", "2 hrs" — or with `long`: "1 hour and 45 minutes"
export function formatDuration(minutes: number, long = false): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const hPart = h > 0 ? (long ? `${h} hour${h > 1 ? "s" : ""}` : `${h} hr${h > 1 ? "s" : ""}`) : "";
  const mPart = m > 0 ? (long ? `${m} minute${m > 1 ? "s" : ""}` : `${m} min`) : "";
  return [hPart, mPart].filter(Boolean).join(long ? " and " : " ") || (long ? "0 minutes" : "0 min");
}

// Estimated arrival for a departure at `date` + `time`, given the route time
// (may land on the next day).
export function arrivalFor(date: string, time: string, routeMinutes: number) {
  const arr = fromMinutes(toMinutes(date, time) + routeMinutes);
  return { arrivalDate: arr.date, arrivalTime: arr.time, arrivalDisplayTime: displayTime12h(arr.time) };
}

// "8:00 AM" or, when the arrival estimate is known,
// "Departs 8:00 AM · arrives ATL ~10:00 AM".
export function slotTimes(slot: DepartureSlot, to: LocationKey): string {
  if (!slot.arrivalDisplayTime) return slot.displayTime;
  return `Departs ${slot.displayTime} · arrives ${LOCATIONS[to].short} ~${slot.arrivalDisplayTime}`;
}

// "13:05" → "1:05 PM"
export function displayTime12h(time: string): string {
  const [hStr, mStr] = time.split(":");
  const hour = parseInt(hStr, 10);
  const h12 = hour === 0 ? 12 : hour > 12 ? hour - 12 : hour;
  return `${h12}:${mStr ?? "00"} ${hour < 12 ? "AM" : "PM"}`;
}

/**
 * Volt departure dates that could hold a departure fitting this flight — the
 * fit window can cross midnight (e.g. a 1:00 AM flight needs a shuttle the
 * evening before).
 */
export function candidateDatesForFlight(
  flight: FlightInfo,
  direction: FlightDirection,
  t: FlightTimingSettings,
): string[] {
  const flightAt = toMinutes(flight.date, flight.time);
  const [earliest, latest] =
    direction === "departing"
      ? [
          // Reach back far enough for the extra earlier options too.
          flightAt - t.departMaxBufferMinutes - t.routeMinutes - EXTRA_EARLIER_LOOKBACK_MINUTES,
          flightAt - t.departMinBufferMinutes - t.routeMinutes,
        ]
      : [flightAt + t.arriveMinWaitMinutes, flightAt + t.arriveMaxWaitMinutes];
  const dates: string[] = [];
  for (let d = fromMinutes(earliest).date; d <= fromMinutes(latest).date; d = shiftDate(d, 1)) dates.push(d);
  return dates;
}

export interface FlightMatch {
  slot: DepartureSlot;
  departsAt: { date: string; time: string };
  arrivesAt: { date: string; time: string };   // estimated, using the route time
  gapMinutes: number;   // departing: time at ATL before the flight · arriving: wait after landing
  tight: boolean;       // inside the window but on the short side — flagged to the rider
}

// Flying out: besides the departures inside the window, always offer this many
// earlier departures for riders who want to reach ATL sooner.
export const EXTRA_EARLIER_DEPARTURES = 3;
// How far before the window to look for them (3 departures at up to 4-hour spacing).
const EXTRA_EARLIER_LOOKBACK_MINUTES = 12 * 60;

// A gap under this is still offered but labelled "tight".
const TIGHT_DEPART_MINUTES = 90;
const TIGHT_ARRIVE_MINUTES = 45;

/**
 * Filters `slots` (each carrying its own `date`) down to departures that fit
 * the flight, annotated with arrival estimates and the gap to/from the flight.
 * Flying out, up to EXTRA_EARLIER_DEPARTURES more departures before the window
 * (same day) are included too, so riders can choose to reach ATL earlier.
 * Sorted by smallest gap first — i.e. departing: latest departure first (least
 * waiting at the airport); arriving: earliest pickup first.
 */
export function matchDeparturesToFlight(
  slots: DepartureSlot[],
  flight: FlightInfo,
  direction: FlightDirection,
  t: FlightTimingSettings,
): FlightMatch[] {
  const flightAt = toMinutes(flight.date, flight.time);
  const matches: FlightMatch[] = [];
  const earlier: FlightMatch[] = [];

  for (const slot of slots) {
    if (!slot.date) continue;
    const dep = toMinutes(slot.date, slot.time);
    const arr = dep + t.routeMinutes;
    const gap = direction === "departing" ? flightAt - arr : dep - flightAt;
    const [min, max] =
      direction === "departing"
        ? [t.departMinBufferMinutes, t.departMaxBufferMinutes]
        : [t.arriveMinWaitMinutes, t.arriveMaxWaitMinutes];
    if (gap < min) continue;
    if (gap > max && direction !== "departing") continue;
    (gap > max ? earlier : matches).push({
      slot,
      departsAt: fromMinutes(dep),
      arrivesAt: fromMinutes(arr),
      gapMinutes: gap,
      tight: gap < (direction === "departing" ? TIGHT_DEPART_MINUTES : TIGHT_ARRIVE_MINUTES),
    });
  }

  const byGap = (a: FlightMatch, b: FlightMatch) => a.gapMinutes - b.gapMinutes;
  matches.sort(byGap);
  // Earlier options stay on the same day as the earliest fitting departure —
  // never an overnight wait at the airport.
  const sameDay = matches.length ? matches[matches.length - 1].departsAt.date : null;
  const extras = earlier.filter((m) => m.departsAt.date === sameDay).sort(byGap).slice(0, EXTRA_EARLIER_DEPARTURES);
  return [...matches, ...extras];
}

// "Delta DL 1234 · departs 10:30 AM · Domestic – South"
export function flightSummary(f: FlightInfo, direction: FlightDirection): string {
  return `${f.airline} ${f.flightNumber} · ${direction === "departing" ? "departs" : "lands"} ${displayTime12h(f.time)} · ${f.terminal}`;
}

// Flight rows sent to /api/booking/create (empty when not in flight mode).
export function bookingFlights(search: BookingSearch, outbound: DepartureSlot, returnSlot: DepartureSlot | null) {
  if (!search.hasFlight) return [];
  const legs: ({ leg: "outbound" | "return"; tripId: string; direction: FlightDirection } & FlightInfo)[] = [
    { leg: "outbound", tripId: outbound.id, direction: flightDirection(search.from), ...search.outboundFlight },
  ];
  if (search.roundTrip && returnSlot) {
    legs.push({ leg: "return", tripId: returnSlot.id, direction: flightDirection(search.to), ...search.returnFlight });
  }
  return legs;
}

// Calculate price breakdown. Pass { militaryDiscount: true } to apply the
// Military Discount to the whole booking — do this only when the customer's
// account is verified (checked server-side). Prices and the discount amount
// come from Dashboard → Settings (`pricing`, `militaryAmount` in dollars); they
// default to the original prices and $10. `legDates` = the departure dates picked
// (defaults to the dates searched), for the $200 holiday seats (holiday.ts).
export function calcPrice(
  search: BookingSearch,
  opts: { militaryDiscount?: boolean; pricing?: { adult: number; child: number; pet: number; extraBag: number }; militaryAmount?: number; legDates?: (string | null | undefined)[] } = {},
): PriceBreakdown {
  const P = opts.pricing ?? PRICING;
  const amount = opts.militaryAmount ?? MILITARY_DISCOUNT_AMOUNT;
  const adultTotal = search.adults * P.adult;
  const childTotal = search.children * P.child;
  const petTotal = search.pets * P.pet;
  const extraBagTotal = search.extraBags * P.extraBag;
  const oneWaySubtotal = adultTotal + childTotal + petTotal + extraBagTotal;
  const legs = search.roundTrip ? 2 : 1;
  const legDates = (opts.legDates ?? (HOLIDAY_SEATS_CLOSED ? [] : [search.date, search.returnDate])).slice(0, legs);
  const holidayLegs = holidayLegCount(legDates, holidayDatesFor(legDates));
  const subtotal = fareDollars(search, P, legs, holidayLegs);

  const subtotalCents = Math.round(subtotal * 100);
  const militaryDiscount = !!opts.militaryDiscount && amount > 0;
  const discountCents = militaryDiscount ? militaryDiscountCents(subtotalCents, amount) : 0;
  // Booster seats: flat per booking, never doubled or discounted.
  const boosters = clampBoosters(search.boosterSeats, search.children);
  const boosterCents = boosterFeeCents(boosters);
  const totalCents = subtotalCents - discountCents + boosterCents;

  const lines: { label: string; amount: number }[] = holidayLegs ? holidayFareLines(search, P, legs, holidayLegs) : [];
  if (!holidayLegs) {
    if (search.adults > 0) lines.push({ label: `${search.adults} Adult${search.adults > 1 ? "s" : ""} × $${money(P.adult)}`, amount: adultTotal });
    if (search.children > 0) lines.push({ label: `${search.children} Child${search.children > 1 ? "ren" : ""} × $${money(P.child)}`, amount: childTotal });
    if (search.pets > 0) lines.push({ label: `${search.pets} Pet${search.pets > 1 ? "s" : ""} × $${money(P.pet)}`, amount: petTotal });
    if (search.extraBags > 0) lines.push({ label: `${search.extraBags} Extra Bag${search.extraBags > 1 ? "s" : ""} × $${money(P.extraBag)}`, amount: extraBagTotal });
    if (search.roundTrip) lines.push({ label: "Round Trip (×2)", amount: oneWaySubtotal });
  }
  if (boosters > 0) lines.push({ label: `${boosters} Booster Seat${boosters > 1 ? "s" : ""} × $${money(BOOSTER_FEE_CENTS / 100)}`, amount: boosterCents / 100 });

  return {
    adultTotal, childTotal, petTotal, extraBagTotal, oneWaySubtotal,
    subtotal: subtotalCents / 100,
    discount: discountCents / 100,
    total: totalCents / 100,
    subtotalCents,
    discountCents,
    boosterCents,
    totalCents,
    militaryDiscount,
    lines,
  };
}

// Generate a confirmation number
// Uses the secure random generator (Math.random is predictable). 32 letters
// divide 256 evenly, so `byte % 32` keeps every character equally likely.
export function generateConfirmationNumber(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  let result = "VOLT-";
  for (const b of bytes) result += chars[b % chars.length];
  return result;
}

// Format date for display
export function formatDate(dateStr: string): string {
  if (!dateStr) return "";
  const d = new Date(dateStr + "T12:00:00"); // avoid timezone shift
  return d.toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
}
