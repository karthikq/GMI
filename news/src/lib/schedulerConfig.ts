function positiveInteger(value: string | undefined, fallback: number, maximum: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, maximum) : fallback;
}

export const SCHEDULER_INTERVAL_MINUTES = positiveInteger(process.env.SCHEDULER_INTERVAL_MINUTES, 1, 1440);
export const SCHEDULER_GRACE_MINUTES = positiveInteger(process.env.SCHEDULER_GRACE_MINUTES, 2, 1440);
export const SCHEDULER_STALLED_AFTER_MS =
  (SCHEDULER_INTERVAL_MINUTES + SCHEDULER_GRACE_MINUTES) * 60_000;

export type SchedulerHealthState = {
  heartbeatAt?: Date | null;
  runningUntil?: Date | null;
  lastRunStartedAt?: Date | null;
  lastRunFinishedAt?: Date | null;
  lastRunStatus?: "ok" | "error" | null;
};

export type SchedulerHealth = "Healthy" | "Running" | "Delayed" | "Stalled" | "Failed" | "Never Run";

export function getSchedulerHealth(state: SchedulerHealthState | null, now = new Date()): SchedulerHealth {
  if (!state?.lastRunStartedAt && !state?.heartbeatAt) return "Never Run";
  if (state.runningUntil && state.runningUntil.getTime() > now.getTime()) return "Running";
  const heartbeat = (state.heartbeatAt ?? state.lastRunStartedAt)?.getTime();
  if (heartbeat === undefined) return "Never Run";
  const age = now.getTime() - heartbeat;
  if (age > SCHEDULER_STALLED_AFTER_MS) return "Stalled";
  if (state.lastRunStatus === "error") return "Failed";
  if (age <= SCHEDULER_INTERVAL_MINUTES * 60_000) return "Healthy";
  return "Delayed";
}
