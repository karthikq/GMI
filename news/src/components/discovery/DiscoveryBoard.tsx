"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  refreshDiscoverySources,
  setDiscoveryStoryStatus,
} from "@/app/actions";
import type { Section } from "@/lib/api";
import type { DiscoveryDashboard, DiscoveryStatus, DiscoveryStory } from "@/lib/discovery";

type Filters = {
  q: string;
  status: string;
  desk: string;
  subsection: string;
  sourceId: string;
  from: string;
  to: string;
};

const STATUS_LABEL: Record<DiscoveryStatus, string> = {
  new: "New",
  saved: "Saved",
  dismissed: "Dismissed",
  duplicate: "Duplicate",
  converted: "Draft",
};

const STATUS_CLASS: Record<DiscoveryStatus, string> = {
  new: "status-chip blue",
  saved: "status-chip green",
  dismissed: "status-chip",
  duplicate: "status-chip amber",
  converted: "status-chip purple",
};

const dateTime = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
});

function formatDate(value?: string | null) {
  if (!value) return "Not fetched";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : dateTime.format(date);
}

function hrefWith(filters: Filters, patch: Record<string, string>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...filters, ...patch })) {
    if (value) params.set(key, value);
  }
  const query = params.toString();
  return `/admin/discovery${query ? `?${query}` : ""}`;
}

function StoryCard({
  story,
  deskNames,
  subNames,
  busy,
  onStatus,
}: {
  story: DiscoveryStory;
  deskNames: Map<string, string>;
  subNames: Map<string, string>;
  busy: string | null;
  onStatus: (story: DiscoveryStory, status: "new" | "saved" | "dismissed" | "duplicate") => void;
}) {
  const canTriage = story.status === "new" || story.status === "saved";
  const desk = deskNames.get(story.desk) ?? story.desk ?? "Unassigned";
  return (
    <article className="discovery-card">
      <div className="discovery-card-main">
        <div className="story-card-top">
          <span className={STATUS_CLASS[story.status]}>{STATUS_LABEL[story.status]}</span>
          <span className="story-source">{story.sourceName}</span>
        </div>
        <h2>{story.title}</h2>
        {story.summary && <p className="story-summary">{story.summary}</p>}
        <dl className="story-meta">
          <div>
            <dt>Published</dt>
            <dd>{formatDate(story.publishedAt)}</dd>
          </div>
          <div>
            <dt>Desk</dt>
            <dd>{desk}</dd>
          </div>
          <div>
            <dt>Subsection</dt>
            <dd>{subNames.get(story.subsection) ?? story.subsection ?? "—"}</dd>
          </div>
          <div>
            <dt>Discovered</dt>
            <dd>{formatDate(story.discoveredAt)}</dd>
          </div>
        </dl>
      </div>
      <div className="story-actions">
        <a href={story.url} target="_blank" rel="noreferrer" className="button outline">
          View original
        </a>
        {canTriage && (
          <Link href={`/write?discovery=${story.id}`} className="button">
            Create draft
          </Link>
        )}
        {story.status === "new" && (
          <button
            type="button"
            className="button outline"
            disabled={busy === story.id}
            onClick={() => onStatus(story, "saved")}
          >
            Save story
          </button>
        )}
        {canTriage && (
          <button
            type="button"
            className="button outline"
            disabled={busy === story.id}
            onClick={() => onStatus(story, "duplicate")}
          >
            Mark duplicate
          </button>
        )}
        {canTriage && (
          <button
            type="button"
            className="button outline danger"
            disabled={busy === story.id}
            onClick={() => onStatus(story, "dismissed")}
          >
            Dismiss
          </button>
        )}
        {(story.status === "dismissed" || story.status === "duplicate") && (
          <button
            type="button"
            className="button outline"
            disabled={busy === story.id}
            onClick={() => onStatus(story, "new")}
          >
            Restore
          </button>
        )}
        {story.status === "converted" && story.convertedArticleSlug && (
          <Link href={`/article/${story.convertedArticleSlug}/edit`} className="button outline">
            Open draft
          </Link>
        )}
      </div>
    </article>
  );
}

export default function DiscoveryBoard({
  data,
  desks,
  filters,
}: {
  data: DiscoveryDashboard;
  desks: Section[];
  filters: Filters;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [refreshing, startRefresh] = useTransition();
  const deskNames = new Map(desks.map((desk) => [desk.slug, desk.name]));
  const subNames = new Map(
    desks.flatMap((desk) => (desk.children ?? []).map((sub) => [sub.slug, sub.name])),
  );
  const selectedDesk = desks.find((desk) => desk.slug === filters.desk);

  const runStatus = (
    story: DiscoveryStory,
    status: "new" | "saved" | "dismissed" | "duplicate",
  ) => {
    setBusy(story.id);
    startRefresh(async () => {
      const result = await setDiscoveryStoryStatus(story.id, status);
      setBusy(null);
      setMessage("error" in result ? result.error : `Story marked ${STATUS_LABEL[status].toLowerCase()}.`);
      if ("error" in result) return;
      router.refresh();
    });
  };

  const manualRefresh = () => {
    setMessage("");
    startRefresh(async () => {
      const result = await refreshDiscoverySources();
      if ("error" in result) {
        setMessage(result.error);
      } else {
        const { fetchedSources, inserted, duplicates } = result.summary;
        setMessage(`Checked ${fetchedSources} feeds — ${inserted} new, ${duplicates} duplicates.`);
      }
      router.refresh();
    });
  };

  const page = data.pagination.page;
  const totalPages = data.pagination.totalPages;

  return (
    <>
      <section className="metric-strip discovery-metrics" aria-label="Discovery totals">
        <div className="metric">
          <strong>{data.overview.totalDiscovered}</strong>
          <span>Total discovered</span>
        </div>
        <div className="metric">
          <strong>{data.overview.newToday}</strong>
          <span>New today</span>
        </div>
        <div className="metric">
          <strong>{data.overview.savedStories}</strong>
          <span>Saved stories</span>
        </div>
        <div className="metric">
          <strong>{data.overview.convertedDrafts}</strong>
          <span>Converted drafts</span>
        </div>
        <div className="metric">
          <strong>
            {data.overview.sources.healthy}/{data.overview.sources.enabled}
          </strong>
          <span>Healthy sources</span>
        </div>
      </section>

      <section className="health-check discovery-health">
        <span className="send-chip pass">{data.overview.sources.healthy} healthy</span>
        <span className={data.overview.sources.failing ? "send-chip fail" : "send-chip pass"}>
          {data.overview.sources.failing} failing
        </span>
        <span className="send-chip attention">{data.overview.sources.neverFetched} pending</span>
        <span className="muted">Last fetch {formatDate(data.overview.lastFetchAt)}</span>
        <button type="button" className="button outline" onClick={manualRefresh} disabled={refreshing}>
          {refreshing ? "Refreshing…" : "Refresh feeds"}
        </button>
      </section>
      {message && (
        <p className={message.includes("Couldn't") || message.includes("already") ? "form-note error" : "form-note ok"}>
          {message}
        </p>
      )}

      <form className="sub-filter discovery-filters" action="/admin/discovery" method="get">
        <label>
          <span>Search</span>
          <input type="search" name="q" defaultValue={filters.q} placeholder="Headline or source" />
        </label>
        <label>
          <span>Status</span>
          <select name="status" defaultValue={filters.status}>
            <option value="">All statuses</option>
            <option value="new">New</option>
            <option value="saved">Saved</option>
            <option value="converted">Converted drafts</option>
            <option value="duplicate">Duplicates</option>
            <option value="dismissed">Dismissed</option>
          </select>
        </label>
        <label>
          <span>Desk</span>
          <select name="desk" defaultValue={filters.desk}>
            <option value="">All desks</option>
            {desks.map((desk) => (
              <option key={desk.slug} value={desk.slug}>
                {desk.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Subsection</span>
          <select name="subsection" defaultValue={filters.subsection} disabled={!selectedDesk?.children?.length}>
            <option value="">All subsections</option>
            {selectedDesk?.children?.map((sub) => (
              <option key={sub.slug} value={sub.slug}>
                {sub.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Source</span>
          <select name="sourceId" defaultValue={filters.sourceId}>
            <option value="">All sources</option>
            {data.sources.map((source) => (
              <option key={source.id} value={source.id}>
                {source.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>From</span>
          <input type="date" name="from" defaultValue={filters.from} />
        </label>
        <label>
          <span>To</span>
          <input type="date" name="to" defaultValue={filters.to} />
        </label>
        <button type="submit" className="button">
          Apply
        </button>
        <Link href="/admin/discovery" className="button outline">
          Reset
        </Link>
      </form>

      {data.stories.length ? (
        <section className="discovery-grid" aria-label="Discovered stories">
          {data.stories.map((story) => (
            <StoryCard
              key={story.id}
              story={story}
              deskNames={deskNames}
              subNames={subNames}
              busy={busy}
              onStatus={runStatus}
            />
          ))}
        </section>
      ) : (
        <div className="notice discovery-empty">
          <h2>No discoveries match</h2>
          <p>Adjust the filters or refresh the configured feeds to check for new stories.</p>
        </div>
      )}

      {totalPages > 1 && (
        <nav className="pagination" aria-label="Discovery pages">
          {page > 1 ? (
            <Link href={hrefWith(filters, { page: String(page - 1) })} className="button outline">
              ← Newer
            </Link>
          ) : (
            <span />
          )}
          <span>
            Page {page} of {totalPages}
          </span>
          {page < totalPages ? (
            <Link href={hrefWith(filters, { page: String(page + 1) })} className="button outline">
              Older →
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </>
  );
}
