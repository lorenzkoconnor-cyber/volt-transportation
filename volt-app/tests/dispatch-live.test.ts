import { test } from "node:test";
import assert from "node:assert/strict";
import { deriveRun, estimatePosition, type RunEvent, type RunRider, type RunTrip } from "../src/lib/driver-run.ts";
import { boardedCount, inRoute, messageIssues, officeStatus, tripFinished } from "../src/lib/dispatch-live.ts";

const T0 = Date.parse("2026-12-18T17:00:00Z");
const at = (m: number) => T0 + m * 60_000;
const iso = (m: number) => new Date(at(m)).toISOString();
const rider = (id: string, x: Partial<RunRider> = {}): RunRider => ({
  reservationId: id, name: `Rider ${id}`, partySize: 1, terminal: "Domestic – South", bookedTerminal: "Domestic – South", flight: null,
  boarded: false, noShow: false, notes: "", doorAddress: null, rideAlong: false, update: null, canText: true, messages: [], ...x,
});
const drop: RunTrip = { kind: "to_atl", departureAt: iso(0), routeMinutes: 120 };
const pick: RunTrip = { kind: "from_atl", departureAt: iso(120), routeMinutes: 120 };
const run = (t: RunTrip, ev: RunEvent[], m: number) => { const d = deriveRun(t, [rider("a")], ev, at(m)); return { d, pos: estimatePosition(d, 120, at(m)) }; };

test("the progress line only shows while the van is on the road", () => {
  const left: RunEvent = { kind: "left_volt", at: iso(0) };
  assert.equal(inRoute(run(drop, [], 0).pos), false);
  assert.equal(inRoute(run(drop, [left], 30).pos), true);
  const arrived = run(pick, [left, { kind: "arrived_stop", terminal: "Domestic – South", at: iso(118) }], 125);
  assert.equal(inRoute(arrived.pos), false);
  assert.equal(officeStatus(arrived.d, arrived.pos), "At Domestic South");
  assert.equal(inRoute(run(drop, [left, { kind: "stop_done", terminal: "Domestic – South", at: iso(120) }], 150).pos), true);
});

test("a merged drop-off reads as waiting for its pickup", () => {
  const t: RunTrip = { ...drop, merge: { role: "dropoff", waitMinutes: 120, otherTime: "16:00" } };
  const r = run(t, [{ kind: "left_volt", at: iso(0) }, { kind: "stop_done", terminal: "Domestic – South", at: iso(120) }], 130);
  assert.equal(officeStatus(r.d, r.pos), "At ATL, staying for the 4:00 PM pickup");
});

test("finished trips shrink, but not while riders are still on the road", () => {
  const left: RunEvent = { kind: "left_volt", at: iso(10) };
  const late = run(drop, [left], 121).d;
  assert.equal(tripFinished("in_progress", drop, [late], at(121)), false);
  assert.equal(tripFinished("completed", drop, [late], at(121)), false);
  assert.equal(tripFinished("completed", drop, [late], at(241)), true);
  assert.equal(tripFinished("completed", drop, [run(drop, [left, { kind: "stop_done", terminal: "Domestic – South", at: iso(125) }], 130).d], at(130)), true);
  assert.equal(tripFinished("completed", drop, [], at(121)), true);
});

test("unanswered rider messages warn until the office replies", () => {
  const msg = { id: "1", from: "rider" as const, body: "Running late", at: iso(0) };
  assert.equal(messageIssues([rider("a", { messages: [msg] })], at(2))[0].level, "heads_up");
  assert.equal(messageIssues([rider("a", { messages: [msg] })], at(6))[0].level, "alert");
  assert.equal(messageIssues([rider("a", { messages: [msg, { id: "2", from: "office", body: "OK", at: iso(1) }] })], at(6)).length, 0);
  assert.deepEqual(boardedCount([rider("a", { boarded: true, partySize: 2 }), rider("b", { noShow: true })]), { total: 3, boarded: 2, noShow: 1 });
});
