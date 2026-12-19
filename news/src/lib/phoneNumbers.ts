import { parsePhoneNumberFromString } from "libphonenumber-js/max";

export function normalizeIndianMobilePhone(value: string): string | null {
  if (value.length > 32) return null;
  const parsed = parsePhoneNumberFromString(value.trim(), "IN");
  if (
    !parsed
    || parsed.country !== "IN"
    || !parsed.isValid()
    || parsed.getType() !== "MOBILE"
  ) {
    return null;
  }
  return parsed.number;
}

export function maskPhoneNumber(phone: string): string {
  return `${phone.slice(0, 3)}${"*".repeat(Math.max(0, phone.length - 7))}${phone.slice(-4)}`;
}
