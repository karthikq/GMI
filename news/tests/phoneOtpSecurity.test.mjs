import test from "node:test";
import assert from "node:assert/strict";
import { ObjectId } from "mongodb";
import {
  createPhoneOtpDigest,
  isPhoneChallengeVerifiable,
  verifyPhoneOtpDigest,
} from "../src/lib/phoneOtpSecurity.ts";

test("OTP digests bind the code to its phone, purpose and account", () => {
  const userId = new ObjectId("65b79b4dd6d8b8b2a1c9a002");
  const digest = createPhoneOtpDigest(
    "a-long-test-secret-that-is-never-used-in-production",
    "challenge",
    "+919876543210",
    "phone-login",
    userId,
    "004201",
  );
  const valid = (...args) => verifyPhoneOtpDigest(
    "a-long-test-secret-that-is-never-used-in-production",
    "challenge",
    "+919876543210",
    "phone-login",
    userId,
    ...args,
  );
  assert.equal(valid("004201", digest), true);
  assert.equal(valid("004202", digest), false);
  assert.equal(
    verifyPhoneOtpDigest(
      "a-long-test-secret-that-is-never-used-in-production",
      "challenge",
      "+919876543210",
      "phone-registration",
      userId,
      "004201",
      digest,
    ),
    false,
  );
});

test("expired, consumed, exhausted and failed-delivery challenges cannot be verified", () => {
  const now = new Date("2026-12-19T12:00:00Z");
  const active = {
    expiresAt: new Date("2026-12-19T12:05:00Z"),
    consumedAt: null,
    attemptCount: 0,
    deliveryStatus: "accepted",
  };
  assert.equal(isPhoneChallengeVerifiable(active, now, 5), true);
  assert.equal(
    isPhoneChallengeVerifiable({ ...active, expiresAt: new Date(now.getTime()) }, now, 5),
    false,
  );
  assert.equal(
    isPhoneChallengeVerifiable({ ...active, consumedAt: now }, now, 5),
    false,
  );
  assert.equal(
    isPhoneChallengeVerifiable({ ...active, attemptCount: 5 }, now, 5),
    false,
  );
  assert.equal(
    isPhoneChallengeVerifiable({ ...active, deliveryStatus: "failed" }, now, 5),
    false,
  );
});
