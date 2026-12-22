"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { BeatConfig } from "@/lib/authorBeats";

type ReadershipDay = { date: string; readers: number };
type WorkflowItem = {
  id: string;
  slug: string;
  title: string;
  section: string;
  status: "draft" | "pending" | "changes_requested" | "published" | string;
  updatedAt?: string | null;
  publishedAt?: string | null;
  reviewNote?: string;
};
type DashboardData = { readership: ReadershipDay[]; workflow: WorkflowItem[] };
type QueueFilter = "all" | "draft" | "pending" | "changes_requested" | "published";

const FILTERS: { id: QueueFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "draft", label: "Drafts" },
  { id: "pending", label: "Pending" },
  { id: "changes_requested", label: "Changes requested" },
  { id: "published", label: "Published" },
];

const WIDGETS: { key: keyof BeatConfig; label: string }[] = [
  { key: "showEquitiesWatch", label: "Equities Watch" },
  { key: "showPolicyTracker", label: "Editorial Rigor & Policy Tracker" },
  { key: "showSeriesHub", label: "Series Hub" },
  { key: "showCityDesks", label: "Active City Desks" },
];

const statusLabel = (status: string) =>
  status === "pending" ? "Pending" :
    status === "changes_requested" ? "Changes requested" :
      status === "published" ? "Published" :
        status === "draft" ? "Draft" : status;

function ReadershipChart({ days }: { days: ReadershipDay[] }) {
  const max = Math.max(1, ...days.map((day) => day.readers));
  const points = days.map((day, index) => ({
    ...day,
    x: days.length < 2 ? 250 : 12 + (index / (days.length - 1)) * 476,
    y: 116 - (day.readers / max) * 96,
  }));
  const path = points.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`).join(" ");
  const total = days.reduce((sum, day) => sum + day.readers, 0);

  return (
    <section className="au-dashboard-panel au-pulse">
      <div className="au-panel-heading">
        <div>
          <p className="au-eyebrow">Audience</p>
          <h2>7-day readership pulse</h2>
        </div>
        <strong className="au-pulse-total">{total.toLocaleString("en-IN")} <span>readers</span></strong>
      </div>
      {days.length ? (
        <figure>
          <svg viewBox="0 0 500 150" role="img" aria-label={`Daily readership for the last seven days. ${days.map((day) => `${day.date}: ${day.readers}`).join("; ")}`}>
            <path d="M 12 126 H 488" className="au-chart-axis" />
            <path d={path} className="au-chart-line" />
            {points.map((point) => (
              <circle key={point.date} cx={point.x} cy={point.y} r="4" className="au-chart-point">
                <title>{point.date}: {point.readers} readers</title>
              </circle>
            ))}
          </svg>
          <figcaption>
            {days.map((day) => (
              <span key={day.date} title={`${day.readers.toLocaleString("en-IN")} readers`}>
                {new Intl.DateTimeFormat("en-IN", { weekday: "short", timeZone: "UTC" }).format(new Date(`${day.date}T12:00:00Z`))}
              </span>
            ))}
          </figcaption>
        </figure>
      ) : <p className="au-dashboard-muted">No readership data for this period.</p>}
    </section>
  );
}

export default function AuthorDashboard({
  slug,
  initialBeatConfig,
}: {
  slug: string;
  initialBeatConfig: BeatConfig;
}) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loadError, setLoadError] = useState("");
  const [filter, setFilter] = useState<QueueFilter>("all");
  const [beatConfig, setBeatConfig] = useState(initialBeatConfig);
  const [saving, setSaving] = useState<keyof BeatConfig | null>(null);
  const [settingsError, setSettingsError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/authors/${encodeURIComponent(slug)}/dashboard`, {
      credentials: "same-origin",
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const body = await response.json() as DashboardData & { error?: string };
        if (!response.ok) throw new Error(body.error ?? "Couldn't load your dashboard.");
        setData(body);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLoadError(error instanceof Error ? error.message : "Couldn't load your dashboard.");
      });
    return () => controller.abort();
  }, [slug]);

  const visibleWorkflow = useMemo(
    () => (data?.workflow ?? []).filter((item) => filter === "all" || item.status === filter),
    [data, filter],
  );

  async function toggleWidget(key: keyof BeatConfig, checked: boolean) {
    const previous = beatConfig;
    const next = { ...previous, [key]: checked };
    setBeatConfig(next);
    setSaving(key);
    setSettingsError("");
    try {
      const response = await fetch(`/api/authors/${encodeURIComponent(slug)}/beat-config`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ beatConfig: { [key]: checked } }),
      });
      const body = await response.json() as { beatConfig?: BeatConfig; error?: string };
      if (!response.ok) throw new Error(body.error ?? "Couldn't save this widget setting.");
      if (body.beatConfig) setBeatConfig(body.beatConfig);
    } catch (error) {
      setBeatConfig(previous);
      setSettingsError(error instanceof Error ? error.message : "Couldn't save this widget setting.");
    } finally {
      setSaving(null);
    }
  }

  return (
    <section className="au-dashboard" aria-label="Journalist dashboard">
      <div className="au-dashboard-title">
        <div>
          <p className="au-eyebrow">Your newsroom</p>
          <h2>Journalist Dashboard</h2>
        </div>
        <Link className="au-write-link" href="/write">Write a story <span aria-hidden="true">→</span></Link>
      </div>

      {data ? (
        <ReadershipChart days={data.readership} />
      ) : loadError ? (
        <div className="au-dashboard-error" role="alert">{loadError}</div>
      ) : (
        <div className="au-dashboard-skeleton" aria-label="Loading readership data" aria-busy="true">
          <span /><span /><span />
        </div>
      )}

      <div className="au-dashboard-columns">
        <section className="au-dashboard-panel au-workflow">
          <div className="au-panel-heading">
            <div>
              <p className="au-eyebrow">Editorial workflow</p>
              <h2>Story queue</h2>
            </div>
            {data && <span className="au-queue-count">{data.workflow.length} stories</span>}
          </div>
          <div className="au-queue-filters" role="group" aria-label="Filter story queue">
            {FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={filter === item.id}
                onClick={() => setFilter(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          {loadError ? (
            <p className="au-dashboard-muted">The workflow queue could not be loaded.</p>
          ) : !data ? (
            <div className="au-queue-skeleton" aria-hidden="true"><span /><span /><span /></div>
          ) : visibleWorkflow.length ? (
            <div className="au-table-scroll">
              <table className="au-workflow-table">
                <thead><tr><th scope="col">Story</th><th scope="col">Status</th><th scope="col">Updated</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {visibleWorkflow.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <Link className="au-queue-story" href={`/article/${encodeURIComponent(item.slug)}/edit`}>{item.title}</Link>
                        {item.status === "changes_requested" && item.reviewNote && (
                          <p className="au-review-note" title={item.reviewNote}>{item.reviewNote}</p>
                        )}
                      </td>
                      <td><span className={`au-status au-status-${item.status}`}><i aria-hidden="true" />{statusLabel(item.status)}</span></td>
                      <td className="au-date-cell">{item.updatedAt ? new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" }).format(new Date(item.updatedAt)) : "—"}</td>
                      <td><Link className="au-edit-link" href={`/article/${encodeURIComponent(item.slug)}/edit`}>Edit</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="au-empty"><p>{filter === "all" ? "Your story queue is clear." : `No ${statusLabel(filter).toLowerCase()} stories.`}</p></div>
          )}
        </section>

        <section className="au-dashboard-panel au-widget-settings">
          <div className="au-panel-heading">
            <div>
              <p className="au-eyebrow">Public page</p>
              <h2>Beat widgets</h2>
            </div>
          </div>
          <p className="au-dashboard-muted">Choose which reporting tools readers see alongside your stories.</p>
          <div className="au-widget-list">
            {WIDGETS.map((widget) => (
              <label className="au-widget-option" key={widget.key}>
                <span>{widget.label}</span>
                <input
                  type="checkbox"
                  checked={beatConfig[widget.key]}
                  disabled={saving !== null}
                  onChange={(event) => void toggleWidget(widget.key, event.target.checked)}
                />
              </label>
            ))}
          </div>
          <p className="au-settings-status" role="status" aria-live="polite">
            {settingsError || (saving ? "Saving your public page settings…" : "Settings save automatically.")}
          </p>
        </section>
      </div>
    </section>
  );
}
