// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { onlineSeatsLeft } from "../src/lib/online-seats.ts";

test("online booking stops at 8 riders, or the vehicle's size if smaller", () => {
  assert.equal(onlineSeatsLeft(12, 0), 8);
  assert.equal(onlineSeatsLeft(12, 6), 2);
  assert.equal(onlineSeatsLeft(12, 8), 0);
  assert.equal(onlineSeatsLeft(12, 11), 0); // staff filled past 8
  assert.equal(onlineSeatsLeft(2, 1), 1);
});
