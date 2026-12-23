import test from "node:test";
import assert from "node:assert/strict";
import { shouldCreateInAppInboxEntry } from "../src/lib/notifications/deliveryPolicy.ts";

test("in-app channel creates inbox entries regardless of push subscription", () => {
  assert.equal(shouldCreateInAppInboxEntry(["IN_APP"], false), true);
  assert.equal(shouldCreateInAppInboxEntry(["IN_APP", "WEB_PUSH"], true), true);
});

test("push-only notifications fall back to the inbox when push is unavailable", () => {
  assert.equal(shouldCreateInAppInboxEntry(["WEB_PUSH"], false), true);
  assert.equal(shouldCreateInAppInboxEntry(["WEB_PUSH"], true), false);
});
