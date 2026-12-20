import test from "node:test";
import assert from "node:assert/strict";
import {
  isTerminalPaymentStatus,
  normalizePaymentStatus,
  safeInternalPath,
} from "../src/lib/paymentStatus.ts";

test("success, failed and cancelled are terminal but pending is not", () => {
  assert.equal(normalizePaymentStatus("success"), "success");
  assert.equal(normalizePaymentStatus("pending"), "pending");
  assert.equal(normalizePaymentStatus("failed"), "failed");
  assert.equal(normalizePaymentStatus("cancelled"), "cancelled");
  assert.equal(normalizePaymentStatus("unexpected"), "pending");
  assert.equal(isTerminalPaymentStatus("success"), true);
  assert.equal(isTerminalPaymentStatus("pending"), false);
  assert.equal(isTerminalPaymentStatus("failed"), true);
  assert.equal(isTerminalPaymentStatus("cancelled"), true);
});

test("continue-reading destinations are restricted to safe internal paths", () => {
  assert.equal(safeInternalPath("/article/a-story?from=checkout"), "/article/a-story?from=checkout");
  assert.equal(safeInternalPath("https://example.com"), "/");
  assert.equal(safeInternalPath("//example.com"), "/");
  assert.equal(safeInternalPath("/\\example.com"), "/");
  assert.equal(safeInternalPath("/payment/status?subscription_id=loop"), "/");
});
