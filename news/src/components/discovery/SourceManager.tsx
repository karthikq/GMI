"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  saveNewsSource,
  setNewsSourceEnabled,
  testNewsSource,
} from "@/app/actions";
import type { Section } from "@/lib/api";
import type { NewsFetchLog, NewsSource, SourceDirectory, SourcePreset } from "@/lib/discovery";

const dateTime = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
});

function formatDate(value?: string | null) {
  if (!value) return "Never";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : dateTime.format(date);
}

const emptyForm = {
  id: "",
  name: "",
  feedUrl: "",
  homepageUrl: "",
  desk: "",
  subsection: "",
  fetchIntervalMinutes: 30,
  enabled: true,
  issuer: "",
  officialAnnouncement: false,
  credibilityScore: 50,
};

type SourceForm = typeof emptyForm;

function sourceHealth(source: NewsSource) {
  if (!source.enabled) return { label: "Disabled", className: "send-chip" };
  if (source.lastError) return { label: "Failing", className: "send-chip fail" };
  if (!source.lastSuccessAt) return { label: "Pending", className: "send-chip attention" };
  return { label: "Healthy", className: "send-chip pass" };
}

function Logs({ logs }: { logs: NewsFetchLog[] }) {
  if (!logs.length) return <p className="source-empty">No fetch attempts logged yet.</p>;
  return (
    <ol className="log-list">
      {logs.slice(0, 6).map((log) => (
        <li key={log.id}>
          <span className={log.status === "success" ? "send-chip pass" : "send-chip fail"}>
            {log.status}
          </span>
          <span>{formatDate(log.startedAt)}</span>
          <span>
            {log.notModified
              ? "Feed unchanged (conditional request)"
              : `${log.itemCount} items · ${log.insertedCount} new · ${log.duplicateCount} duplicates`}
          </span>
          {log.error && <span className="log-error">{log.error}</span>}
        </li>
      ))}
    </ol>
  );
}

export default function SourceManager({
  directory,
  desks,
  logsBySource,
}: {
  directory: SourceDirectory;
  desks: Section[];
  logsBySource: Record<string, NewsFetchLog[]>;
}) {
  const router = useRouter();
  const [form, setForm] = useState<SourceForm>(emptyForm);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [pending, startTransition] = useTransition();
  const children = desks.find((desk) => desk.slug === form.desk)?.children ?? [];

  const setField = (key: keyof SourceForm, value: string | number | boolean) => {
    setForm((current) => ({
      ...current,
      [key]: value,
      ...(key === "desk" ? { subsection: "" } : {}),
    }));
  };

  const fillPreset = (preset: SourcePreset) => {
    setError("");
    setMessage("");
    setForm({
      id: "",
      name: preset.name,
      feedUrl: preset.feedUrl,
      homepageUrl: preset.homepageUrl,
      desk: preset.desk,
      subsection: preset.subsection,
      fetchIntervalMinutes: 30,
      enabled: true,
      issuer: preset.issuer,
      officialAnnouncement: true,
      credibilityScore: 90,
    });
  };

  const edit = (source: NewsSource) => {
    setError("");
    setMessage("");
    setForm({
      id: source.id,
      name: source.name,
      feedUrl: source.feedUrl,
      homepageUrl: source.homepageUrl,
      desk: source.desk,
      subsection: source.subsection,
      fetchIntervalMinutes: [5, 10, 15, 30, 60].includes(source.fetchIntervalMinutes)
        ? source.fetchIntervalMinutes
        : 30,
      enabled: source.enabled,
      issuer: source.issuer,
      officialAnnouncement: source.officialAnnouncement ?? false,
      credibilityScore: source.credibilityScore ?? 50,
    });
  };

  const save = () => {
    setError("");
    setMessage("");
    startTransition(async () => {
      const result = await saveNewsSource(form);
      if ("error" in result) {
        setError(result.error);
      } else {
        setForm(emptyForm);
        setMessage(`Source ${result.source?.name ?? ""} saved.`);
      }
      router.refresh();
    });
  };

  const toggle = (source: NewsSource) => {
    setBusy(source.id);
    setError("");
    setMessage("");
    startTransition(async () => {
      const result = await setNewsSourceEnabled(source.id, !source.enabled);
      setBusy("");
      if ("error" in result) setError(result.error);
      else setMessage(`${source.name} ${source.enabled ? "disabled" : "enabled"}.`);
      router.refresh();
    });
  };

  const test = (source: NewsSource) => {
    setBusy(source.id);
    setError("");
    setMessage("");
    startTransition(async () => {
      const result = await testNewsSource(source.id);
      setBusy("");
      if ("error" in result) setError(result.error);
      else setMessage(`${source.name} responded${result.itemCount !== undefined ? ` with ${result.itemCount} items` : ""}.`);
      router.refresh();
    });
  };

  return (
    <div className="source-layout">
      <section className="compose source-form-card" aria-labelledby="source-form-title">
        <div className="source-form-head">
          <div>
            <p className="kicker">Feeds</p>
            <h2 id="source-form-title">{form.id ? "Edit source" : "Add source"}</h2>
          </div>
          {form.id && (
            <button type="button" className="button outline" onClick={() => setForm(emptyForm)}>
              New source
            </button>
          )}
        </div>

        <div className="source-presets" aria-label="Official source presets">
          {directory.presets.map((preset) => (
            <button
              key={preset.key}
              type="button"
              className="button outline"
              onClick={() => fillPreset(preset)}
              disabled={preset.configured}
            >
              {preset.configured ? `${preset.name} configured` : `Use ${preset.name}`}
            </button>
          ))}
        </div>
        {directory.unsupported.map((source) => (
          <p className="form-note" key={source.name}>
            {source.name}: {source.note}{" "}
            <a href={source.homepageUrl} target="_blank" rel="noreferrer">
              Official page
            </a>
          </p>
        ))}

        <div className="source-fields">
          <label className="cms-field">
            <span>Source name</span>
            <input value={form.name} onChange={(event) => setField("name", event.target.value)} />
          </label>
          <label className="cms-field">
            <span>RSS feed URL</span>
            <input
              type="url"
              value={form.feedUrl}
              onChange={(event) => setField("feedUrl", event.target.value)}
              placeholder="https://example.gov/rss.xml"
            />
          </label>
          <label className="cms-field">
            <span>Homepage URL</span>
            <input
              type="url"
              value={form.homepageUrl}
              onChange={(event) => setField("homepageUrl", event.target.value)}
            />
          </label>
          <label className="cms-field">
            <span>Publisher / issuer</span>
            <input value={form.issuer} onChange={(event) => setField("issuer", event.target.value)} />
          </label>
          <label className="cms-field">
            <span>Source credibility (0–100)</span>
            <input
              type="number"
              min={0}
              max={100}
              value={form.credibilityScore}
              onChange={(event) => setField("credibilityScore", Number(event.target.value))}
            />
          </label>
          <label className="cms-field">
            <span>Default desk</span>
            <select value={form.desk} onChange={(event) => setField("desk", event.target.value)}>
              <option value="">Unassigned</option>
              {desks.map((desk) => (
                <option key={desk.slug} value={desk.slug}>
                  {desk.name}
                </option>
              ))}
            </select>
          </label>
          <label className="cms-field">
            <span>Default subsection</span>
            <select
              value={form.subsection}
              onChange={(event) => setField("subsection", event.target.value)}
              disabled={!children.length}
            >
              <option value="">None</option>
              {children.map((sub) => (
                <option key={sub.slug} value={sub.slug}>
                  {sub.name}
                </option>
              ))}
            </select>
          </label>
          <label className="cms-field">
            <span>Fetch interval (minutes)</span>
            <select
              value={form.fetchIntervalMinutes}
              onChange={(event) => setField("fetchIntervalMinutes", Number(event.target.value))}
            >
              {[5, 10, 15, 30, 60].map((minutes) => (
                <option key={minutes} value={minutes}>
                  {minutes} minutes
                </option>
              ))}
            </select>
          </label>
          <label className="source-toggle">
            <input
              type="checkbox"
              checked={form.officialAnnouncement}
              onChange={(event) => setField("officialAnnouncement", event.target.checked)}
            />
            <span>Official announcement source</span>
          </label>
          <label className="source-toggle">
            <input
              type="checkbox"
              checked={form.enabled}
              onChange={(event) => setField("enabled", event.target.checked)}
            />
            <span>Enabled</span>
          </label>
        </div>
        {error && <p className="form-note error">{error}</p>}
        {message && <p className="form-note ok">{message}</p>}
        <div className="source-form-actions">
          <button type="button" className="button" onClick={save} disabled={pending}>
            {pending ? "Saving…" : form.id ? "Save changes" : "Add source"}
          </button>
          {form.id && (
            <button type="button" className="button outline" onClick={() => setForm(emptyForm)}>
              Cancel
            </button>
          )}
        </div>
      </section>

      <section className="source-list" aria-label="Configured sources">
        {directory.sources.length ? (
          directory.sources.map((source) => {
            const health = sourceHealth(source);
            return (
              <article className="source-card" key={source.id}>
                <div className="source-card-head">
                  <div>
                    <span className={health.className}>{health.label}</span>
                    <h2>{source.name}</h2>
                    <a href={source.feedUrl} target="_blank" rel="noreferrer">
                      {source.feedUrl}
                    </a>
                  </div>
                  <div className="source-card-actions">
                    <button type="button" className="button outline" onClick={() => edit(source)}>
                      Edit
                    </button>
                    <button
                      type="button"
                      className="button outline"
                      onClick={() => test(source)}
                      disabled={busy === source.id}
                    >
                      {busy === source.id ? "Testing…" : "Test"}
                    </button>
                    <button
                      type="button"
                      className="button outline"
                      onClick={() => toggle(source)}
                      disabled={busy === source.id}
                    >
                      {source.enabled ? "Disable" : "Enable"}
                    </button>
                  </div>
                </div>
                <dl className="source-meta">
                  <div>
                    <dt>Desk</dt>
                    <dd>{source.desk || "Unassigned"}</dd>
                  </div>
                  <div>
                    <dt>Subsection</dt>
                    <dd>{source.subsection || "—"}</dd>
                  </div>
                  <div>
                    <dt>Interval</dt>
                    <dd>{source.fetchIntervalMinutes} min</dd>
                  </div>
                  <div>
                    <dt>Last successful fetch</dt>
                    <dd>{formatDate(source.lastSuccessAt)}</dd>
                  </div>
                  <div>
                    <dt>Failures</dt>
                    <dd>{source.consecutiveFailures ?? 0}</dd>
                  </div>
                </dl>
                {source.lastError && <p className="form-note error">{source.lastError}</p>}
                <details>
                  <summary>Error and fetch log</summary>
                  <Logs logs={logsBySource[source.id] ?? []} />
                </details>
              </article>
            );
          })
        ) : (
          <div className="notice discovery-empty">
            <h2>No sources configured</h2>
            <p>Add a verified official feed or choose one of the presets to start discovery.</p>
          </div>
        )}
      </section>
    </div>
  );
}
