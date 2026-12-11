"use client";

import { useEffect, useState } from "react";

const languages = [
  ["hi", "हिन्दी · Hindi"], ["kn", "ಕನ್ನಡ · Kannada"], ["ta", "தமிழ் · Tamil"],
  ["te", "తెలుగు · Telugu"], ["ml", "മലയാളം · Malayalam"], ["mr", "मराठी · Marathi"],
  ["bn", "বাংলা · Bengali"], ["gu", "ગુજરાતી · Gujarati"], ["pa", "ਪੰਜਾਬੀ · Punjabi"],
  ["or", "ଓଡ଼ିଆ · Odia"], ["as", "অসমীয়া · Assamese"],
];

type ServiceStatus = {
  serviceOnline: boolean;
  modelLoaded: boolean;
  device: string;
  model: string;
  pendingJobs: number;
  failedJobs: number;
  completed: number;
  averageDurationMs: number | null;
  coverage: Array<{ _id: string; total: number; published: number }>;
};

export default function TranslationAdminActions() {
  const [articleId, setArticleId] = useState("");
  const [selected, setSelected] = useState<string[]>(["hi"]);
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<ServiceStatus | null>(null);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const response = await fetch("/api/admin/translations", { cache: "no-store" });
        if (!response.ok) throw new Error("Unable to load translation worker status.");
        const payload = (await response.json()) as ServiceStatus;
        if (active) setStatus(payload);
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "Translation worker status unavailable.");
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  async function run() {
    setMessage("Queueing translation...");
    try {
      const response = await fetch("/api/admin/translations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ articleId: articleId.trim(), languages: selected }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Unable to queue translations.");
      setMessage(payload.queued?.length ? `Queued: ${payload.queued.join(", ")}` : "Translations already queued or published.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to queue translations.");
    }
  }

  async function changeJob(action: "retry" | "cancel", jobId: string) {
    try {
      const response = await fetch("/api/admin/translations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, jobId }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to update translation job.");
      setMessage(`Translation job ${action === "retry" ? "retried" : "cancelled"}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to update translation job.");
    }
  }

  return (
    <div className="translation-admin">
      <div className="translation-service-status" aria-live="polite">
        <strong>Local ONNX worker: {status?.serviceOnline ? "Online" : "Offline"}</strong>
        <span>Model: {status?.modelLoaded ? "loaded" : "not loaded"}</span>
        <span>Inference: {status?.device ?? "unknown"}</span>
        <span>Pending {status?.pendingJobs ?? "—"}</span>
        <span>Completed {status?.completed ?? "—"}</span>
        <span>Failed {status?.failedJobs ?? "—"}</span>
        <span>Average {status?.averageDurationMs ? `${Math.round(status.averageDurationMs / 1000)}s` : "—"}</span>
      </div>
      <div className="translation-queue-form">
        <input value={articleId} onChange={(event) => setArticleId(event.target.value)} placeholder="Article ID" aria-label="Article ID" />
        <select
          multiple
          value={selected}
          onChange={(event) => setSelected(Array.from(event.target.selectedOptions, (option) => option.value))}
          aria-label="Target languages"
        >
          {languages.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
        </select>
        <button type="button" className="button" disabled={!articleId.trim() || !selected.length} onClick={() => void run()}>
          Queue selected languages
        </button>
        <button type="button" className="button outline" disabled={!articleId.trim()} onClick={() => {
          setSelected(languages.map(([code]) => code));
          void fetch("/api/admin/translations", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ articleId: articleId.trim(), all: true }),
          }).then(async (response) => {
            const result = await response.json();
            setMessage(response.ok ? `Queued: ${result.queued.join(", ")}` : result.error);
          });
        }}>
          Queue all
        </button>
      </div>
      {message && <p role="status">{message}</p>}
      {status?.coverage?.length ? (
        <div className="translation-coverage">
          <strong>Published coverage</strong>
          {status.coverage.map((item) => (
            <span key={item._id}>{item._id}: {item.published}/{item.total}</span>
          ))}
        </div>
      ) : null}
      <JobActions onAction={changeJob} />
    </div>
  );
}

function JobActions({ onAction }: { onAction: (action: "retry" | "cancel", jobId: string) => Promise<void> }) {
  const [jobs, setJobs] = useState<Array<{ id: string; status: string }>>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    fetch("/api/admin/translations/jobs")
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Unable to load translation jobs.");
        return payload;
      })
      .then((payload) => {
        if (active && Array.isArray(payload?.jobs)) setJobs(payload.jobs);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Unable to load translation jobs.");
      });
    return () => { active = false; };
  }, []);
  if (!jobs.length) return error ? <p role="alert">{error}</p> : null;
  return (
    <>
      {error && <p role="alert">{error}</p>}
      <ul className="translation-job-actions">
        {jobs.map((job) => (
          <li key={job.id}>
            <span>{job.id.slice(-8)} · {job.status}</span>
            {job.status === "failed" && <button type="button" onClick={() => void onAction("retry", job.id)}>Retry</button>}
            {job.status === "pending" && <button type="button" onClick={() => void onAction("cancel", job.id)}>Cancel</button>}
          </li>
        ))}
      </ul>
    </>
  );
}
