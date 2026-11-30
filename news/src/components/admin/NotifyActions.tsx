"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Msg = { kind: "ok" | "err"; text: string } | null;

async function post(url: string, body?: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

// Per-row campaign actions: send / schedule / cancel / retry / duplicate / approve.
export default function NotifyActions({ id, status, name }: { id: string; status: string; name: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<"send" | "cancel" | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [schedAt, setSchedAt] = useState("");

  async function act(action: string, body?: unknown) {
    setBusy(true);
    setMsg(null);
    try {
      await post(`/api/admin/notifications/campaigns/${id}/${action}`, body);
      setMsg({ kind: "ok", text: `${action} done` });
      setConfirm(null);
      router.refresh();
    } catch (e) {
      setMsg({ kind: "err", text: e instanceof Error ? e.message : "Failed" });
    } finally {
      setBusy(false);
    }
  }

  const canEditSend = ["DRAFT", "PENDING_APPROVAL"].includes(status);
  return (
    <div className="nc-actions">
      {status === "PENDING_APPROVAL" && (
        <button className="button small" disabled={busy} onClick={() => act("approve")}>Approve</button>
      )}
      {status === "DRAFT" && (
        <button className="button small" disabled={busy} onClick={() => setConfirm("send")}>Send</button>
      )}
      {(status === "SCHEDULED" || status === "QUEUED") && (
        <button className="button small ghost" disabled={busy} onClick={() => setConfirm("cancel")}>Cancel</button>
      )}
      {(status === "FAILED" || status === "PARTIAL_FAILURE") && (
        <button className="button small ghost" disabled={busy} onClick={() => act("retry")}>Retry</button>
      )}
      {canEditSend && (
        <span className="nc-sched-inline">
          <input
            type="datetime-local"
            value={schedAt}
            onChange={(e) => setSchedAt(e.target.value)}
            aria-label="Schedule for"
          />
          <button
            className="button small ghost"
            disabled={busy || !schedAt}
            onClick={() => act("schedule", { sendAt: new Date(schedAt).toISOString() })}
          >
            Schedule
          </button>
        </span>
      )}
      <button className="button small ghost" disabled={busy} onClick={() => act("duplicate")}>Duplicate</button>
      {msg && <small className={msg.kind === "err" ? "err" : "ok"}>{msg.text}</small>}

      {confirm && (
        <div className="nc-confirm" role="dialog" aria-label={`Confirm ${confirm}`}>
          <p>
            {confirm === "send"
              ? `Send “${name}” now? This queues in-app and browser notifications for the campaign audience.`
              : `Cancel “${name}”? Queued deliveries will be skipped.`}
          </p>
          <div>
            <button className="button small" disabled={busy} onClick={() => act(confirm)}>
              {confirm === "send" ? "Send now" : "Cancel campaign"}
            </button>
            <button className="button small ghost" disabled={busy} onClick={() => setConfirm(null)}>Back</button>
          </div>
        </div>
      )}
    </div>
  );
}

export function RuleToggle({ id, enabled }: { id: string; enabled: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      className={`button small${enabled ? "" : " ghost"}`}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const res = await fetch(`/api/admin/notifications/rules/${id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ enabled: !enabled }),
          });
          if (res.ok) router.refresh();
        } finally {
          setBusy(false);
        }
      }}
    >
      {enabled ? "Enabled" : "Off"}
    </button>
  );
}

export function SubscriberActions({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="button small ghost"
      disabled={busy}
      onClick={async () => {
        if (!window.confirm("Deactivate this subscription? The device will stop receiving push.")) return;
        setBusy(true);
        try {
          const res = await post(`/api/admin/notifications/subscribers/${id}/deactivate`);
          if (res) router.refresh();
        } finally {
          setBusy(false);
        }
      }}
    >
      Deactivate
    </button>
  );
}

export function TestSend() {
  const [title, setTitle] = useState("Test notification");
  const [body, setBody] = useState("This is a test from the Notification centre — only your subscribed devices received it.");
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="nc-test"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setMsg(null);
        try {
          await post("/api/admin/notifications/test", {
            name: `Test · ${new Date().toISOString()}`,
            type: "SYSTEM",
            priority: "NORMAL",
            content: { title, body, url: "/" },
            audience: { kind: "test" },
            channels: ["IN_APP", "WEB_PUSH"],
          });
          setMsg({ kind: "ok", text: "Test sent to your subscribed devices." });
        } catch (e2) {
          setMsg({ kind: "err", text: e2 instanceof Error ? e2.message : "Failed" });
        } finally {
          setBusy(false);
        }
      }}
    >
      <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} aria-label="Test title" required />
      <input value={body} onChange={(e) => setBody(e.target.value)} maxLength={320} aria-label="Test body" required />
      <button className="button small" disabled={busy}>{busy ? "Sending…" : "Send to my devices"}</button>
      {msg && <small className={msg.kind === "err" ? "err" : "ok"}>{msg.text}</small>}
    </form>
  );
}

export function SettingsForm({ initial }: { initial: { retentionDays: number; pushDailyLimit: number } }) {
  const router = useRouter();
  const [retention, setRetention] = useState(String(initial.retentionDays));
  const [limit, setLimit] = useState(String(initial.pushDailyLimit));
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="nc-settings"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setMsg(null);
        try {
          const res = await fetch("/api/admin/notifications/settings", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ retentionDays: Number(retention), pushDailyLimit: Number(limit) }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || `Failed (${res.status})`);
          setMsg({ kind: "ok", text: "Settings saved." });
          router.refresh();
        } catch (e2) {
          setMsg({ kind: "err", text: e2 instanceof Error ? e2.message : "Failed" });
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        <span>Retention (days)</span>
        <input type="number" min={7} max={730} value={retention} onChange={(e) => setRetention(e.target.value)} />
        <small>In-app inbox rows and delivery logs older than this are pruned by the scheduler.</small>
      </label>
      <label>
        <span>Default daily push cap</span>
        <input type="number" min={0} max={50} value={limit} onChange={(e) => setLimit(e.target.value)} />
        <small>Ordinary pushes per reader per day. Breaking/urgent and account notices bypass it.</small>
      </label>
      <button className="button small" disabled={busy}>{busy ? "Saving…" : "Save settings"}</button>
      {msg && <small className={msg.kind === "err" ? "err" : "ok"}>{msg.text}</small>}
    </form>
  );
}
