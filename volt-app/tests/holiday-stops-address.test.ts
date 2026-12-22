import test from "node:test";
import assert from "node:assert/strict";
import { fareDate, fareDollars, holidayDatesFor, holidayFareLines, holidayLegCount, isHoliday, isOwnerOnlyTrip, ownerCanReopen, tripFareDate } from "../src/lib/holiday.ts";
import { legStops, museumPickupAt, riderLeg } from "../src/lib/columbus-stop.ts";
import { addressError, formatAddress, parseAddress } from "../src/lib/address.ts";
import { NO_DOOR, doorForTrip, dropoffOf, chooseDoor } from "../src/lib/door-service.ts";
import { buildSquareOrder } from "../src/lib/square/orders.ts";

const P = { adult: 59, child: 49, pet: 25, extraBag: 10 };
const party = { adults: 2, children: 1, pets: 1, extraBags: 2 };

test("only Dec 25, Dec 31 and Jan 1 are holidays", () => {
  for (const d of ["2026-12-25", "2026-12-31", "2027-01-01"]) assert.ok(isHoliday(d));
  for (const d of ["2026-12-24", "2026-12-26", "2026-12-30", "2027-01-02", ""]) assert.ok(!isHoliday(d));
});

test("holiday fares: every seat $200, only on the holiday leg", () => {
  assert.equal(fareDollars(party, P, 1), 2 * 59 + 49 + 25 + 20);
  assert.equal(fareDollars(party, P, 1, 1), 600 + 25 + 20);
  assert.equal(fareDollars(party, P, 2, 1), 600 + 2 * 59 + 49 + 2 * 45);
  assert.equal(fareDollars(party, P, 2, 2), 1200 + 90);
  for (const [legs, h] of [[1, 1], [2, 1], [2, 2]]) {
    assert.equal(holidayFareLines(party, P, legs, h).reduce((n, l) => n + l.amount, 0), fareDollars(party, P, legs, h));
  }
});

test("a booking sold before holiday pricing keeps its price until its date moves", () => {
  const keep = { currentDates: ["2026-12-25"], paidDates: [] };
  assert.deepEqual(holidayDatesFor(["2026-12-25"], keep), []);
  assert.deepEqual(holidayDatesFor(["2026-12-31"], keep), ["2026-12-31"]);
  assert.deepEqual(holidayDatesFor(["2026-12-25"], { currentDates: ["2026-12-25"], paidDates: ["2026-12-25"] }), ["2026-12-25"]);
  assert.deepEqual(holidayDatesFor(["2026-12-24", "2026-12-31"]), ["2026-12-31"]);
  assert.equal(holidayLegCount(["2026-12-31", "2026-12-31"], ["2026-12-31"]), 2);
});

test("the four booked holiday vans stay at the usual price", () => {
  const trip = (d: string, t: string, o: string) => ({ departure_date: d, departure_time: t, route: { origin_key: o } });
  for (const [d, t] of [["2026-12-25", "14:00:00"], ["2026-12-25", "22:00:00"], ["2026-12-31", "12:00:00"], ["2027-01-01", "14:00:00"]]) {
    assert.equal(tripFareDate(trip(d, t, "atl")), null);
    assert.equal(tripFareDate(trip(d, t, "columbus")), d);
  }
  assert.equal(fareDate("2026-12-25", undefined, "atl"), "2026-12-25");
  assert.equal(fareDate("2027-12-25", "14:00", "atl"), "2027-12-25");
  // Out at the holiday price, home on a regular-price van the same day.
  const legs = [tripFareDate(trip("2026-12-25", "08:00:00", "columbus")), tripFareDate(trip("2026-12-25", "14:00:00", "atl"))];
  const dates = holidayDatesFor(legs);
  assert.equal(holidayLegCount(legs, dates), 1);
  assert.equal(fareDollars({ adults: 1, children: 0, pets: 0, extraBags: 0 }, P, 2, 1), 259);
  // Moving from a regular-price van to another holiday van is $200.
  assert.deepEqual(holidayDatesFor(["2026-12-25"], { currentDates: [null], paidDates: [] }), ["2026-12-25"]);
});

test("Square cart itemizes a holiday leg", () => {
  const o = buildSquareOrder({
    confirmationNumber: "VOLT-X", adults: 1, children: 1, pets: 0, extraBags: 1, isRoundTrip: true,
    subtotalCents: fareDollars({ adults: 1, children: 1, pets: 0, extraBags: 1 }, P, 2, 1) * 100, discountCents: 0,
    totalCents: fareDollars({ adults: 1, children: 1, pets: 0, extraBags: 1 }, P, 2, 1) * 100,
    discountLabel: null, pricing: P, outboundLabel: "out", returnLabel: "ret", holidayLegs: [true, false],
  }, { amountCents: 52800, paidElsewhereLabel: "" });
  assert.ok(o.ok);
  assert.deepEqual(o.ok && o.lines.map((l) => [l.name, l.quantity, l.unitCents]), [
    ["Holiday seat (Outbound)", 2, 20000], ["Extra bag (Outbound)", 1, 1000],
    ["Adult ticket (Return)", 1, 5900], ["Child ticket (Return)", 1, 4900], ["Extra bag (Return)", 1, 1000],
  ]);
});

test("museum pickup is 30 minutes before Volt, across midnight too", () => {
  assert.deepEqual(museumPickupAt("2026-12-20", "06:00:00"), { date: "2026-12-20", time: "05:30" });
  assert.deepEqual(museumPickupAt("2026-12-20", "00:00"), { date: "2026-12-19", time: "23:30" });
  const leg = { originKey: "columbus", date: "2026-12-20", time: "06:00:00", from: "Columbus, GA", to: "ATL Airport" };
  assert.equal(riderLeg({ columbus_stop: "office" }, leg).time, "06:00:00");
  assert.equal(riderLeg({ columbus_stop: "museum" }, leg).time, "05:30");
  const home = riderLeg({ columbus_stop: "museum" }, { ...leg, originKey: "atl", from: "ATL Airport", to: "Columbus, GA" });
  assert.equal(home.time, "06:00:00");
  assert.match(home.to, /Infantry Museum.*, around 8:30 AM$/); // 2-hour drive, then 30 minutes
  const late = riderLeg({ columbus_stop: "museum" }, { ...leg, originKey: "atl", time: "22:00:00", driveMinutes: 120 });
  assert.match(late.to, /around 12:30 AM the next day$/);
});

test("house stops land on the right leg whichever way the round trip starts", () => {
  const b = { is_round_trip: true, pickup_address: "A", dropoff_address: "B", columbus_stop: "museum" };
  assert.deepEqual(legStops(b, "columbus"), { pickup: "A", dropoff: null, museum: null });
  assert.deepEqual(legStops(b, "atl"), { pickup: null, dropoff: "B", museum: null });
  assert.deepEqual(legStops({ ...b, dropoff_address: null }, "atl"), { pickup: null, dropoff: null, museum: "dropoff" });
  // One-way bookings always show what's on them.
  assert.equal(legStops({ is_round_trip: false, pickup_address: "A" }, "atl").pickup, "A");
});

test("addresses format and parse back", () => {
  const a = { street: " 123  Main St, Apt 4 ", city: "Columbus", state: "ga", zip: "31904" };
  assert.equal(formatAddress(a), "123 Main St, Apt 4, Columbus, GA 31904");
  assert.deepEqual(parseAddress(formatAddress(a)), { street: "123 Main St, Apt 4", city: "Columbus", state: "GA", zip: "31904" });
  // Older free-typed ones survive unchanged.
  assert.equal(formatAddress(parseAddress("42 Oak Drive columbus 31904")), "42 Oak Drive columbus 31904");
  assert.equal(addressError(a), null);
  assert.ok(addressError({ ...a, zip: "319" }));
  assert.ok(addressError({ ...a, city: "" }));
});

test("round trips get both house services, one-ways get one", () => {
  const addr = { street: "1 A St", city: "Columbus", state: "GA", zip: "31904" };
  const both = chooseDoor({ ...NO_DOOR, pickupAddr: addr }, "both");
  assert.ok(both.pickup && both.dropoff);
  assert.deepEqual(dropoffOf(both), addr);
  const only = chooseDoor(both, "dropoff");
  assert.ok(!only.pickup && only.dropoff);
  assert.deepEqual(dropoffOf(only), addr);
  // Back to both, and a different way home, keep what was typed.
  assert.deepEqual(chooseDoor(only, "both").pickupAddr, addr);
  const other = { ...addr, street: "9 Other Rd" };
  const split = { ...both, sameAddress: false, dropoffAddr: other };
  assert.deepEqual(dropoffOf(chooseDoor(split, "dropoff")), other);
  const none = chooseDoor(both, "none");
  assert.ok(!none.pickup && !none.dropoff);
  const ow = doorForTrip(both, { roundTrip: true, from: "columbus" }, { roundTrip: false, from: "columbus" });
  assert.deepEqual([ow.pickup, ow.dropoff], [true, false]);
  const atl = doorForTrip(ow, { roundTrip: false, from: "columbus" }, { roundTrip: false, from: "atl" });
  assert.deepEqual([atl.pickup, atl.dropoff, dropoffOf(atl)], [false, true, addr]);
  const rt = doorForTrip(atl, { roundTrip: false, from: "atl" }, { roundTrip: true, from: "atl" });
  assert.deepEqual([rt.pickup, rt.dropoff, rt.pickupAddr], [true, true, addr]);
});

test("closed holidays: owner only, except the vans that already had riders", () => {
  const trip = (d: string, t: string, o: string, extra = {}) => ({ departure_date: d, departure_time: t, route: { origin_key: o }, ...extra });
  for (const d of ["2026-12-24", "2026-12-25", "2026-12-31", "2027-01-01"]) {
    assert.ok(isOwnerOnlyTrip(trip(d, "08:00:00", "columbus")));
    assert.ok(isOwnerOnlyTrip(trip(d, "08:00:00", "atl")));
  }
  for (const [d, t] of [["2026-12-25", "14:00:00"], ["2026-12-25", "22:00:00"], ["2026-12-31", "12:00:00"], ["2027-01-01", "14:00:00"]]) {
    assert.ok(!isOwnerOnlyTrip(trip(d, t, "atl")));
  }
  // December 24: closed too, at the usual price; its four booked vans stay open.
  assert.deepEqual(holidayDatesFor(["2026-12-24"]), []);
  for (const [t, o] of [["04:00:00", "columbus"], ["06:00:00", "columbus"], ["12:00:00", "columbus"], ["18:00:00", "atl"]]) {
    assert.ok(!isOwnerOnlyTrip(trip("2026-12-24", t, o)));
  }
  assert.ok(!isOwnerOnlyTrip(trip("2026-12-26", "08:00:00", "atl")));
  // Only a slot the holiday blackout emptied can be reopened, not one staff cancelled.
  assert.ok(ownerCanReopen(trip("2026-12-25", "08:00:00", "atl", { status: "cancelled", blackout_id: "b" })));
  assert.ok(!ownerCanReopen(trip("2026-12-25", "08:00:00", "atl", { status: "cancelled", blackout_id: null })));
  assert.ok(!ownerCanReopen(trip("2026-12-23", "08:00:00", "atl", { status: "cancelled", blackout_id: "b" })));
});
