import type { Channel } from "./types";

export function shouldCreateInAppInboxEntry(
  channels: readonly Channel[],
  hasActivePushSubscription: boolean,
): boolean {
  return (
    channels.includes("IN_APP") ||
    (channels.includes("WEB_PUSH") && !hasActivePushSubscription)
  );
}
