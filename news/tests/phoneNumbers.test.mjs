import test from "node:test";
import assert from "node:assert/strict";
import { maskPhoneNumber, normalizeIndianMobilePhone } from "../src/lib/phoneNumbers.ts";

test("Indian mobile numbers normalize to E.164 and hide all but the last four digits", () => {
  const phone = normalizeIndianMobilePhone("98765 43210");
  assert.equal(phone, "+919876543210");
  assert.equal(maskPhoneNumber(phone), "+91******3210");
});

test("phone normalization rejects non-Indian and non-mobile numbers", () => {
  assert.equal(normalizeIndianMobilePhone("+14155552671"), null);
  assert.equal(normalizeIndianMobilePhone("+447700900123"), null);
  assert.equal(normalizeIndianMobilePhone("01123456789"), null);
  assert.equal(normalizeIndianMobilePhone("not a number"), null);
});
