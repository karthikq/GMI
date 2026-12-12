"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  findStoryImages,
  generateAiArticle,
  refreshDiscoverySources,
  setDiscoveryStoryStatus,
} from "@/app/actions";
import Modal from "@/components/Modal";
import type { AiGenerationOptions } from "@/lib/ai";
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

// Reuse-rights chip for the story's imported image — unverified images are
// publisher material and need an editor's decision before they can publish.
const IMAGE_USAGE: Record<string, { label: string; className: string }> = {
  unverified: { label: "Rights unverified", className: "status-chip amber" },
  cleared: { label: "Rights cleared", className: "status-chip green" },
  rejected: { label: "Image rejected", className: "status-chip red" },
};

const DEFAULT_AI_OPTIONS: AiGenerationOptions = {
  format: "news-report",
  length: "standard",
  tone: "neutral",
  seo: true,
  tags: true,
  image: true,
  keyTakeaways: true,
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
  onGenerate,
  onFindImage,
}: {
  story: DiscoveryStory;
  deskNames: Map<string, string>;
  subNames: Map<string, string>;
  busy: string | null;
  onStatus: (story: DiscoveryStory, status: "new" | "saved" | "dismissed" | "duplicate") => void;
  onGenerate: (story: DiscoveryStory) => void;
  onFindImage: (story: DiscoveryStory) => void;
}) {
  const canTriage = story.status === "new" || story.status === "saved";
  const canGenerate = story.status !== "dismissed" && story.status !== "duplicate";
  const desk = deskNames.get(story.desk) ?? story.desk ?? "Unassigned";
  const usage = story.imageUrl ? IMAGE_USAGE[story.imageUsageStatus || "unverified"] ?? IMAGE_USAGE.unverified : null;
  return (
    <article className="discovery-card">
      {story.imageUrl ? (
        <a
          className="discovery-thumb"
          href={story.imageSourceUrl || story.url}
          target="_blank"
          rel="noreferrer"
          title="Open the image's source page"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={story.imageUrl}
            alt={story.imageAltText || story.title}
            loading="lazy"
            decoding="async"
          />
        </a>
      ) : (
        <div className="discovery-thumb discovery-thumb-empty" aria-hidden="true">
          <span>No image yet</span>
        </div>
      )}
      <div className="discovery-card-main">
        <div className="story-card-top">
          <span className={STATUS_CLASS[story.status]}>{STATUS_LABEL[story.status]}</span>
          {usage && <span className={usage.className}>{usage.label}</span>}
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
        <button
          type="button"
          className="button outline"
          disabled={busy === story.id}
          onClick={() => onFindImage(story)}
        >
          {story.imageUrl ? "Re-scan images" : "Find image"}
        </button>
        {canTriage && (
          <Link href={`/write?discovery=${story.id}`} className="button">
            Create draft
          </Link>
        )}
        {canGenerate && (
          <button
            type="button"
            className="button outline"
            disabled={busy === story.id}
            onClick={() => onGenerate(story)}
          >
            Generate with AI
          </button>
        )}
        {story.aiGenerationId && (
          <Link href={`/write?generation=${story.aiGenerationId}`} className="button outline">
            Reopen AI draft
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
  const [aiStory, setAiStory] = useState<DiscoveryStory | null>(null);
  const [aiOptions, setAiOptions] = useState<AiGenerationOptions>(DEFAULT_AI_OPTIONS);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState("");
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

  const findImage = (story: DiscoveryStory) => {
    setBusy(story.id);
    setMessage("");
    startRefresh(async () => {
      const result = await findStoryImages(story.id);
      setBusy(null);
      if ("error" in result) {
        setMessage(result.error);
      } else {
        const found = result.story.imageCandidates?.length ?? 0;
        setMessage(
          found
            ? `Found ${found} image ${found === 1 ? "candidate" : "candidates"} — open the story in the editor to choose.`
            : "No usable images found for that story.",
        );
      }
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

  const openGenerate = (story: DiscoveryStory) => {
    setAiStory(story);
    setAiOptions(DEFAULT_AI_OPTIONS);
    setAiError("");
  };

  const closeGenerate = () => {
    if (aiBusy) return;
    setAiStory(null);
    setAiError("");
  };

  const submitGenerate = () => {
    if (!aiStory || aiBusy) return;
    setAiBusy(true);
    setAiError("");
    startRefresh(async () => {
      const result = await generateAiArticle(aiStory.id, aiOptions);
      setAiBusy(false);
      if ("error" in result) {
        setAiError(result.error);
        return;
      }
      if (result.generation.status === "failed") {
        setAiError(result.generation.error || "The AI draft couldn't be generated.");
        return;
      }
      const generationId = result.generation.id;
      setAiStory(null);
      router.push(`/write?generation=${generationId}`);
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
              onGenerate={openGenerate}
              onFindImage={findImage}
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

      {aiStory && (
        <Modal label="Generate with AI" onClose={closeGenerate}>
          <div className="ai-generate">
            <p className="kicker">AI draft</p>
            <h2>Generate with AI</h2>
            <p className="ai-generate-story">{aiStory.title}</p>

            <div className="ai-option-grid">
              <label>
                <span>Article format</span>
                <select
                  value={aiOptions.format}
                  disabled={aiBusy}
                  onChange={(event) =>
                    setAiOptions((current) => ({
                      ...current,
                      format: event.target.value as AiGenerationOptions["format"],
                    }))
                  }
                >
                  <option value="news-report">News report</option>
                  <option value="news-brief">News brief</option>
                  <option value="explainer">Explainer</option>
                  <option value="deep-dive">Deep dive</option>
                </select>
              </label>
              <label>
                <span>Article length</span>
                <select
                  value={aiOptions.length}
                  disabled={aiBusy}
                  onChange={(event) =>
                    setAiOptions((current) => ({
                      ...current,
                      length: event.target.value as AiGenerationOptions["length"],
                    }))
                  }
                >
                  <option value="short">Short</option>
                  <option value="standard">Standard</option>
                  <option value="detailed">Detailed</option>
                </select>
              </label>
              <label>
                <span>Writing tone</span>
                <select
                  value={aiOptions.tone}
                  disabled={aiBusy}
                  onChange={(event) =>
                    setAiOptions((current) => ({
                      ...current,
                      tone: event.target.value as AiGenerationOptions["tone"],
                    }))
                  }
                >
                  <option value="neutral">Neutral</option>
                  <option value="analytical">Analytical</option>
                  <option value="informative">Informative</option>
                </select>
              </label>
            </div>

            <div className="ai-checks">
              <label>
                <input
                  type="checkbox"
                  checked={aiOptions.seo}
                  disabled={aiBusy}
                  onChange={(event) =>
                    setAiOptions((current) => ({ ...current, seo: event.target.checked }))
                  }
                />
                Generate SEO metadata
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={aiOptions.tags}
                  disabled={aiBusy}
                  onChange={(event) =>
                    setAiOptions((current) => ({ ...current, tags: event.target.checked }))
                  }
                />
                Generate tags
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={aiOptions.image}
                  disabled={aiBusy}
                  onChange={(event) =>
                    setAiOptions((current) => ({ ...current, image: event.target.checked }))
                  }
                />
                Suggest feature image
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={aiOptions.keyTakeaways}
                  disabled={aiBusy}
                  onChange={(event) =>
                    setAiOptions((current) => ({ ...current, keyTakeaways: event.target.checked }))
                  }
                />
                Include key takeaways
              </label>
            </div>

            {aiError && (
              <p className="form-note error" role="alert">
                {aiError}
              </p>
            )}
            {aiBusy && (
              <p className="form-note" role="status">
                Generating the draft — this can take up to a minute on free models.
              </p>
            )}

            <div className="modal-confirm-actions">
              {aiError && aiStory && (
                <Link href={`/write?discovery=${aiStory.id}`} className="button outline">
                  Open regular draft
                </Link>
              )}
              <button type="button" className="button outline" onClick={closeGenerate} disabled={aiBusy}>
                Cancel
              </button>
              <button type="button" className="button" onClick={submitGenerate} disabled={aiBusy}>
                {aiBusy ? "Generating…" : "Generate draft"}
              </button>
            </div>
            <p className="compose-hint">
              Drafts are produced by a verified free OpenRouter model using the story brief and
              fetched source text. A shared daily limit applies — the draft still goes through
              normal editorial review.
            </p>
          </div>
        </Modal>
      )}
    </>
  );
}
