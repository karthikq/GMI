import test from "node:test";
import assert from "node:assert/strict";
import { payuRequestHash, verifyPayuResponseHash } from "../src/lib/payuHash.ts";

const requestFields = {
  key: "YOUR_KEY",
  txnid: "txn_123456",
  amount: "10.00",
  productinfo: "iPhone",
  firstname: "Aarav",
  email: "aarav@example.com",
};

test("PayU request hash preserves the empty UDF and reserved placeholders", () => {
  assert.equal(
    payuRequestHash(requestFields, "YOUR_SALT"),
    "826c422d5afb5a1fce41548fba6c180123f16ec6eed6d8c71372520d679b877224c39f57fca73c0b3eab2951e724f5c29efc7a6353162d1bd7a5ded414288d67",
  );
});

test("PayU reverse hash accepts standard and additional-charge response variants", () => {
  const standard = {
    ...requestFields,
    status: "success",
    hash: "df7a6c5f7a47a7aefeae67fe6d21585618fdf0ff674e765065f6a217860eb5b79a1c3407c8d8147f0f41e9423121ddab09f18ab6d4286339dfda95cfaf6d80d4",
  };
  assert.equal(verifyPayuResponseHash(standard, "YOUR_SALT"), true);
  assert.equal(verifyPayuResponseHash({ ...standard, amount: "11.00" }, "YOUR_SALT"), false);
  assert.equal(verifyPayuResponseHash({ ...standard, hash: "abcd" }, "YOUR_SALT"), false);

  const withAdditionalCharges = {
    ...requestFields,
    status: "success",
    additional_charges: "1.00",
    hash: "bd31868a9400f7d239e2fce870137cf77bd57b80d773b123ba5b400c8568ec5f88d0e2cec3f9ba9a3b6f2199e96b64cfa592d026e0b6ac2da162e791fcc6e9c6",
  };
  assert.equal(verifyPayuResponseHash(withAdditionalCharges, "YOUR_SALT"), true);
});
