"use client";

import { useState } from "react";
import type { AiGeneration } from "@/lib/ai";

const dateTime = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
});

export default function AiGenerationLogs({ entries }: { entries: AiGeneration[] }) {
  const [model, setModel] = useState("");
  const [status, setStatus] = useState("");
  const [errorType, setErrorType] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const models = [...new Set(entries.map((item) => item.model).filter(Boolean))].sort();
  const errorTypes = [...new Set(entries.map((item) => item.errorCategory).filter(Boolean))].sort();
  const filtered = entries.filter((item) => {
    const time = item.createdAt ? new Date(item.createdAt).getTime() : 0;
    return (!model || item.model === model) &&
      (!status || item.status === status) &&
      (!errorType || item.errorCategory === errorType) &&
      (!from || time >= new Date(`${from}T00:00:00`).getTime()) &&
      (!to || time <= new Date(`${to}T23:59:59.999`).getTime());
  });

  return (
    <>
      <div className="ai-option-grid ai-log-filters" aria-label="Filter AI generation logs">
        <label><span>Model</span><select value={model} onChange={(event) => setModel(event.target.value)}><option value="">All models</option>{models.map((item) => <option key={item}>{item}</option>)}</select></label>
        <label><span>Status</span><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All statuses</option>{["completed", "failed", "cancelled", "processing"].map((item) => <option key={item}>{item}</option>)}</select></label>
        <label><span>Error type</span><select value={errorType} onChange={(event) => setErrorType(event.target.value)}><option value="">All errors</option>{errorTypes.map((item) => <option key={item}>{item}</option>)}</select></label>
        <label><span>From</span><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
        <label><span>To</span><input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
      </div>
      {filtered.length ? (
        <div className="subs-table-wrap ai-history-wrap">
          <table className="subs-table">
            <thead>
              <tr>
                <th>Article / IDs</th><th>Status / validation</th><th>Requested / used model</th>
                <th>HTTP / finish</th><th>Tokens / response</th><th>Time / retries</th>
                <th>Error category / fallback</th><th>Timestamp</th><th></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item) => (
                <tr key={item.id}>
                  <td>
                    <span className="subs-mail ai-history-story" title={item.storyTitle || item.storyId}>{item.storyTitle || item.storyId}</span>
                    <span className="subs-name">Article {item.storyId}</span>
                    <span className="subs-name">Request {item.id}</span>
                  </td>
                  <td><span className="subs-name">{item.status} · {item.validationResult}</span></td>
                  <td>
                    <span className="subs-name">Requested: {item.requestedModel || "—"}</span>
                    <span className="subs-name">Used: {item.modelName || item.model || "—"}</span>
                    <span className="subs-name">{item.provider}</span>
                  </td>
                  <td><span className="subs-name">{item.httpStatus ?? "—"} · {item.finishReason || "—"}</span></td>
                  <td><span className="subs-name">In {item.tokenUsage.prompt.toLocaleString("en-IN")} · out {item.tokenUsage.completion.toLocaleString("en-IN")}</span><span className="subs-name">{item.tokenUsage.total.toLocaleString("en-IN")} total · {item.responseLength} chars</span></td>
                  <td><span className="subs-name">{(item.durationMs / 1000).toFixed(1)}s · {item.retryCount} retries</span></td>
                  <td><span className="subs-name">{item.errorCategory || "—"} · {item.fallbackModel || "no fallback"}</span></td>
                  <td className="subs-since">{item.createdAt ? dateTime.format(new Date(item.createdAt)) : "—"}</td>
                  <td>
                    {item.status === "completed" && <a href={`/write?generation=${item.id}`} className="button outline">Reopen</a>}
                    {item.error && <span className="subs-name" title={item.error}>{item.error.slice(0, 100)}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="side-note">No matching AI generation logs.</p>
      )}
      <p className="compose-hint">Showing up to the 100 most recent generations.</p>
    </>
  );
}
