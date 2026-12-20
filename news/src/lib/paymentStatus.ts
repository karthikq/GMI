export type PaymentStatus = "success" | "pending" | "failed" | "cancelled";

const TERMINAL_STATUSES = new Set<PaymentStatus>(["success", "failed", "cancelled"]);

export function normalizePaymentStatus(value: string): PaymentStatus {
  const status = value.toLowerCase();
  if (status === "success" || status === "failed" || status === "cancelled") return status;
  return "pending";
}

export function isTerminalPaymentStatus(status: PaymentStatus): boolean {
  return TERMINAL_STATUSES.has(status);
}

export function safeInternalPath(value: string | null | undefined): string {
  if (
    !value ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\") ||
    /[\u0000-\u001f\u007f]/.test(value)
  ) {
    return "/";
  }
  try {
    const url = new URL(value, "https://gmi.invalid");
    if (url.origin !== "https://gmi.invalid" || url.pathname === "/payment/status") return "/";
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return "/";
  }
}
