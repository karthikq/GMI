"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  cancelAiArticleGeneration,
  getAiArticleGenerationProgress,
  getAiArticleGenerationStatus,
  findStoryImages,
  generateAiArticle,
  newsroomNotificationPreference,
  refreshDiscoverySources,
  setNewsroomNotificationPreference,
  setDiscoveryStoryStatus,
} from "@/app/actions";
import Modal from "@/components/Modal";
import NewspaperLoader from "@/components/loaders/NewspaperLoader";
import NewsroomPanels from "@/components/discovery/NewsroomPanels";
import type { AiGeneration, AiGenerationOptions } from "@/lib/ai";
import type { Section } from "@/lib/api";
import type {
  DiscoveryDashboard,
  DiscoveryStatus,
  DiscoveryStory,
  StoryCluster,
  StoryCoverage,
  TrendingTopic,
} from "@/lib/discovery";

type Filters = {
  tab: string;
  period: string;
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

const AI_GENERATION_STAGES: Record<string, string> = {
  reading_source: "Reading source article",
  preparing_brief: "Preparing story brief",
  generating_article: "Generating article",
  retrying_model: "Retrying with another free AI model",
  validating_content: "Validating generated content",
  preparing_draft: "Preparing draft",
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

function NewsroomAlertPreference() {
  const [enabled, setEnabled] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  useEffect(() => {
    let active = true;
    newsroomNotificationPreference().then((result) => {
      if (!active) return;
      if ("error" in result) setMessage(result.error);
      else setEnabled(result.enabled);
    });
    return () => { active = false; };
  }, []);
  const toggle = () => {
    startTransition(async () => {
      const result = await setNewsroomNotificationPreference(!enabled);
      if ("error" in result) setMessage(result.error);
      else {
        setEnabled(!enabled);
        setMessage("Newsroom alert preference saved.");
      }
    });
  };
  return (
    <span className="newsroom-alert-preference">
      <button type="button" className="button outline" onClick={toggle} disabled={pending}>
        {pending ? "Saving…" : `Newsroom alerts ${enabled ? "on" : "off"}`}
      </button>
      {message && <small role="status">{message}</small>}
    </span>
  );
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
  returnTo,
}: {
  story: DiscoveryStory;
  deskNames: Map<string, string>;
  subNames: Map<string, string>;
  busy: string | null;
  returnTo: string;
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
        {story.clusterId && (
          <Link
            href={`/admin/discovery?tab=radar&clusterId=${encodeURIComponent(story.clusterId)}`}
            className="button outline"
          >
            View coverage
          </Link>
        )}
        <a href={story.url} target="_blank" rel="noreferrer" className="button outline">
          View original
        </a>
        {canGenerate && (
          <Link href={`/admin/web-stories/new?${new URLSearchParams({ discovery: story.id, returnTo }).toString()}`} className="button outline">
            Generate Web Story
          </Link>
        )}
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
  radar,
  topics,
  coverage,
  journalists,
  moduleError,
}: {
  data: DiscoveryDashboard;
  desks: Section[];
  filters: Filters;
  radar: {
    enabled: boolean;
    clusters: StoryCluster[];
    pagination: DiscoveryDashboard["pagination"];
  } | null;
  topics: TrendingTopic[];
  coverage: StoryCoverage | null;
  journalists: Array<{ id: string; name: string; role: string }>;
  moduleError: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [refreshing, startRefresh] = useTransition();
  const [aiStory, setAiStory] = useState<DiscoveryStory | null>(null);
  const [aiOptions, setAiOptions] = useState<AiGenerationOptions>(DEFAULT_AI_OPTIONS);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiProgress, setAiProgress] = useState("");
  const [aiGeneration, setAiGeneration] = useState<AiGeneration | null>(null);
  const [activeGenerationId, setActiveGenerationId] = useState("");
  const [aiTracking, setAiTracking] = useState(false);
  const [readyGenerationId, setReadyGenerationId] = useState("");
  const [aiCanceling, setAiCanceling] = useState(false);
  const cancelRequested = useRef(false);
  const generationTrackingActive = useRef(false);
  const generationTrackingTimer = useRef<number | null>(null);
  useEffect(() => () => {
    generationTrackingActive.current = false;
    if (generationTrackingTimer.current !== null) {
      window.clearTimeout(generationTrackingTimer.current);
    }
  }, []);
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
        const deferred = result.summary.deferredSources ?? 0;
        setMessage(
          `Checked ${fetchedSources} feeds — ${inserted} new, ${duplicates} duplicates.${deferred ? ` ${deferred} due feeds remain for the next run.` : ""}`,
        );
      }
      router.refresh();
    });
  };

  const stopGenerationTracking = () => {
    generationTrackingActive.current = false;
    if (generationTrackingTimer.current !== null) {
      window.clearTimeout(generationTrackingTimer.current);
      generationTrackingTimer.current = null;
    }
    setAiTracking(false);
  };

  const trackGeneration = (storyId: string, waitForStart = false) => {
    stopGenerationTracking();
    generationTrackingActive.current = true;
    setAiTracking(true);
    setAiProgress(waitForStart ? "Connecting to the active generation" : "Checking for an active generation");
    let generationId = "";

    const poll = async () => {
      if (!generationTrackingActive.current) return;
      try {
        const progress = await getAiArticleGenerationProgress(storyId);
        if (!generationTrackingActive.current) return;
        if ("error" in progress) {
          setAiError(progress.error);
          stopGenerationTracking();
          return;
        }

        if (progress.generation) {
          generationId = progress.generation.id;
          setActiveGenerationId(generationId);
          setAiProgress(AI_GENERATION_STAGES[progress.generation.stage] ?? "Generating article");
        } else if (generationId) {
          const result = await getAiArticleGenerationStatus(generationId);
          if (!generationTrackingActive.current) return;
          if ("error" in result) {
            setAiError(result.error);
            stopGenerationTracking();
            return;
          }
          if (result.generation.status === "completed") {
            setReadyGenerationId(generationId);
            setAiProgress("Draft ready to open");
            stopGenerationTracking();
            return;
          }
          if (result.generation.status === "failed" || result.generation.status === "cancelled") {
            setReadyGenerationId(generationId);
            setAiError(result.generation.error || `AI generation ${result.generation.status}.`);
            stopGenerationTracking();
            return;
          }
          setAiProgress(AI_GENERATION_STAGES[result.generation.stage] ?? "Generating article");
        } else if (!waitForStart) {
          stopGenerationTracking();
          return;
        }

        generationTrackingTimer.current = window.setTimeout(() => { void poll(); }, 1000);
      } catch (error) {
        if (!generationTrackingActive.current) return;
        setAiError(error instanceof Error ? error.message : "Couldn't check AI generation progress.");
        stopGenerationTracking();
      }
    };

    void poll();
  };

  const openGenerate = (story: DiscoveryStory) => {
    stopGenerationTracking();
    setAiStory(story);
    setAiOptions(DEFAULT_AI_OPTIONS);
    setAiError("");
    setAiProgress("");
    setAiGeneration(null);
    setReadyGenerationId("");
    setActiveGenerationId("");
    setAiCanceling(false);
    cancelRequested.current = false;
    trackGeneration(story.id);
  };

  const closeGenerate = () => {
    if (aiBusy) return;
    stopGenerationTracking();
    setAiStory(null);
    setAiError("");
    setAiGeneration(null);
    setReadyGenerationId("");
  };

  const submitGenerate = () => {
    if (!aiStory || aiBusy) return;
    setAiBusy(true);
    setAiError("");
    setAiProgress("Reading source article");
    setActiveGenerationId("");
    setReadyGenerationId("");
    setAiCanceling(false);
    cancelRequested.current = false;
    startRefresh(async () => {
      let polling = true;
      const progressLoop = async () => {
        while (polling && !cancelRequested.current) {
          const progress = await getAiArticleGenerationProgress(aiStory.id);
          if ("ok" in progress && progress.generation) {
            setActiveGenerationId(progress.generation.id);
            const stageLabels: Record<string, string> = {
              reading_source: "Reading source article",
              preparing_brief: "Preparing story brief",
              generating_article: "Generating article",
              retrying_model: "Retrying with another free AI model",
              validating_content: "Validating generated content",
              preparing_draft: "Preparing draft",
            };
            setAiProgress(stageLabels[progress.generation.stage] ?? "Generating article");
          }
          await new Promise((resolve) => window.setTimeout(resolve, 900));
        }
      };
      void progressLoop();
      const result = await generateAiArticle(aiStory.id, aiOptions);
      polling = false;
      setAiBusy(false);
      if (cancelRequested.current) return;
      if ("error" in result) {
        if (result.error.toLowerCase().includes("already being generated")) {
          trackGeneration(aiStory.id, true);
          return;
        }
        setAiError(result.error);
        return;
      }
      if (result.generation.status === "failed") {
        setAiError(result.generation.error || "The AI draft couldn't be generated.");
        return;
      }
      setAiProgress("Preparing draft");
      setAiError("");
      setAiGeneration(result.generation);
      setReadyGenerationId(result.generation.id);
    });
  };

  const cancelGenerate = async () => {
    if (!activeGenerationId || !aiBusy) return;
    cancelRequested.current = true;
    setAiCanceling(true);
    setAiProgress("Cancelling generation");
    const result = await cancelAiArticleGeneration(activeGenerationId);
    if ("error" in result) {
      cancelRequested.current = false;
      setAiCanceling(false);
      setAiError(result.error);
      setAiProgress("Generating article");
      return;
    }
    if (!result.cancelled) {
      cancelRequested.current = false;
      setAiCanceling(false);
      setAiError("The generation finished before it could be cancelled.");
      return;
    }
    setAiBusy(false);
    setAiCanceling(false);
    setAiError("Generation cancelled. You can retry or open a regular draft.");
  };

  const page = data.pagination.page;
  const totalPages = data.pagination.totalPages;
  const sourceReturnHref = hrefWith(filters, { page: String(page) });
  const tabs = [
    { id: "overview", label: "Overview", patch: { tab: "overview", status: "", page: "1" } },
    { id: "radar", label: "Breaking News Radar", patch: { tab: "radar", status: "", page: "1" } },
    { id: "trending", label: "Trending Topics", patch: { tab: "trending", status: "", page: "1" } },
    { id: "stories", label: "All Discovered Stories", patch: { tab: "stories", status: "", page: "1" } },
    { id: "saved", label: "Saved Stories", patch: { tab: "saved", status: "saved", page: "1" } },
    { id: "converted", label: "Converted Drafts", patch: { tab: "converted", status: "converted", page: "1" } },
    { id: "dismissed", label: "Dismissed Stories", patch: { tab: "dismissed", status: "dismissed", page: "1" } },
  ];
  const storyListTab = ["overview", "stories", "saved", "converted", "dismissed"].includes(filters.tab);
  const filterTab = storyListTab || filters.tab === "radar";

  return (
    <>
      <nav className="discovery-tabs" aria-label="Discovery centre">
        {tabs.map((tab) => (
          <Link
            key={tab.id}
            href={hrefWith(filters, tab.patch)}
            aria-current={filters.tab === tab.id ? "page" : undefined}
            className={filters.tab === tab.id ? "active" : ""}
          >
            {tab.label}
          </Link>
        ))}
      </nav>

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
        <NewsroomAlertPreference />
        <button type="button" className="button outline" onClick={manualRefresh} disabled={refreshing}>
          {refreshing ? "Refreshing…" : "Refresh feeds"}
        </button>
      </section>
      {message && (
        <p className={message.includes("Couldn't") || message.includes("already") ? "form-note error" : "form-note ok"}>
          {message}
        </p>
      )}

      {filterTab && (
        <form className="sub-filter discovery-filters" action="/admin/discovery" method="get">
        <input type="hidden" name="tab" value={filters.tab} />
        {filters.period && <input type="hidden" name="period" value={filters.period} />}
        <label>
          <span>Search</span>
          <input type="search" name="q" defaultValue={filters.q} placeholder={filters.tab === "radar" ? "Story, summary or topic" : "Headline or source"} />
        </label>
        {["overview", "stories"].includes(filters.tab) && (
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
        )}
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
        <Link
          href={hrefWith(filters, { q: "", status: "", desk: "", subsection: "", sourceId: "", from: "", to: "", page: "1" })}
          className="button outline"
        >
          Reset
        </Link>
      </form>
      )}

      {filters.tab === "radar" && radar && (
        <>
          {!radar.enabled && <p className="form-note">Breaking News Radar is disabled in newsroom settings.</p>}
          <NewsroomPanels
            clusters={radar.clusters}
            filters={filters}
            topics={topics}
            coverage={coverage}
            journalists={journalists}
            desks={desks}
            moduleError={moduleError}
            onCloseCoverage={() => {
              window.location.href = hrefWith(filters, { clusterId: "" });
            }}
          />
          {radar.pagination.totalPages > 1 && (
            <nav className="pagination" aria-label="Radar pages">
              {radar.pagination.page > 1 ? (
                <Link href={hrefWith(filters, { page: String(radar.pagination.page - 1) })} className="button outline">← Newer</Link>
              ) : <span />}
              <span>Page {radar.pagination.page} of {radar.pagination.totalPages}</span>
              {radar.pagination.page < radar.pagination.totalPages ? (
                <Link href={hrefWith(filters, { page: String(radar.pagination.page + 1) })} className="button outline">Older →</Link>
              ) : <span />}
            </nav>
          )}
        </>
      )}
      {filters.tab === "trending" && (
        <NewsroomPanels
          filters={filters}
          clusters={[]}
          topics={topics}
          coverage={coverage}
          journalists={journalists}
          desks={desks}
          moduleError={moduleError}
          onCloseCoverage={() => {
            window.location.href = hrefWith(filters, { clusterId: "" });
          }}
        />
      )}

      {storyListTab && data.stories.length ? (
        <section className="discovery-grid" aria-label="Discovered stories">
          {data.stories.map((story) => (
            <StoryCard
              key={story.id}
              story={story}
              deskNames={deskNames}
              subNames={subNames}
              busy={busy}
              returnTo={sourceReturnHref}
              onStatus={runStatus}
              onGenerate={openGenerate}
              onFindImage={findImage}
            />
          ))}
        </section>
      ) : storyListTab ? (
        <div className="notice discovery-empty">
          <h2>No discoveries match</h2>
          <p>Adjust the filters or refresh the configured feeds to check for new stories.</p>
        </div>
      ) : null}

      {storyListTab && totalPages > 1 && (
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

      {storyListTab && coverage && (
        <NewsroomPanels
          filters={filters}
          clusters={[]}
          topics={[]}
          coverage={coverage}
          journalists={journalists}
          desks={desks}
          moduleError={moduleError}
          onCloseCoverage={() => {
            window.location.href = hrefWith(filters, { clusterId: "" });
          }}
        />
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
                  disabled={aiBusy || aiTracking}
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
                  disabled={aiBusy || aiTracking}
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
                  disabled={aiBusy || aiTracking}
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
                  disabled={aiBusy || aiTracking}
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
                  disabled={aiBusy || aiTracking}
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
                  disabled={aiBusy || aiTracking}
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
                  disabled={aiBusy || aiTracking}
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
              <NewspaperLoader
                size="sm"
                message={`${aiProgress || "Generating article"} — this can take up to a minute on free models.`}
                className="form-note newspaper-loader__inline"
              />
            )}
            {aiTracking && (
              <NewspaperLoader
                size="sm"
                message={`${aiProgress || "Checking generation status"}…`}
                className="form-note newspaper-loader__inline"
              />
            )}
            {aiGeneration && (
              <p className="form-note ok" role="status">
                Draft ready with {aiGeneration.modelName || aiGeneration.model || "a verified free model"}
                {aiGeneration.durationMs ? ` in ${(aiGeneration.durationMs / 1000).toFixed(1)} seconds` : ""}.
                {aiGeneration.fallbackModel ? ` Fallback used: ${aiGeneration.fallbackModel}.` : ""}
              </p>
            )}
            {!aiGeneration && readyGenerationId && !aiError && (
              <p className="form-note ok" role="status">
                The AI draft is ready.
              </p>
            )}

            <div className="modal-confirm-actions">
              {aiError && aiStory && (
                <Link href={`/write?discovery=${aiStory.id}`} className="button outline">
                  Open regular draft
                </Link>
              )}
              {aiGeneration && (
                <button
                  type="button"
                  className="button"
                  onClick={() => {
                    router.push(`/write?generation=${aiGeneration.id}`);
                    router.refresh();
                  }}
                >
                  Open generated draft
                </button>
              )}
              {!aiGeneration && readyGenerationId && (
                <Link
                  className="button"
                  href={`/write?generation=${encodeURIComponent(readyGenerationId)}`}
                  onClick={() => {
                    setAiStory(null);
                    setReadyGenerationId("");
                  }}
                >
                  Open generated draft
                </Link>
              )}
              {aiBusy && (
                <button
                  type="button"
                  className="button outline"
                  onClick={() => void cancelGenerate()}
                  disabled={!activeGenerationId || aiCanceling}
                >
                  {aiCanceling ? "Cancelling…" : "Cancel generation"}
                </button>
              )}
              <button type="button" className="button outline" onClick={closeGenerate} disabled={aiBusy}>
                Cancel
              </button>
              <button type="button" className="button" onClick={submitGenerate} disabled={aiBusy || aiTracking || Boolean(aiGeneration)}>
                {aiBusy ? "Generating…" : aiTracking ? "Generation in progress…" : aiError ? "Retry generation" : "Generate draft"}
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
