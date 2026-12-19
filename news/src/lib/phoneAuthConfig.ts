export type PhoneAuthPurpose =
  | "phone-registration"
  | "phone-login"
  | "phone-link"
  | "phone-change"
  | "payment-phone-verification";

export class PhoneAuthError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "PhoneAuthError";
    this.status = status;
  }
}

export function phoneAuthEnabled(purpose: PhoneAuthPurpose): boolean {
  if (
    process.env.SMS_PROVIDER !== "fast2sms"
    || process.env.FAST2SMS_ENABLED !== "true"
    || process.env.PHONE_AUTH_ENABLED !== "true"
    || process.env.PHONE_VERIFICATION_ENABLED !== "true"
  ) {
    return false;
  }
  if (purpose === "phone-registration") return process.env.PHONE_REGISTRATION_ENABLED === "true";
  if (purpose === "phone-login") return process.env.PHONE_LOGIN_ENABLED === "true";
  return true;
}
