import crypto from "node:crypto";

export type PayuHashFields = Record<string, string>;

function sha512(value: string): string {
  return crypto.createHash("sha512").update(value, "utf8").digest("hex");
}

export function payuRequestHash(fields: PayuHashFields, salt: string): string {
  const values = [
    fields.key ?? "",
    fields.txnid ?? "",
    fields.amount ?? "",
    fields.productinfo ?? "",
    fields.firstname ?? "",
    fields.email ?? "",
    ...[1, 2, 3, 4, 5].map((n) => fields[`udf${n}`] ?? ""),
    "",
    "",
    "",
    "",
    "",
    salt,
  ];
  return sha512(values.join("|"));
}

function safeEqualHex(expected: string, actual: string): boolean {
  if (!/^[a-f\d]{128}$/i.test(actual) || !/^[a-f\d]{128}$/i.test(expected)) return false;
  const expectedBuffer = Buffer.from(expected, "hex");
  const actualBuffer = Buffer.from(actual, "hex");
  return expectedBuffer.length === actualBuffer.length &&
    crypto.timingSafeEqual(expectedBuffer, actualBuffer);
}

export function verifyPayuResponseHash(fields: PayuHashFields, salt: string): boolean {
  const reverseFields = [
    fields.status ?? "",
    "",
    "",
    "",
    "",
    "",
    ...[5, 4, 3, 2, 1].map((n) => fields[`udf${n}`] ?? ""),
    fields.email ?? "",
    fields.firstname ?? "",
    fields.productinfo ?? "",
    fields.amount ?? "",
    fields.txnid ?? "",
    fields.key ?? "",
  ];
  const additionalCharges = fields.additional_charges ?? fields.additionalCharges;
  const reverseInput = additionalCharges
    ? [additionalCharges, salt, ...reverseFields].join("|")
    : [salt, ...reverseFields].join("|");
  return safeEqualHex(sha512(reverseInput), fields.hash ?? "");
}
