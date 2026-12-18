import { test } from "node:test";
import assert from "node:assert/strict";
import { missingGuests } from "../src/lib/party.ts";
import { isGuestName } from "../src/lib/guest-name.ts";

const lead = (x = {}) => ({ name: "Pat Example", is_primary: true, is_boarded: false, is_no_show: false, return_is_boarded: false, return_is_no_show: false, ...x });

test("everyone booked gets a line, named or not", () => {
  const r = { id: "r1", adults: 2, children: 1, reservation_passengers: [lead()] };
  const g = missingGuests(r);
  assert.deepEqual(g.map((x) => x.name), ["Guest of Pat Example (1)", "Guest of Pat Example (2)"]);
  assert.equal(missingGuests({ ...r, children: 0 })[0].name, "Guest of Pat Example");
  assert.equal(missingGuests({ ...r, adults: 1, children: 0 }).length, 0);
  assert.equal(missingGuests({ ...r, reservation_passengers: [lead(), { name: "A" }, { name: "B" }, { name: "C" }] }).length, 0);
  assert.ok(g.every((x) => isGuestName(x.name)) && !isGuestName("Pat Example"));
});

test("guest ids are stable valid uuids, so two phones can't add a guest twice", () => {
  const r = { id: "r1", adults: 3, children: 0, reservation_passengers: [lead()] };
  const ids = missingGuests(r).map((x) => x.id);
  assert.deepEqual(ids, missingGuests(r).map((x) => x.id));
  assert.equal(new Set(ids).size, 2);
  for (const id of ids) assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
});

test("unsaved guests follow the lead's check-in", () => {
  const g = missingGuests({ id: "r1", adults: 2, children: 0, reservation_passengers: [lead({ is_boarded: true })] })[0];
  assert.equal(g.is_boarded, true);
  assert.equal(g.return_is_boarded, false);
});
