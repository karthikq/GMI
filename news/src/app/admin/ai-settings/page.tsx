import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import AiModelPicker from "@/components/ai/AiModelPicker";
import { PageSkeleton } from "@/components/States";
import { getAiStatus, type AiGeneration } from "@/lib/ai";
import { getSessionUser } from "@/lib/auth";

export const metadata: Metadata = { title: "AI settings", robots: { index: false } };

const dateTime = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
});

function formatDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : dateTime.format(date);
}

const STATUS_CHIP: Record<AiGeneration["status"], string> = {
  completed: "send-chip pass",
  failed: "send-chip fail",
  processing: "send-chip attention",
};

function HistoryRow({ item }: { item: AiGeneration }) {
  return (
    <tr>
      <td>
        <span className="subs-mail ai-history-story" title={item.storyTitle || item.storyId}>
          {item.storyTitle || item.storyId}
        </span>
        <span className="subs-name">{item.storySource || "—"}</span>
      </td>
      <td>
        <span className={STATUS_CHIP[item.status] ?? "send-chip"}>
          <em>{item.status}</em>
        </span>
        {item.cached && <span className="subs-name">cached</span>}
      </td>
      <td>{item.modelName || item.model}</td>
      <td>{item.userName || "—"}</td>
      <td>{item.attempts}</td>
      <td>{item.tokenUsage.total.toLocaleString("en-IN")}</td>
      <td className="subs-since">{formatDate(item.createdAt)}</td>
      <td>
        {item.status === "completed" && (
          <Link href={`/write?generation=${item.id}`} className="button outline">
            Reopen
          </Link>
        )}
        {item.status === "failed" && item.error && (
          <span className="subs-name" title={item.error}>
            {item.error.length > 60 ? `${item.error.slice(0, 59)}…` : item.error}
          </span>
        )}
      </td>
    </tr>
  );
}

async function AiSettingsContent() {
  const user = await getSessionUser();
  if (!user) redirect("/signin");
  if (user.role !== "admin") {
    return (
      <section className="compose">
        <p className="kicker">Admin</p>
        <h1>AI settings</h1>
        <p className="form-note error" role="status">
          AI settings are only available to admins.
        </p>
      </section>
    );
  }

  let status;
  try {
    status = await getAiStatus({ id: user.id, name: user.name || user.email, role: user.role });
  } catch (error) {
    return (
      <section className="compose">
        <p className="kicker">Admin</p>
        <h1>AI settings</h1>
        <p className="form-note error" role="status">
          {error instanceof Error ? error.message : "AI service is unavailable."}
        </p>
      </section>
    );
  }

  const usage = status.usage;
  return (
    <>
      <header className="page-head">
        <p className="kicker">Admin</p>
        <h1>AI settings</h1>
        <p>
          OpenRouter free-model configuration, shared daily usage and the last{" "}
          {status.history.length} generations.{" "}
          <Link href="/admin/discovery" className="more">
            News discovery →
          </Link>
        </p>
      </header>

      <dl className="profile-stats">
        <div>
          <dt>Requests today</dt>
          <dd>
            {usage.used}/{usage.limit}
          </dd>
        </div>
        <div>
          <dt>Remaining</dt>
          <dd>{usage.remaining}</dd>
        </div>
        <div>
          <dt>Successful</dt>
          <dd>{usage.successful}</dd>
        </div>
        <div>
          <dt>Failed</dt>
          <dd>{usage.failed}</dd>
        </div>
        <div>
          <dt>Tokens used</dt>
          <dd>{usage.tokens.total.toLocaleString("en-IN")}</dd>
        </div>
      </dl>

      <div className="ai-settings-grid">
        <section className="compose ai-settings-card" aria-labelledby="ai-status-title">
          <p className="kicker">Service</p>
          <h2 id="ai-status-title">Generation service</h2>
          <dl className="ai-status-list">
            <div>
              <dt>Status</dt>
              <dd>
                <span className={status.enabled ? "send-chip pass" : "send-chip fail"}>
                  {status.enabled ? "Enabled" : "Disabled"}
                </span>
              </dd>
            </div>
            <div>
              <dt>Provider</dt>
              <dd>{status.provider}</dd>
            </div>
            <div>
              <dt>API key</dt>
              <dd>{status.configured ? "Configured" : "Missing"}</dd>
            </div>
            <div>
              <dt>Free models only</dt>
              <dd>{status.freeModelsOnly ? "Enforced" : "Off"}</dd>
            </div>
            <div>
              <dt>Updated</dt>
              <dd>{formatDate(status.updatedAt)}</dd>
            </div>
          </dl>
        </section>

        <section className="compose ai-settings-card" aria-labelledby="ai-model-title">
          <p className="kicker">Model</p>
          <h2 id="ai-model-title">Free model</h2>
          <AiModelPicker
            models={status.models}
            current={status.model}
            modelsError={status.modelsError}
          />
        </section>
      </div>

      <section className="section-block" aria-label="Generation history">
        <div className="section-head">
          <h2>Generation history</h2>
        </div>
        {status.history.length ? (
          <div className="subs-table-wrap ai-history-wrap">
            <table className="subs-table">
              <thead>
                <tr>
                  <th>Story</th>
                  <th>Status</th>
                  <th>Model</th>
                  <th>By</th>
                  <th>Attempts</th>
                  <th>Tokens</th>
                  <th>Created</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {status.history.map((item) => (
                  <HistoryRow key={item.id} item={item} />
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="side-note">No AI generations yet.</p>
        )}
      </section>
    </>
  );
}

export default function AiSettingsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AiSettingsContent />
    </Suspense>
  );
}
