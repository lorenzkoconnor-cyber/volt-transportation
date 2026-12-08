// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { countTrips, mergePartner, mergeWait } from "../src/lib/trip-merge.ts";
import { deriveRun, estimatePosition, etaForStop, runIssues, type RunRider, type RunTrip } from "../src/lib/driver-run.ts";

const trip = (origin: string, date: string, time: string, extra = {}) =>
  ({ departure_date: date, departure_time: `${time}:00`, status: "scheduled", route: { origin_key: origin, duration_minutes: 120 }, ...extra });
const D = "2026-12-10";

test("owner's examples: leave 2 PM + 4 PM pickup = no wait; 2 PM drop-off + 4 PM pickup = 2h wait", () => {
  assert.equal(mergeWait(trip("columbus", D, "14:00"), trip("atl", D, "16:00")), 0);
  assert.equal(mergeWait(trip("columbus", D, "12:00"), trip("atl", D, "16:00")), 120);
});

test("any wait the same day, but never a pickup before the drop-off, another day, or cancelled", () => {
  assert.equal(mergeWait(trip("columbus", D, "06:00"), trip("atl", D, "20:00")), 720);
  assert.equal(mergeWait(trip("columbus", D, "14:00"), trip("atl", D, "15:30")), null);
  assert.equal(mergeWait(trip("columbus", D, "14:00"), trip("atl", "2026-12-11", "16:00")), null);
  assert.equal(mergeWait(trip("atl", D, "14:00"), trip("atl", D, "16:00")), null);
  assert.equal(mergeWait(trip("columbus", D, "14:00"), trip("atl", D, "16:00", { status: "cancelled" })), null);
});

test("late night: 10 PM departure meets the midnight pickup dated the next day", () => {
  assert.equal(mergeWait(trip("columbus", D, "22:00"), trip("atl", "2026-12-11", "00:00")), 0);
  assert.equal(mergeWait(trip("columbus", D, "21:00"), trip("atl", "2026-12-11", "00:30")), 90);
});

test("a merged pair counts once; half a pair still counts as one", () => {
  const m = [{ dropoff_trip_id: "a", pickup_trip_id: "b" }];
  assert.equal(countTrips(["a", "b", "c"], m), 2);
  assert.equal(countTrips(["b", "c"], m), 2);
  assert.equal(mergePartner("b", m), "a");
  assert.equal(mergePartner("c", m), null);
});

const rider = { reservationId: "r", name: "R", partySize: 1, terminal: "Domestic – South", bookedTerminal: "Domestic – South", flight: null,
  boarded: false, noShow: false, notes: "", doorAddress: null, rideAlong: false, update: null, canText: true, messages: [] } as RunRider;
const at = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 10, h + 5, m)).toISOString(); // Eastern hour
const ms = (s: string) => Date.parse(s);

test("merged drop-off ends at ATL instead of driving back", () => {
  const t: RunTrip = { kind: "to_atl", departureAt: at(12), routeMinutes: 120, merge: { role: "dropoff", waitMinutes: 120, otherTime: "16:00" } };
  const ev = [{ kind: "left_volt" as const, at: at(12) }, { kind: "stop_done" as const, terminal: rider.terminal, at: at(14) }];
  const d = deriveRun(t, [rider], ev, ms(at(14, 5)));
  assert.equal(d.next.label, "Done, next is the 4:00 PM pickup");
  assert.equal(estimatePosition(d, 120, ms(at(15))).label, "At ATL");
  assert.deepEqual(runIssues(d, [rider], 120, ms(at(18))), []); // not "overdue home"
});

test("merged pickup after a wait: no late-leaving alert, rider ETA is the pickup time", () => {
  const t: RunTrip = { kind: "from_atl", departureAt: at(16), routeMinutes: 120, merge: { role: "pickup", waitMinutes: 120, otherTime: "12:00" } };
  let d = deriveRun(t, [rider], [], ms(at(15)));
  assert.equal(d.next.label, "Start ATL pickup");
  assert.deepEqual(runIssues(d, [rider], 120, ms(at(15))), []);
  assert.equal(runIssues(d, [rider], 120, ms(at(16, 15)))[0].key, "late_start");
  d = deriveRun(t, [rider], [{ kind: "left_volt", at: at(15, 45) }], ms(at(15, 50)));
  assert.equal(etaForStop(d, rider.terminal, 120, ms(at(15, 50)))!.from, at(15, 57));
  assert.equal(estimatePosition(d, 120, ms(at(15, 50))).fromColumbus, 1);
});

test("merged pickup with no wait drives out normally", () => {
  const t: RunTrip = { kind: "from_atl", departureAt: at(16), routeMinutes: 120, merge: { role: "pickup", waitMinutes: 0, otherTime: "14:00" } };
  const d = deriveRun(t, [rider], [{ kind: "left_volt", at: at(14) }], ms(at(15)));
  assert.equal(estimatePosition(d, 120, ms(at(15))).fromColumbus, 0.5);
  assert.deepEqual(runIssues(d, [rider], 120, ms(at(16, 20))), []); // dropping off first
});
