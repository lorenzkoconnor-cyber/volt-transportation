// Run: npm test   (Node's built-in test runner; Node 22.6+ runs TypeScript directly)
import { test } from "node:test";
import assert from "node:assert/strict";
import { canAccessRoute, canManageEmployee, canViewFinancials, canViewRevenue } from "../src/lib/permissions.ts";

test("managers can't open Payments, Reports or Settings; owners can", () => {
  for (const page of ["payments", "reports", "settings"]) {
    assert.equal(canAccessRoute(`/dashboard/${page}`, "manager"), false, page);
    assert.equal(canAccessRoute(`/dashboard/${page}`, "owner"), true, page);
  }
});

test("managers keep every other page", () => {
  for (const page of ["reservations", "customers", "dispatch", "schedule", "vehicles", "drivers",
    "verifications", "discount-codes", "reviews", "tips", "employees", "messages", "calendar"]) {
    assert.equal(canAccessRoute(`/dashboard/${page}`, "manager"), true, page);
  }
});

test("managers see booking amounts but not company revenue", () => {
  assert.equal(canViewFinancials("manager"), true);
  assert.equal(canViewRevenue("manager"), false);
  assert.equal(canViewRevenue("owner"), true);
  assert.equal(canViewFinancials("office_staff"), false);
});

test("managers manage office staff and drivers only", () => {
  assert.deepEqual(["owner", "manager", "office_staff", "driver"].map((r) => canManageEmployee("manager", r)), [false, false, true, true]);
  assert.deepEqual(["owner", "manager", "office_staff", "driver"].map((r) => canManageEmployee("owner", r)), [true, true, true, true]);
  assert.equal(canManageEmployee("office_staff", "driver"), false);
  assert.equal(canManageEmployee(undefined, "driver"), false);
});
