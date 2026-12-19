import test from "node:test";
import assert from "node:assert/strict";
import {
  fast2SmsConfigurationStatus,
  fetchFast2SmsWalletBalance,
  sendFast2SmsOtp,
} from "../src/lib/fast2sms.ts";

const names = [
  "SMS_PROVIDER",
  "SMS_DEFAULT_COUNTRY",
  "SMS_ALLOWED_COUNTRIES",
  "FAST2SMS_ENABLED",
  "FAST2SMS_API_KEY",
  "FAST2SMS_ROUTE",
  "FAST2SMS_SENDER_ID",
  "FAST2SMS_TEMPLATE_ID",
];

async function withFast2Sms(callback) {
  const previous = new Map(names.map((name) => [name, process.env[name]]));
  const originalFetch = globalThis.fetch;
  Object.assign(process.env, {
    SMS_PROVIDER: "fast2sms",
    SMS_DEFAULT_COUNTRY: "IN",
    SMS_ALLOWED_COUNTRIES: "IN",
    FAST2SMS_ENABLED: "true",
    FAST2SMS_API_KEY: "test-api-key",
    FAST2SMS_ROUTE: "dlt",
    FAST2SMS_SENDER_ID: "FSTSMS",
    FAST2SMS_TEMPLATE_ID: "123456",
  });
  try {
    await callback();
  } finally {
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    globalThis.fetch = originalFetch;
  }
}

test("Fast2SMS sends a six-digit OTP through the official DLT endpoint", async () => {
  await withFast2Sms(async () => {
    let request;
    globalThis.fetch = async (url, init) => {
      request = { url: String(url), init };
      return Response.json({ return: true, request_id: "req-123", message: ["accepted"] });
    };

    const result = await sendFast2SmsOtp("+919876543210", "004201", "event-ref");
    assert.deepEqual(result, { status: "accepted", requestId: "req-123" });
    assert.equal(request.url, "https://www.fast2sms.com/dev/bulkV2");
    assert.equal(request.init.method, "POST");
    assert.equal(request.init.headers.Authorization, "test-api-key");
    assert.deepEqual(JSON.parse(request.init.body), {
      sender_id: "FSTSMS",
      message: 123456,
      variables_values: "004201",
      route: "dlt",
      numbers: "9876543210",
      udf1: "event-ref",
    });
  });
});

test("Fast2SMS rejects unsupported international numbers without making a request", async () => {
  await withFast2Sms(async () => {
    let called = false;
    globalThis.fetch = async () => {
      called = true;
      return Response.json({});
    };
    await assert.rejects(sendFast2SmsOtp("+14155552671", "123456", "event-ref"));
    assert.equal(called, false);
  });
});

test("Fast2SMS reports insufficient balance without exposing provider response details", async () => {
  await withFast2Sms(async () => {
    globalThis.fetch = async () => Response.json({
      return: false,
      message: ["Insufficient wallet balance"],
    });
    assert.deepEqual(await sendFast2SmsOtp("+919876543210", "123456", "event-ref"), {
      status: "failed",
      failure: "insufficient_balance",
    });
  });
});

test("Fast2SMS distinguishes a definite rejection from an ambiguous network failure", async () => {
  await withFast2Sms(async () => {
    globalThis.fetch = async () => new Response("{}", { status: 401 });
    assert.deepEqual(await sendFast2SmsOtp("+919876543210", "123456", "event-ref"), {
      status: "failed",
      failure: "provider_rejected",
    });

    globalThis.fetch = async () => {
      throw new Error("network failure");
    };
    assert.deepEqual(await sendFast2SmsOtp("+919876543210", "123456", "event-ref"), {
      status: "ambiguous",
    });
  });
});

test("Fast2SMS configuration fails closed and wallet reporting reads the documented balance", async () => {
  await withFast2Sms(async () => {
    assert.equal(fast2SmsConfigurationStatus(), "configured");
    process.env.FAST2SMS_ROUTE = "quick";
    assert.equal(fast2SmsConfigurationStatus(), "misconfigured");
    await assert.rejects(sendFast2SmsOtp("+919876543210", "123456", "event-ref"));

    process.env.FAST2SMS_ROUTE = "dlt";
    let request;
    globalThis.fetch = async (url, init) => {
      request = { url: String(url), init };
      return Response.json({ return: "true", wallet: "37.50", sms_count: 100 });
    };
    assert.equal(await fetchFast2SmsWalletBalance(), 37.5);
    assert.equal(request.url, "https://www.fast2sms.com/dev/wallet");
    assert.equal(request.init.method, "POST");
    assert.equal(request.init.headers.Authorization, "test-api-key");
  });
});
