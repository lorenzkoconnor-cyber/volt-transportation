// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { monthDays, monthSummary, shiftMonth, daysInMonth, type MonthDayRow } from "../src/lib/month-days.ts";

const leg = (date: string, origin: "columbus" | "atl") => ({ departure_date: date, route: { origin_key: origin } });
const row = (p: Partial<MonthDayRow>): MonthDayRow => ({
  created_at: "2026-11-01T15:00:00Z", adults: 1, children: 0, total_cents: 5000,
  is_round_trip: false, trip: null, return_trip: null, ...p,
});

test("month helpers", () => {
  assert.equal(daysInMonth("2026-02"), 28);
  assert.equal(daysInMonth("2026-12"), 31);
  assert.equal(shiftMonth("2026-01", -1), "2025-12");
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
});

test("round trip counts riders on both legs, revenue on the first", () => {
  const rows = [row({
    adults: 2, children: 1, total_cents: 30000, is_round_trip: true,
    trip: leg("2026-11-05", "columbus"), return_trip: leg("2026-11-09", "atl"),
  })];
  const d = monthDays(rows, "2026-11", "2026-11-30");
  assert.equal(d[4].riders, 3); assert.equal(d[4].toAtl, 3); assert.equal(d[4].revenue, 30000);
  assert.equal(d[8].riders, 3); assert.equal(d[8].fromAtl, 3); assert.equal(d[8].revenue, 0);
});

test("bookings made uses the Eastern date", () => {
  // 03:30 UTC on Nov 2 is still Nov 1 in Columbus.
  const d = monthDays([row({ created_at: "2026-11-02T03:30:00Z" })], "2026-11", "2026-11-30");
  assert.equal(d[0].bookings, 1);
  assert.equal(d[1].bookings, 0);
});

test("month in progress compares with the same days of last month", () => {
  const rows = [
    row({ trip: leg("2026-11-02", "columbus") }),
    row({ trip: leg("2026-11-20", "columbus") }),   // after Nov 3, not compared
    row({ trip: leg("2026-12-01", "columbus"), adults: 2 }),
    row({ trip: leg("2026-12-20", "columbus"), adults: 4 }), // ahead
  ];
  const s = monthSummary(rows, "2026-12", "2026-12-03", "riders");
  assert.equal(s.total, 2);
  assert.equal(s.ahead, 4);
  assert.equal(s.prevTotal, 1);
  assert.equal(s.change, 100);
  assert.equal(s.comparedWith, "Nov 1–3");
  assert.equal(s.average, 2 / 3);
});
