"use client";

import { useEffect, useState, useTransition } from "react";
import {
  reconcileDeliveries,
  refreshSchedulerDashboard,
  retryMissedNewsletterDeliveries,
  runSchedulerNow,
} from "@/app/actions";

type SchedulerRun = {
  _id: string;
  trigger: "cron" | "manual" | "reconcile";
  workerId: string;
  startedAt: Date;
  finishedAt?: Date;
  durationMs?: number;
  plannedEditions: number;
  queued: number;
  claimed: number;
  sent: number;
  failed: number;
  skipped: number;
  missedMarked: number;
  errors: string[];
};

function fmt(iso?: Date | string | null) {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    timeZone: "Asia/Kolkata",
  }).format(typeof iso === "string" ? new Date(iso) : iso);
}

// Scheduler & Logs tab: heartbeat, queue depth, run history, run-now and
// reconcile — both buttons call the same durable tick as the cron trigger.
export default function SchedulerPanel({
  status,
  missed: initialMissed,
}: {
  status: {
    state: {
      heartbeatAt?: Date;
      lastRunStartedAt?: Date;
      lastRunFinishedAt?: Date;
      lastRunStatus?: "ok" | "error";
    } | null;
    queue: Record<string, number>;
    overdue: number;
    runs: SchedulerRun[];
    lastWebhookAt: string | null;
    alive: boolean;
    health: string;
    lastSuccessfulHeartbeatAt: Date | null;
    nextExpectedAt: Date | null;
    intervalMinutes: number;
    graceMinutes: number;
  };
  missed: {
    rows: {
      deliveryId: string;
      email: string;
      templateId: string;
      subject: string;
      editionDate: string;
      scheduledAt: Date;
      attempts: number;
      reason: string;
    }[];
    truncated: boolean;
  };
}) {
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [currentStatus, setCurrentStatus] = useState(status);
  const [missed, setMissed] = useState(initialMissed);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const refreshDashboard = async () => {
    const result = await refreshSchedulerDashboard();
    if ("error" in result) {
      setError(result.error ?? "Scheduler status could not be refreshed.");
      return;
    }
    setCurrentStatus(result.status);
    setMissed(result.missed);
  };

  useEffect(() => {
    const refresh = async () => {
      const result = await refreshSchedulerDashboard();
      if ("error" in result) {
        setError(result.error ?? "Scheduler status could not be refreshed.");
        return;
      }
      setCurrentStatus(result.status);
      setMissed(result.missed);
    };
    const timer = setInterval(() => {
      refresh().catch(() => setError("Scheduler status could not be refreshed."));
    }, 30_000);
    return () => clearInterval(timer);
  }, []);

  const runNow = () =>
    startTransition(async () => {
      setError(null);
      setMessage(null);
      try {
        const result = await runSchedulerNow();
        if ("error" in result) setError(result.error);
        else setMessage(`Done — ${result.sent} sent, ${result.failed} failed, ${result.queued} queued, ${result.missedMarked} marked missed.`);
        await refreshDashboard();
      } catch {
        setError("The scheduler run could not be completed.");
      }
    });

  const reconcile = () =>
    startTransition(async () => {
      setError(null);
      setMessage(null);
      try {
        const result = await reconcileDeliveries();
        if ("error" in result) setError(result.error);
        else setMessage(`Reconciled — ${result.created} expected deliveries verified.`);
        await refreshDashboard();
      } catch {
        setError("Delivery reconciliation could not be completed.");
      }
    });

  const retrySelected = () =>
    startTransition(async () => {
      setError(null);
      setMessage(null);
      try {
        const result = await retryMissedNewsletterDeliveries({ deliveryIds: [...selectedIds] });
        if ("error" in result) setError(result.error);
        else {
          setMessage(`${result.queued} missed delivery${result.queued === 1 ? "" : "ies"} queued for retry.`);
          setSelectedIds(new Set());
          await refreshDashboard();
        }
      } catch {
        setError("Selected missed deliveries could not be queued.");
      }
    });

  const queue = currentStatus.queue;
  const latestRun = currentStatus.runs[0];
  const healthClass = currentStatus.health.toLowerCase().replace(/\s+/g, "-");
  const healthMessage =
    currentStatus.health === "Stalled"
      ? "No scheduler heartbeat arrived before the configured threshold. Check Hostinger job history, the frontend domain, and CRON_SECRET."
      : currentStatus.health === "Delayed"
        ? "The latest heartbeat is late. Confirm the external cron schedule matches SCHEDULER_INTERVAL_MINUTES."
        : currentStatus.health === "Failed"
          ? latestRun?.errors[0] ?? "The latest scheduler execution failed. Review its run log and delivery failures."
          : currentStatus.health === "Never Run"
            ? "No scheduler run is recorded. Configure the Hostinger delivery job and verify CRON_SECRET."
            : null;
  const qrow = (label: string, count?: number) => (
    <div>
      <dt>{label}</dt>
      <dd>{count ?? 0}</dd>
    </div>
  );

  return (
    <div>
      <dl className="profile-stats nc-stats">
        <div>
          <dt>Scheduler</dt>
          <dd>
            <span className={`nc-status nc-health-${healthClass}`}>
              {currentStatus.health}
            </span>
          </dd>
        </div>
        <div>
          <dt>Last successful heartbeat</dt>
          <dd><span className="nc-val">{fmt(currentStatus.lastSuccessfulHeartbeatAt)}</span></dd>
        </div>
        <div>
          <dt>Last execution</dt>
          <dd><span className="nc-val">{fmt(currentStatus.state?.lastRunFinishedAt ?? currentStatus.state?.lastRunStartedAt)}</span></dd>
        </div>
        <div>
          <dt>Next expected</dt>
          <dd><span className="nc-val">{fmt(currentStatus.nextExpectedAt)}</span></dd>
        </div>
        <div>
          <dt>Cron interval</dt>
          <dd><span className="nc-val">{currentStatus.intervalMinutes} min (grace {currentStatus.graceMinutes} min)</span></dd>
        </div>
        <div>
          <dt>Last duration</dt>
          <dd><span className="nc-val">{latestRun?.durationMs == null ? "—" : `${(latestRun.durationMs / 1000).toFixed(1)} sec`}</span></dd>
        </div>
        <div>
          <dt>Trigger</dt>
          <dd>
            <span className="nc-val">
              {latestRun?.trigger === "manual" ? "Manual" : latestRun?.trigger === "cron" ? "External Cron" : latestRun?.trigger ?? "—"}
            </span>
          </dd>
        </div>
        <div>
          <dt>Last webhook</dt>
          <dd><span className="nc-val">{fmt(currentStatus.lastWebhookAt)}</span></dd>
        </div>
      </dl>

      <dl className="profile-stats nc-stats">
        {qrow("Processed", latestRun?.claimed)}
        {qrow("Sent", latestRun?.sent)}
        {qrow("Skipped", latestRun?.skipped)}
        {qrow("Failed (last run)", latestRun?.failed)}
        {qrow("Scheduled", queue.SCHEDULED)}
        {qrow("Queued", queue.QUEUED)}
        {qrow("Processing", queue.PROCESSING)}
        {qrow("Overdue", currentStatus.overdue)}
        {qrow("Missed", queue.MISSED)}
        {qrow("Delivered", queue.DELIVERED)}
        {qrow("Failed", queue.FAILED)}
      </dl>
      {healthMessage && <p className="form-note error" role="status">{healthMessage}</p>}

      <div className="cat-actions" style={{ margin: "14px 0 24px" }}>
        <button type="button" className="button" onClick={runNow} disabled={pending}>
          {pending ? "Running…" : "Run scheduler now"}
        </button>
        <button type="button" className="button outline" onClick={reconcile} disabled={pending}>
          {pending ? "Working…" : "Reconcile deliveries"}
        </button>
      </div>
      {error && (
        <p className="form-note error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="form-note ok" role="status">
          {message}
        </p>
      )}
      <section className="section-block">
        <div className="section-head">
          <h2>Recover missed deliveries</h2>
          <span className="side-note">Preview only — nothing is sent until you select and retry.</span>
        </div>
        <p className="side-note">
          Eligible recipients are currently subscribed, not suppressed, and have not already been delivered this edition.
        </p>
        <div className="subs-table-wrap">
          <table className="subs-table">
            <thead>
              <tr>
                <th>Select</th>
                <th>Recipient</th>
                <th>Edition</th>
                <th>Scheduled (IST)</th>
                <th>Attempts</th>
              </tr>
            </thead>
            <tbody>
              {missed.rows.map((row) => (
                <tr key={row.deliveryId}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`Select missed newsletter for ${row.email}`}
                      checked={selectedIds.has(row.deliveryId)}
                      onChange={(event) =>
                        setSelectedIds((previous) => {
                          const next = new Set(previous);
                          if (event.target.checked) next.add(row.deliveryId);
                          else next.delete(row.deliveryId);
                          return next;
                        })
                      }
                    />
                  </td>
                  <td className="subs-mail">{row.email}</td>
                  <td>{row.subject}<small className="nc-reason">{row.reason}</small></td>
                  <td>{fmt(row.scheduledAt)}</td>
                  <td>{row.attempts}</td>
                </tr>
              ))}
              {!missed.rows.length && (
                <tr>
                  <td colSpan={5}>No currently recoverable missed deliveries.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {missed.truncated && <p className="side-note">Showing the earliest 200 eligible deliveries. Retry these before previewing the next batch.</p>}
        <button type="button" className="button" onClick={retrySelected} disabled={pending || !selectedIds.size}>
          {pending ? "Queueing…" : `Retry selected (${selectedIds.size})`}
        </button>
      </section>
      <section className="section-block">
        <div className="section-head">
          <h2>Recent runs</h2>
        </div>
        <div className="subs-table-wrap">
          <table className="subs-table">
            <thead>
              <tr>
                <th>Started</th>
                <th>Trigger</th>
                <th>Worker</th>
                <th>Planned</th>
                <th>Claimed</th>
                <th>Sent</th>
                <th>Failed</th>
                <th>Missed</th>
                <th>Errors</th>
              </tr>
            </thead>
            <tbody>
              {currentStatus.runs.map((run) => (
                <tr key={String(run._id)}>
                  <td>{fmt(run.startedAt)}</td>
                  <td>{run.trigger}</td>
                  <td className="nc-reason">{run.workerId}</td>
                  <td>{run.plannedEditions}</td>
                  <td>{run.claimed}</td>
                  <td>{run.sent}</td>
                  <td>{run.failed}</td>
                  <td>{run.missedMarked}</td>
                  <td className="nc-reason">{run.errors.slice(0, 2).join(" · ") || "—"}</td>
                </tr>
              ))}
              {!currentStatus.runs.length && (
                <tr>
                  <td colSpan={9}>No runs recorded — the cron trigger has not fired yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
