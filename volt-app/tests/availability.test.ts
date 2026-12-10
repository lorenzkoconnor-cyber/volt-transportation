// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  availabilityOn, driverOptions, isoWeekday, joinRuns, runWindow, shortClock, validateWindow, windowText,
  type DayChange, type WeeklyWindow,
} from "../src/lib/availability.ts";

const drivers = [
  { id: "d1", first_name: "Gary", last_name: "S", employee_id: "e1" },
  { id: "d2", first_name: "Ann", last_name: "B", employee_id: "e2" },
  { id: "d3", first_name: "Zed", last_name: "Q", employee_id: null },
];
// 2026-12-14 is a Monday.
const weekly: WeeklyWindow[] = [
  { employee_id: "e1", weekday: 1, start_time: "04:00", end_time: "14:00" },
  { employee_id: "e2", weekday: 1, start_time: "20:00", end_time: "00:00" },
  { employee_id: "e2", weekday: 2, start_time: "00:00", end_time: "06:00" },
];
// Columbus → ATL leaving Volt 6:00, 2h each way → back 10:00.
const morning = runWindow("columbus", "2026-12-14", "06:00", 120);

test("weekdays and labels", () => {
  assert.equal(isoWeekday("2026-12-14"), 1);
  assert.equal(isoWeekday("2026-12-20"), 7);
  assert.equal(shortClock("16:30:00"), "4:30p");
  assert.equal(shortClock("00:00"), "12a");
  assert.equal(windowText({ start_time: "22:00", end_time: "06:00" }), "10p–6a");
  assert.match(validateWindow({ start_time: "08:00", end_time: "08:00" })!, /same/);
  assert.equal(validateWindow({ start_time: "22:00", end_time: "06:00" }), null);
});

test("run window: leave Volt to back at Volt", () => {
  assert.deepEqual(morning, { start: { date: "2026-12-14", time: "06:00" }, end: { date: "2026-12-14", time: "10:00" } });
  // ATL pickup at 23:00 → leave Volt 21:00, back 01:00 next day.
  assert.deepEqual(runWindow("atl", "2026-12-14", "23:00", 120),
    { start: { date: "2026-12-14", time: "21:00" }, end: { date: "2026-12-15", time: "01:00" } });
  const merged = joinRuns(morning, runWindow("atl", "2026-12-14", "09:00", 120));
  assert.deepEqual(merged, { start: { date: "2026-12-14", time: "06:00" }, end: { date: "2026-12-14", time: "11:00" } });
});

test("available drivers come first; reasons for the rest", () => {
  const opts = driverOptions(morning, drivers, weekly, [], []);
  assert.deepEqual(opts.map((o) => [o.id, o.available]), [["d1", true], ["d2", false], ["d3", false]]);
  assert.equal(opts[0].hours, "4a–2p");
  assert.equal(opts[1].reason, "Available 8p–12a only");
  assert.match(opts[2].reason!, /No login/);
});

test("windows across midnight join up", () => {
  const late = runWindow("atl", "2026-12-14", "23:00", 120); // 21:00 → 01:00
  const opts = driverOptions(late, drivers, weekly, [], []);
  assert.equal(opts.find((o) => o.id === "d2")!.available, true);
  assert.equal(opts.find((o) => o.id === "d1")!.available, false);
});

test("a run must be fully inside the hours", () => {
  const long = runWindow("columbus", "2026-12-14", "11:00", 120); // 11:00 → 15:00
  assert.equal(driverOptions(long, drivers, weekly, [], [])[0].available, false);
});

test("one-off changes replace the weekly pattern", () => {
  const off: DayChange[] = [{ employee_id: "e1", avail_date: "2026-12-14", kind: "off", start_time: null, end_time: null }];
  assert.equal(driverOptions(morning, drivers, weekly, off, []).find((o) => o.id === "d1")!.reason, "Day off");
  const extra: DayChange[] = [{ employee_id: "e2", avail_date: "2026-12-14", kind: "available", start_time: "05:00", end_time: "12:00" }];
  const d2 = driverOptions(morning, drivers, weekly, extra, []).find((o) => o.id === "d2")!;
  assert.equal(d2.available, true);
  assert.equal(d2.hours, "5a–12p");
  assert.equal(availabilityOn("e2", "2026-12-14", weekly, extra).source, "changed");
  // Tuesday for someone with only Monday hours.
  assert.equal(driverOptions(runWindow("columbus", "2026-12-15", "06:00", 120), drivers, weekly, [], []).find((o) => o.id === "d1")!.reason, "Not available Tuesdays");
});

test("no availability set at all", () => {
  const opts = driverOptions(morning, [{ id: "d9", first_name: "New", last_name: "Hire", employee_id: "e9" }], weekly, [], []);
  assert.equal(opts[0].reason, "No availability set");
  assert.equal(opts[0].hours, "Not set");
});

test("a driver on an overlapping run is busy; back-to-back is fine", () => {
  const clash = { driverId: "d1", ...runWindow("columbus", "2026-12-14", "08:00", 120) };
  assert.match(driverOptions(morning, drivers, weekly, [], [clash]).find((o) => o.id === "d1")!.reason ?? "", /On another run 8a–12p/);
  const after = { driverId: "d1", ...runWindow("columbus", "2026-12-14", "10:00", 120) };
  assert.equal(driverOptions(morning, drivers, weekly, [], [after]).find((o) => o.id === "d1")!.available, true);
});

test("shift limit is a warning, not a block", () => {
  const all: WeeklyWindow[] = [{ employee_id: "e1", weekday: 1, start_time: "00:00", end_time: "23:59" }];
  const others = [
    { driverId: "d1", ...runWindow("columbus", "2026-12-14", "00:00", 120) },
    { driverId: "d1", ...runWindow("columbus", "2026-12-14", "12:00", 120) },
  ];
  const o = driverOptions(morning, drivers, all, [], others, 10).find((o) => o.id === "d1")!;
  assert.equal(o.available, true);
  assert.match(o.warning!, /12h of runs that day \(limit 10h\)/);
});
