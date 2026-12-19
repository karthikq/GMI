import test from "node:test";
import assert from "node:assert/strict";
import { phoneAuthEnabled } from "../src/lib/phoneAuthConfig.ts";

test("phone OTP delivery fails closed while SMS feature flags are disabled", () => {
  const flagNames = [
    "SMS_PROVIDER",
    "FAST2SMS_ENABLED",
    "PHONE_AUTH_ENABLED",
    "PHONE_VERIFICATION_ENABLED",
    "PHONE_REGISTRATION_ENABLED",
    "PHONE_LOGIN_ENABLED",
  ];
  const previous = new Map(flagNames.map((name) => [name, process.env[name]]));
  for (const name of flagNames) process.env[name] = "false";
  try {
    assert.equal(phoneAuthEnabled("payment-phone-verification"), false);
    process.env.SMS_PROVIDER = "fast2sms";
    process.env.FAST2SMS_ENABLED = "true";
    process.env.PHONE_AUTH_ENABLED = "true";
    process.env.PHONE_VERIFICATION_ENABLED = "true";
    assert.equal(phoneAuthEnabled("payment-phone-verification"), true);
    assert.equal(phoneAuthEnabled("phone-login"), false);
    assert.equal(phoneAuthEnabled("phone-registration"), false);
    process.env.PHONE_LOGIN_ENABLED = "true";
    assert.equal(phoneAuthEnabled("phone-login"), true);
    process.env.PHONE_REGISTRATION_ENABLED = "true";
    assert.equal(phoneAuthEnabled("phone-registration"), true);
    assert.equal(phoneAuthEnabled("phone-link"), true);
  } finally {
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});
