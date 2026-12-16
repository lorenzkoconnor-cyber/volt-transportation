import test from "node:test";
import assert from "node:assert/strict";
import { boosterFeeCents, clampBoosters, withBoosterNote, withoutBoosterNote } from "../src/lib/booster.ts";
import { hideContactDetails, ridersForDriver, HIDDEN_CONTACT } from "../src/lib/driver-privacy.ts";

test("boosters: one per child, never more than 2, whole numbers only", () => {
  assert.equal(clampBoosters(2, 3), 2);
  assert.equal(clampBoosters(5, 5), 2);
  assert.equal(clampBoosters(2, 1), 1);
  assert.equal(clampBoosters(1, 0), 0);
  assert.equal(clampBoosters(-1, 2), 0);
  assert.equal(clampBoosters("1.9", 2), 1);
  assert.equal(clampBoosters(undefined, 2), 0);
  assert.equal(boosterFeeCents(2), 3000);
});

test("booster note: first line, never duplicated, removed when not needed", () => {
  const one = withBoosterNote("Meet at door 3", 1);
  assert.equal(one, "CHILD BOOSTER SEAT NEEDED × 1\nMeet at door 3");
  assert.equal(withBoosterNote(one, 1), one);
  assert.equal(withBoosterNote(one, 2), "CHILD BOOSTER SEAT NEEDED × 2\nMeet at door 3");
  assert.equal(withBoosterNote(one, 0), "Meet at door 3");
  assert.equal(withBoosterNote(null, 1), "CHILD BOOSTER SEAT NEEDED × 1");
  assert.equal(withoutBoosterNote(withBoosterNote("", 2)), "");
});

test("drivers: phone numbers and emails are hidden in typed text", () => {
  for (const t of ["706-555-0123", "(706) 555-0123", "7065550123", "+1 706.555.0123", "1-706-555-0123", "jo.smith+x@mail.example.com"]) {
    assert.equal(hideContactDetails(`Call ${t} please`), `Call ${HIDDEN_CONTACT} please`, t);
  }
  const fine = "Door S3, DL 1234 lands 8:05 PM, confirmation VOLT-ABC234, 2 bags, 31909";
  assert.equal(hideContactDetails(fine), fine);
});

test("drivers: riders keep names, addresses and requests", () => {
  const [r] = ridersForDriver([{
    name: "Sam Smith", doorAddress: "Pickup: 12 Elm St", canText: true,
    notes: "CHILD BOOSTER SEAT NEEDED × 1\nText 706 555 0123", messages: [{ body: "I'm at 706-555-0123" }],
  }]);
  assert.equal(r.name, "Sam Smith");
  assert.equal(r.doorAddress, "Pickup: 12 Elm St");
  assert.equal(r.canText, false);
  assert.ok(r.notes.startsWith("CHILD BOOSTER SEAT NEEDED × 1"));
  assert.ok(!/555/.test(r.notes + r.messages[0].body));
});
