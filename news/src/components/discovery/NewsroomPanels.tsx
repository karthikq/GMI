"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import {
  addDiscoveryEditorialNote,
  assignDiscoveryStory,
  dismissDiscoveryCluster,
  getAiArticleGenerationProgress,
  getAiArticleGenerationStatus,
  generateAiArticle,
  markDiscoveryBreaking,
  mergeDiscoveryClusters,
  saveDiscoveryEditorial,
  setDiscoveryStoryStatus,
  splitDiscoveryCluster,
} from "@/app/actions";
import Modal from "@/components/Modal";
import type { AiGeneration, AiGenerationOptions } from "@/lib/ai";
import type { Section } from "@/lib/api";
import type { StoryCluster, StoryCoverage, TrendingTopic } from "@/lib/discovery";

type Filters = { tab: string; desk: string; period: string };

const AI_OPTIONS: AiGenerationOptions = {
  format: "news-report",
  length: "standard",
  tone: "neutral",
  seo: true,
  tags: true,
  image: false,
  keyTakeaways: true,
};

const AI_GENERATION_STAGES: Record<string, string> = {
  reading_source: "Reading selected sources",
  preparing_brief: "Preparing the story brief",
  generating_article: "Writing the draft",
  retrying_model: "Trying another AI model",
  validating_content: "Checking the generated draft",
  preparing_draft: "Preparing the draft for editing",
};

type TrackedAiGeneration = Pick<AiGeneration, "id" | "status" | "stage" | "error">;

const priorityClass: Record<StoryCluster["priorityLevel"], string> = {
  critical: "status-chip red",
  high: "status-chip amber",
  medium: "status-chip blue",
  low: "status-chip",
};

const dateTime = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" });

function formatDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : dateTime.format(date);
}

function urlFor(filters: Filters, patch: Record<string, string>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...filters, ...patch })) {
    if (value) params.set(key, value);
  }
  return `/admin/discovery?${params.toString()}`;
}

function deskName(slug: string, desks: Section[]) {
  return desks.find((desk) => desk.slug === slug)?.name ?? slug ?? "Unassigned";
}

function Priority({ cluster }: { cluster: StoryCluster }) {
  return (
    <span className={priorityClass[cluster.priorityLevel]} title={`Priority score ${cluster.priorityScore}/100`}>
      {cluster.priorityLevel} · {cluster.priorityScore}
    </span>
  );
}

function Radar({
  clusters,
  journalists,
  desks,
  onOpen,
}: {
  clusters: StoryCluster[];
  journalists: Array<{ id: string; name: string; role: string }>;
  desks: Section[];
  onOpen: (clusterId: string) => void;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, startTransition] = useTransition();
  const [generatingIds, setGeneratingIds] = useState<Set<string>>(() => new Set());
  const [message, setMessage] = useState("");

  const generateDraft = (cluster: StoryCluster) => {
    const sourceIds = cluster.articleIds.slice(0, 8);
    const anchorId = sourceIds[0];
    if (!anchorId) {
      setMessage("No source articles are available for this cluster.");
      return;
    }

    setMessage("");
    setGeneratingIds((current) => new Set(current).add(cluster.id));
    void (async () => {
      try {
        const result = await generateAiArticle(anchorId, AI_OPTIONS, sourceIds);
        if ("error" in result) {
          setMessage(result.error);
        } else if (result.generation.status === "failed") {
          setMessage(result.generation.error || "The AI draft couldn't be generated.");
        } else {
          router.push(`/write?generation=${encodeURIComponent(result.generation.id)}`);
        }
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Couldn't generate the AI draft.");
      } finally {
        setGeneratingIds((current) => {
          const next = new Set(current);
          next.delete(cluster.id);
          return next;
        });
      }
    })();
  };

  const mergeSelected = () => {
    if (selected.length < 2) return;
    startTransition(async () => {
      const result = await mergeDiscoveryClusters(selected);
      setMessage("error" in result ? result.error : "Story clusters merged.");
      if (!("error" in result)) setSelected([]);
      router.refresh();
    });
  };

  const toggle = (id: string, checked: boolean) => {
    setSelected((current) => checked ? [...current, id] : current.filter((value) => value !== id));
  };

  return (
    <section className="newsroom-panel" aria-label="Breaking News Radar">
      <header className="newsroom-panel-head">
        <div>
          <p className="kicker">Developing coverage</p>
          <h2>Breaking News Radar</h2>
          <p>Priority is an editorial signal only; it does not verify a story or publish breaking news.</p>
        </div>
        <label className="newsroom-merge-select">
          Select clusters to merge
          <button type="button" className="button outline" onClick={mergeSelected} disabled={busy || selected.length < 2}>
            {busy ? "Merging…" : `Merge ${selected.length || ""}`}
          </button>
        </label>
      </header>
      {message && <p className={message.startsWith("Couldn't") ? "form-note error" : "form-note"}>{message}</p>}
      {clusters.length ? (
        <div className="radar-list">
          {clusters.map((cluster) => (
            <article className="radar-card" key={cluster.id}>
              <label className="radar-select" aria-label={`Select ${cluster.title} for merge`}>
                <input
                  type="checkbox"
                  checked={selected.includes(cluster.id)}
                  onChange={(event) => toggle(cluster.id, event.target.checked)}
                />
              </label>
              <div className="radar-main">
                <div className="story-card-top">
                  <Priority cluster={cluster} />
                  <span className="status-chip">{cluster.sourceCount} independent sources</span>
                  <span className="status-chip">{cluster.verificationStatus}</span>
                  {cluster.breakingConfirmed && <span className="status-chip red">Editor-confirmed breaking</span>}
                </div>
                <h3>{cluster.title}</h3>
                {cluster.summary && <p className="story-summary">{cluster.summary}</p>}
                <dl className="story-meta">
                  <div><dt>Desk</dt><dd>{deskName(cluster.desk, desks)}{cluster.subsection ? ` / ${cluster.subsection}` : ""}</dd></div>
                  <div><dt>First reported</dt><dd>{formatDate(cluster.firstPublishedAt)}</dd></div>
                  <div><dt>Last updated</dt><dd>{formatDate(cluster.lastUpdatedAt)}</dd></div>
                  <div><dt>Assignment</dt><dd>{cluster.assignedTo?.name ?? "Unassigned"}</dd></div>
                </dl>
                <div className="radar-source-links">
                  {cluster.sources.map((source) => (
                    <span key={source.id}>
                      {source.official && <strong>Official · </strong>}
                      {source.url ? <a href={source.url} target="_blank" rel="noreferrer">{source.name}</a> : source.name}
                    </span>
                  ))}
                </div>
                <div className="story-actions">
                  <button type="button" className="button outline" onClick={() => onOpen(cluster.id)}>View coverage</button>
                  <button
                    type="button"
                    className="button outline"
                    onClick={() => generateDraft(cluster)}
                    disabled={busy || generatingIds.has(cluster.id) || cluster.articleIds.length === 0}
                  >
                    {generatingIds.has(cluster.id) ? "Generating…" : "Generate with AI"}
                  </button>
                  <Link href={`/write?discovery=${cluster.articleIds[0]}`} className="button">Create draft</Link>
                  <button
                    type="button"
                    className="button outline"
                    onClick={() => startTransition(async () => {
                      const result = await setDiscoveryStoryStatus(cluster.articleIds[0], "saved");
                      setMessage("error" in result ? result.error : "Story saved.");
                      router.refresh();
                    })}
                    disabled={busy || !cluster.articleIds[0]}
                  >
                    Save story
                  </button>
                  <select
                    aria-label={`Assign ${cluster.title}`}
                    value={cluster.assignedTo?.id ?? ""}
                    onChange={(event) => startTransition(async () => {
                      const result = await assignDiscoveryStory(cluster.id, event.target.value);
                      setMessage("error" in result ? result.error : "Assignment updated.");
                      router.refresh();
                    })}
                    disabled={busy}
                  >
                    <option value="">Unassigned</option>
                    {journalists.map((journalist) => (
                      <option key={journalist.id} value={journalist.id}>{journalist.name}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="button outline"
                    onClick={() => startTransition(async () => {
                      const result = await markDiscoveryBreaking(cluster.id, !cluster.breakingConfirmed);
                      setMessage("error" in result ? result.error : cluster.breakingConfirmed ? "Breaking confirmation removed." : "Breaking coverage confirmed by editor.");
                      router.refresh();
                    })}
                    disabled={busy}
                    title="Requires an explicit editor action; priority does not publish this story."
                  >
                    {cluster.breakingConfirmed ? "Unmark breaking" : "Mark as breaking"}
                  </button>
                  <button
                    type="button"
                    className="button outline danger"
                    onClick={() => startTransition(async () => {
                      const result = await dismissDiscoveryCluster(cluster.id);
                      setMessage("error" in result ? result.error : "Story dismissed.");
                      router.refresh();
                    })}
                    disabled={busy}
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="notice discovery-empty"><h3>No developing clusters yet</h3><p>As feeds update, related articles will appear here with an editorial priority score.</p></div>
      )}
    </section>
  );
}

function Trending({
  topics,
  filters,
  desks,
}: {
  topics: TrendingTopic[];
  filters: Filters;
  desks: Section[];
}) {
  return (
    <section className="newsroom-panel" aria-label="Trending topics">
      <header className="newsroom-panel-head">
        <div>
          <p className="kicker">Coverage signals</p>
          <h2>Trending Topics</h2>
          <p>These are internal RSS coverage trends, not verified public search trends.</p>
        </div>
        <form action="/admin/discovery" method="get" className="newsroom-trend-filters">
          <input type="hidden" name="tab" value="trending" />
          <label>
            <span>Time window</span>
            <select name="period" defaultValue={filters.period}>
              <option value="1h">Last hour</option>
              <option value="6h">Last 6 hours</option>
              <option value="24h">Last 24 hours</option>
              <option value="7d">Last 7 days</option>
            </select>
          </label>
          <label>
            <span>Desk</span>
            <select name="desk" defaultValue={filters.desk}>
              <option value="">All desks</option>
              {desks.map((desk) => <option key={desk.slug} value={desk.slug}>{desk.name}</option>)}
            </select>
          </label>
          <button type="submit" className="button outline">Apply</button>
        </form>
      </header>
      {topics.length ? (
        <div className="trending-grid">
          {topics.map((topic) => (
            <article className="trending-card" key={topic.term}>
              <div className="story-card-top"><span className="status-chip blue">Score {topic.score}</span><span className="status-chip">{topic.sourceCount} sources</span></div>
              <h3>{topic.term}</h3>
              <p>{topic.recentStories} recent clusters · {topic.previousStories} in the previous window</p>
              <div className="topic-desks">{topic.desks.map((desk) => <span key={desk}>{deskName(desk, desks)}</span>)}</div>
              <div className="topic-clusters">
                {topic.clusterIds.map((id) => (
                  <Link key={id} href={urlFor(filters, { tab: "radar", clusterId: id })}>Open associated coverage →</Link>
                ))}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="notice discovery-empty"><h3>No topics trending in this window</h3><p>Try a longer time range or another desk.</p></div>
      )}
    </section>
  );
}

function Coverage({
  coverage,
  journalists,
  onClose,
}: {
  coverage: StoryCoverage;
  journalists: Array<{ id: string; name: string; role: string }>;
  onClose: () => void;
}) {
  const router = useRouter();
  const [selectedSources, setSelectedSources] = useState<string[]>(coverage.articles.map((article) => article.id));
  const [confirmedFacts, setConfirmedFacts] = useState(coverage.confirmedFacts.join("\n"));
  const [unverifiedClaims, setUnverifiedClaims] = useState(coverage.unverifiedClaims.join("\n"));
  const [verificationStatus, setVerificationStatus] = useState(coverage.cluster.verificationStatus);
  const [editorialPriority, setEditorialPriority] = useState(coverage.cluster.editorialPriority);
  const [note, setNote] = useState("");
  const [busy, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  const [generationStoryId, setGenerationStoryId] = useState("");
  const [trackedGeneration, setTrackedGeneration] = useState<TrackedAiGeneration | null>(null);
  const initialGenerationStoryId = coverage.articles[0]?.id ?? "";

  useEffect(() => {
    if (!initialGenerationStoryId) return;
    let stopped = false;
    void getAiArticleGenerationProgress(initialGenerationStoryId)
      .then((progress) => {
        if (stopped) return;
        if ("error" in progress) {
          setMessage(progress.error);
          return;
        }
        if (!progress.generation) return;
        setGenerationStoryId(initialGenerationStoryId);
        setTrackedGeneration({
          id: progress.generation.id,
          status: progress.generation.status,
          stage: progress.generation.stage,
          error: progress.generation.error,
        });
      })
      .catch((error: unknown) => {
        if (!stopped) {
          setMessage(error instanceof Error ? error.message : "Couldn't check AI generation progress.");
        }
      });
    return () => { stopped = true; };
  }, [initialGenerationStoryId]);

  useEffect(() => {
    if (!generationStoryId) return;
    let stopped = false;
    let timer: number | undefined;
    let observedGenerationId = "";

    const poll = async () => {
      try {
        const progress = await getAiArticleGenerationProgress(generationStoryId);
        if (stopped) return;
        if ("error" in progress) {
          setMessage(progress.error);
          setGenerationStoryId("");
          setTrackedGeneration(null);
          return;
        }

        if (progress.generation) {
          observedGenerationId = progress.generation.id;
          setTrackedGeneration({
            id: progress.generation.id,
            status: progress.generation.status,
            stage: progress.generation.stage,
            error: progress.generation.error,
          });
        } else if (observedGenerationId) {
          const status = await getAiArticleGenerationStatus(observedGenerationId);
          if (stopped) return;
          if ("error" in status) {
            setMessage(status.error);
            setGenerationStoryId("");
            setTrackedGeneration(null);
            return;
          }
          setTrackedGeneration(status.generation);
          if (status.generation.status !== "processing") {
            setGenerationStoryId("");
            return;
          }
        }

        timer = window.setTimeout(poll, 1200);
      } catch (error) {
        if (stopped) return;
        setMessage(error instanceof Error ? error.message : "Couldn't check AI generation progress.");
        setGenerationStoryId("");
        setTrackedGeneration(null);
      }
    };

    void poll();
    return () => {
      stopped = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [generationStoryId]);

  const generateSelectedDraft = () => {
    const anchor = coverage.articles.find((article) => selectedSources.includes(article.id))
      ?? coverage.articles[0];
    if (!anchor || !selectedSources.length) {
      setMessage("Select at least one source article before drafting.");
      return;
    }

    setMessage("");
    setGenerationStoryId(anchor.id);
    setTrackedGeneration({ id: "", status: "processing", stage: "reading_source", error: "" });
    startTransition(async () => {
      try {
        const result = await generateAiArticle(anchor.id, AI_OPTIONS, selectedSources);
        if ("error" in result) {
          const alreadyRunning = result.error.toLowerCase().includes("already being generated");
          setMessage(alreadyRunning
            ? "An AI draft is already generating. Its progress will appear here."
            : result.error);
          if (!alreadyRunning) {
            setGenerationStoryId("");
            setTrackedGeneration(null);
          }
          return;
        }

        const generation = result.generation;
        setTrackedGeneration({
          id: generation.id,
          status: generation.status,
          stage: generation.stage,
          error: generation.error,
        });
        if (generation.status === "completed") {
          setGenerationStoryId("");
          router.push(`/write?generation=${encodeURIComponent(generation.id)}`);
        } else if (generation.status !== "processing") {
          setGenerationStoryId("");
          if (generation.status === "failed") {
            setMessage(generation.error || "The AI draft couldn't be generated.");
          }
        }
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Couldn't generate the AI draft.");
        setGenerationStoryId("");
        setTrackedGeneration(null);
      }
    });
  };

  const perform = (operation: () => Promise<{ ok: true } | { error: string }>, success: string) => {
    startTransition(async () => {
      const result = await operation();
      setMessage("error" in result ? result.error : success);
      if (!("error" in result)) router.refresh();
    });
  };

  const saveEditorial = () => perform(() => saveDiscoveryEditorial(coverage.cluster.id, {
    verificationStatus,
    confirmedFacts: confirmedFacts.split("\n").map((value) => value.trim()).filter(Boolean),
    unverifiedClaims: unverifiedClaims.split("\n").map((value) => value.trim()).filter(Boolean),
    editorialPriority,
  }), "Editorial verification updated.");

  return (
    <Modal label={`Coverage: ${coverage.cluster.title}`} onClose={onClose} size="wide">
      <div className="coverage-drawer">
        <p className="kicker">Developing story overview</p>
        <div className="story-card-top"><Priority cluster={coverage.cluster} /><span className="status-chip">{coverage.cluster.verificationStatus}</span></div>
        <h2>{coverage.cluster.title}</h2>
        {coverage.cluster.summary && <p>{coverage.cluster.summary}</p>}
        <dl className="story-meta">
          <div><dt>Desk</dt><dd>{coverage.cluster.desk || "Unassigned"}{coverage.cluster.subsection ? ` / ${coverage.cluster.subsection}` : ""}</dd></div>
          <div><dt>Independent sources</dt><dd>{coverage.cluster.sourceCount}</dd></div>
          <div><dt>First reported</dt><dd>{formatDate(coverage.cluster.firstPublishedAt)}</dd></div>
          <div><dt>Last updated</dt><dd>{formatDate(coverage.cluster.lastUpdatedAt)}</dd></div>
        </dl>
        <div className="coverage-section">
          <h3>Coverage timeline and original sources</h3>
          <ol className="coverage-timeline">
            {coverage.articles.map((article) => (
              <li key={article.id}>
                <time>{formatDate(article.publishedAt || article.discoveredAt)}</time>
                <label className="coverage-source-select">
                  <input
                    type="checkbox"
                    checked={selectedSources.includes(article.id)}
                    onChange={(event) => setSelectedSources((current) =>
                      event.target.checked ? [...current, article.id] : current.filter((id) => id !== article.id))}
                  />
                  Use as AI source
                </label>
                <a href={article.url} target="_blank" rel="noreferrer">{article.title}</a>
                <span>{article.sourceName}{article.officialAnnouncement ? " · Official announcement" : ""}{article.syndicatedCopy ? " · Syndicated copy" : ""}</span>
                {article.summary && <p>{article.summary}</p>}
              </li>
            ))}
          </ol>
        </div>
        {coverage.officialAnnouncements.length > 0 && (
          <div className="coverage-section">
            <h3>Official announcements</h3>
            <ul>{coverage.officialAnnouncements.map((article) => <li key={article.id}><a href={article.url} target="_blank" rel="noreferrer">{article.sourceName}: {article.title}</a></li>)}</ul>
          </div>
        )}
        {coverage.publishedArticles.length > 0 && (
          <div className="coverage-section">
            <h3>Related published articles</h3>
            <ul>{coverage.publishedArticles.map((article) => <li key={article.id}><Link href={`/article/${article.slug}`}>{article.title}</Link></li>)}</ul>
          </div>
        )}
        <div className="coverage-section">
          <h3>Editorial verification</h3>
          <label><span>Verification status</span><select value={verificationStatus} onChange={(event) => setVerificationStatus(event.target.value as typeof verificationStatus)}><option value="unverified">Unverified</option><option value="partially-verified">Partially verified</option><option value="verified">Verified</option></select></label>
          <label><span>Confirmed information (one item per line)</span><textarea rows={3} value={confirmedFacts} onChange={(event) => setConfirmedFacts(event.target.value)} /></label>
          <label><span>Unverified information (one item per line)</span><textarea rows={3} value={unverifiedClaims} onChange={(event) => setUnverifiedClaims(event.target.value)} /></label>
          <label><span>Editorial priority (0–5)</span><input type="number" min={0} max={5} value={editorialPriority} onChange={(event) => setEditorialPriority(Number(event.target.value))} /></label>
          <button type="button" className="button outline" onClick={saveEditorial} disabled={busy}>Save verification details</button>
        </div>
        <div className="coverage-section">
          <h3>Assignment and editorial notes</h3>
          <label><span>Assign journalist</span><select value={coverage.cluster.assignedTo?.id ?? ""} onChange={(event) => perform(() => assignDiscoveryStory(coverage.cluster.id, event.target.value), "Assignment updated.")}><option value="">Unassigned</option>{journalists.map((journalist) => <option key={journalist.id} value={journalist.id}>{journalist.name}</option>)}</select></label>
          <form onSubmit={(event) => {
            event.preventDefault();
            if (!note.trim()) return;
            perform(() => addDiscoveryEditorialNote(coverage.cluster.id, note.trim()), "Editorial note added.");
            setNote("");
          }}>
            <label><span>Add editorial note</span><textarea rows={3} value={note} onChange={(event) => setNote(event.target.value)} /></label>
            <button type="submit" className="button outline" disabled={busy || !note.trim()}>Add note</button>
          </form>
          {coverage.notes.length > 0 && <ul className="editorial-notes">{coverage.notes.map((item) => <li key={item.id}><p>{item.note}</p><small>{item.by.name} · {formatDate(item.at)}</small></li>)}</ul>}
        </div>
        <div className="coverage-actions">
          <button
            type="button"
            className="button outline"
            onClick={() => startTransition(async () => {
              const result = await splitDiscoveryCluster(
                coverage.cluster.id,
                selectedSources,
              );
              setMessage("error" in result ? result.error : "Selected coverage split into a new cluster.");
              router.refresh();
            })}
            disabled={busy || selectedSources.length < 2 || selectedSources.length >= coverage.articles.length}
          >
            Split selected coverage into a new cluster
          </button>
          <button
            type="button"
            className="button"
            onClick={generateSelectedDraft}
            disabled={busy || selectedSources.length === 0 || trackedGeneration?.status === "processing"}
          >
            {trackedGeneration?.status === "processing"
              ? "AI draft generating…"
              : busy ? "Working…" : "Generate draft from selected sources"}
          </button>
          <Link className="button outline" href={`/write?discovery=${coverage.articles[0]?.id ?? ""}`}>Create regular draft</Link>
        </div>
        {trackedGeneration && (
          <div className="coverage-ai-generation" role="status" aria-live="polite">
            {trackedGeneration.status === "processing" ? (
              <>
                <div>
                  <strong>AI draft generation in progress</strong>
                  <p>{AI_GENERATION_STAGES[trackedGeneration.stage] ?? "Generating the draft"}…</p>
                </div>
                <progress aria-label="AI draft generation progress" />
              </>
            ) : trackedGeneration.status === "completed" ? (
              <>
                <p><strong>AI draft ready.</strong> You can open it in the editor.</p>
                {trackedGeneration.id && (
                  <Link className="button outline" href={`/write?generation=${encodeURIComponent(trackedGeneration.id)}`}>
                    Open generated draft
                  </Link>
                )}
              </>
            ) : (
              <>
                <p><strong>AI draft {trackedGeneration.status}.</strong> {trackedGeneration.error || "Check the generation result for details."}</p>
                {trackedGeneration.id && (
                  <Link className="button outline" href={`/write?generation=${encodeURIComponent(trackedGeneration.id)}`}>
                    View generation details
                  </Link>
                )}
              </>
            )}
          </div>
        )}
        <p className="compose-hint">AI drafts use only selected source material and source references. An editor must independently fact-check and approve every draft before publication.</p>
        {message && <p className={message.startsWith("Couldn't") ? "form-note error" : "form-note"} role="status">{message}</p>}
      </div>
    </Modal>
  );
}

export default function NewsroomPanels({
  filters,
  clusters,
  topics,
  coverage,
  journalists,
  desks,
  moduleError,
  onCloseCoverage,
}: {
  filters: Filters;
  clusters: StoryCluster[];
  topics: TrendingTopic[];
  coverage: StoryCoverage | null;
  journalists: Array<{ id: string; name: string; role: string }>;
  desks: Section[];
  moduleError: string;
  onCloseCoverage: () => void;
}) {
  const openCoverage = (clusterId: string) => {
    window.location.href = urlFor(filters, { tab: "radar", clusterId });
  };
  return (
    <>
      {moduleError && <p className="form-note error" role="status">{moduleError}</p>}
      {filters.tab === "radar" && <Radar clusters={clusters} journalists={journalists} desks={desks} onOpen={openCoverage} />}
      {filters.tab === "trending" && <Trending topics={topics} filters={filters} desks={desks} />}
      {coverage && <Coverage key={coverage.cluster.id} coverage={coverage} journalists={journalists} onClose={onCloseCoverage} />}
    </>
  );
}
