export function canRetryDelivery(input: {
  status: string;
  retryableStatuses: readonly string[];
  attempts: number;
  maxAttempts: number;
  subscribed: boolean;
  suppressed: boolean;
  alreadySent: boolean;
}): boolean {
  return (
    input.retryableStatuses.includes(input.status) &&
    input.attempts < input.maxAttempts &&
    input.subscribed &&
    !input.suppressed &&
    !input.alreadySent
  );
}

export function interruptedDeliveryStatus(sendStartedAt?: Date): "QUEUED" | "UNKNOWN" {
  return sendStartedAt ? "UNKNOWN" : "QUEUED";
}
