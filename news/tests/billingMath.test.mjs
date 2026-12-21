import test from "node:test";
import assert from "node:assert/strict";
import { billingPeriodEnd, inclusiveGst } from "../src/lib/billingMath.ts";

test("splits GST-inclusive billing totals into taxable value and equal central/state tax", () => {
  assert.deepEqual(inclusiveGst(199), {
    baseAmount: 168.64,
    cgstAmount: 15.18,
    sgstAmount: 15.18,
  });
  assert.deepEqual(inclusiveGst(99), {
    baseAmount: 83.9,
    cgstAmount: 7.55,
    sgstAmount: 7.55,
  });
});

test("billing periods clamp month-end renewals to the last day of the next month", () => {
  assert.equal(
    billingPeriodEnd(new Date("2026-01-31T12:00:00Z")).toISOString(),
    "2026-02-28T12:00:00.000Z",
  );
  assert.equal(
    billingPeriodEnd(new Date("2024-01-31T12:00:00Z")).toISOString(),
    "2024-02-29T12:00:00.000Z",
  );
});
