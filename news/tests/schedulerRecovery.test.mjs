import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { canRetryDelivery, interruptedDeliveryStatus } from "../src/lib/deliveryRecovery.ts";
import { getSchedulerHealth } from "../src/lib/schedulerConfig.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const now = new Date("2026-12-17T00:00:00.000Z");
const retry = (overrides = {}) =>
  canRetryDelivery({
    status: "MISSED",
    retryableStatuses: ["MISSED", "FAILED"],
    attempts: 0,
    maxAttempts: 5,
    subscribed: true,
    suppressed: false,
    alreadySent: false,
    ...overrides,
  });

test("scheduler health distinguishes never-run, active, delayed, stalled and failed", () => {
  assert.equal(getSchedulerHealth(null, now), "Never Run");
  assert.equal(
    getSchedulerHealth({ heartbeatAt: new Date(now.getTime() - 10 * 60_000), runningUntil: new Date(now.getTime() + 10_000) }, now),
    "Running",
  );
  assert.equal(getSchedulerHealth({ heartbeatAt: new Date(now.getTime() - 2 * 60_000) }, now), "Delayed");
  assert.equal(getSchedulerHealth({ heartbeatAt: new Date(now.getTime() - 4 * 60_000) }, now), "Stalled");
  assert.equal(getSchedulerHealth({ heartbeatAt: now, lastRunStatus: "error" }, now), "Failed");
  assert.equal(
    getSchedulerHealth({ heartbeatAt: new Date(now.getTime() - 4 * 60_000), lastRunStatus: "error" }, now),
    "Stalled",
  );
});

test("missed delivery recovery excludes unsubscribed, suppressed, sent and exhausted recipients", () => {
  assert.equal(retry(), true);
  assert.equal(retry({ subscribed: false }), false);
  assert.equal(retry({ suppressed: true }), false);
  assert.equal(retry({ alreadySent: true }), false);
  assert.equal(retry({ attempts: 5 }), false);
  assert.equal(retry({ status: "DELIVERED" }), false);
});

test("the delivery collection enforces one record per edition and recipient", () => {
  const dbSource = readFileSync(path.join(root, "src/lib/db.ts"), "utf8");
  assert.match(dbSource, /letterDeliveries\.createIndex\(\{ editionId: 1, email: 1 \}, \{ unique: true \}\)/);
});

test("expired work is queued only when no provider send started", () => {
  assert.equal(interruptedDeliveryStatus(undefined), "QUEUED");
  assert.equal(interruptedDeliveryStatus(now), "UNKNOWN");
});
