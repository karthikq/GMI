export type SmsDeliveryStatus = "accepted" | "failed" | "ambiguous";

export type SmsSendResult = {
  status: SmsDeliveryStatus;
  requestId?: string;
  failure?: "insufficient_balance" | "provider_rejected";
};

type Fast2SmsResponse = {
  return?: unknown;
  request_id?: unknown;
  message?: unknown;
};

export type Fast2SmsConfiguration = {
  apiKey: string;
  route: "dlt";
  senderId: string;
  templateId: number;
};

export function fast2SmsConfiguration(): Fast2SmsConfiguration {
  const apiKey = process.env.FAST2SMS_API_KEY?.trim() ?? "";
  const route = process.env.FAST2SMS_ROUTE?.trim().toLowerCase();
  const senderId = process.env.FAST2SMS_SENDER_ID?.trim().toUpperCase() ?? "";
  const rawTemplateId = process.env.FAST2SMS_TEMPLATE_ID?.trim() ?? "";
  const templateId = Number(rawTemplateId);
  if (
    process.env.SMS_PROVIDER !== "fast2sms"
    || process.env.FAST2SMS_ENABLED !== "true"
    || process.env.SMS_DEFAULT_COUNTRY !== "IN"
    || !process.env.SMS_ALLOWED_COUNTRIES?.split(",").map((country) => country.trim()).includes("IN")
    || !apiKey
    || route !== "dlt"
    || !/^[A-Z]{3,6}$/.test(senderId)
    || !/^\d+$/.test(rawTemplateId)
    || !Number.isSafeInteger(templateId)
    || templateId < 1
  ) {
    throw new Error("Fast2SMS is not configured for DLT delivery.");
  }
  return { apiKey, route, senderId, templateId };
}

export function fast2SmsConfigurationStatus(): "disabled" | "misconfigured" | "configured" {
  if (process.env.FAST2SMS_ENABLED !== "true") return "disabled";
  try {
    fast2SmsConfiguration();
    return "configured";
  } catch {
    return "misconfigured";
  }
}

function messageText(body: Fast2SmsResponse | null): string {
  if (typeof body?.message === "string") return body.message.toLowerCase();
  if (Array.isArray(body?.message)) {
    return body.message.filter((value): value is string => typeof value === "string").join(" ").toLowerCase();
  }
  return "";
}

function rejection(body: Fast2SmsResponse | null): SmsSendResult {
  return {
    status: "failed",
    failure: /insufficient|wallet|balance|funds/.test(messageText(body))
      ? "insufficient_balance"
      : "provider_rejected",
  };
}

export async function sendFast2SmsOtp(
  phoneE164: string,
  otp: string,
  reference: string,
): Promise<SmsSendResult> {
  const config = fast2SmsConfiguration();
  if (!/^\+91[6-9]\d{9}$/.test(phoneE164)) {
    throw new Error("Fast2SMS accepts Indian mobile numbers only.");
  }
  if (!/^\d{6}$/.test(otp)) {
    throw new Error("Fast2SMS OTPs must contain six digits.");
  }

  let response: Response;
  try {
    response = await fetch("https://www.fast2sms.com/dev/bulkV2", {
      method: "POST",
      headers: {
        Authorization: config.apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        sender_id: config.senderId,
        message: config.templateId,
        variables_values: otp,
        route: config.route,
        numbers: phoneE164.slice(3),
        udf1: reference,
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    console.warn("[auth-sms] Fast2SMS request outcome is ambiguous.");
    return { status: "ambiguous" };
  }

  let body: Fast2SmsResponse | null = null;
  try {
    body = await response.json() as Fast2SmsResponse;
  } catch {
    if (response.ok) {
      console.warn("[auth-sms] Fast2SMS returned an unreadable response.");
      return { status: "ambiguous" };
    }
  }

  if (!response.ok || body?.return !== true) {
    console.warn("[auth-sms] Fast2SMS rejected an OTP message.", { status: response.status });
    return rejection(body);
  }
  if (typeof body.request_id !== "string" || !body.request_id.trim()) {
    console.warn("[auth-sms] Fast2SMS accepted an OTP request without a request ID.");
    return { status: "ambiguous" };
  }
  return { status: "accepted", requestId: body.request_id };
}

export async function fetchFast2SmsWalletBalance(): Promise<number> {
  const { apiKey } = fast2SmsConfiguration();
  let response: Response;
  try {
    response = await fetch("https://www.fast2sms.com/dev/wallet", {
      method: "POST",
      headers: { Authorization: apiKey, Accept: "application/json" },
      signal: AbortSignal.timeout(8_000),
      cache: "no-store",
    });
  } catch {
    throw new Error("Fast2SMS wallet status is unavailable.");
  }

  let body: { return?: unknown; wallet?: unknown } | null = null;
  try {
    body = await response.json() as { return?: unknown; wallet?: unknown };
  } catch {
    throw new Error("Fast2SMS wallet status is unavailable.");
  }
  const balance = Number(body?.wallet);
  if (
    !response.ok
    || (body?.return !== true && body?.return !== "true")
    || !Number.isFinite(balance)
    || balance < 0
  ) {
    throw new Error("Fast2SMS wallet status is unavailable.");
  }
  return balance;
}
