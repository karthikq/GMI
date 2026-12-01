"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { previewEditorsPicks, saveEditorsPicks, searchArticles } from "@/app/actions";
import type { Article } from "@/lib/api";
import { EDITORS_PICKS_LIMIT } from "@/lib/editorsPicks";

type Pick = { slug: string; title: string; sectionName: string };

// The /admin/editors-picks editor — enable the homepage strip, search for
// stories, arrange them, preview and save. Only slugs are persisted.
export default function EditorsPicksManager({
  initialEnabled,
  initialPicks,
}: {
  initialEnabled: boolean;
  initialPicks: Pick[];
}) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(initialEnabled);
  const [picks, setPicks] = useState<Pick[]>(initialPicks);
  const [dirty, setDirty] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Pick[]>([]);
  const [searching, setSearching] = useState(false);
  const [preview, setPreview] = useState<Article[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [pending, startTransition] = useTransition();
  const searchSeq = useRef(0);

  // Debounced live search over published stories; stale responses are dropped.
  useEffect(() => {
    const term = query.trim();
    if (!term) return;
    const seq = (searchSeq.current += 1);
    const timer = setTimeout(async () => {
      setSearching(true);
      const found = await searchArticles(term);
      if (seq !== searchSeq.current) return;
      setSearching(false);
      setResults(found);
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  const addPick = (pick: Pick) => {
    setError(null);
    if (picks.some((item) => item.slug === pick.slug)) return;
    if (picks.length >= EDITORS_PICKS_LIMIT) {
      setError(`Up to ${EDITORS_PICKS_LIMIT} stories can be picked.`);
      return;
    }
    setPicks((current) => [...current, pick]);
    setDirty(true);
  };

  const removePick = (index: number) => {
    setPicks((current) => current.filter((_, i) => i !== index));
    setDirty(true);
  };

  const movePick = (from: number, to: number) => {
    setPicks((current) => {
      const next = [...current];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
    setDirty(true);
  };

  const save = () =>
    startTransition(async () => {
      setError(null);
      setMessage(null);
      const result = await saveEditorsPicks({ enabled, slugs: picks.map((pick) => pick.slug) });
      if ("error" in result) setError(result.error);
      else {
        setMessage("Editor's picks saved.");
        setDirty(false);
        router.refresh();
      }
    });

  const runPreview = () =>
    startTransition(async () => {
      setError(null);
      const result = await previewEditorsPicks(picks.map((pick) => pick.slug));
      if (!Array.isArray(result)) setError(result.error);
      else setPreview(result);
    });

  return (
    <div className="epm">
      <div className="lm-toolbar">
        <label className="cms-switch">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(event) => {
              setEnabled(event.target.checked);
              setDirty(true);
            }}
          />
          <span className="switch" aria-hidden="true" />
          <span>
            Show on the homepage <em>The first three picks appear below the top stories</em>
          </span>
        </label>
        <div className="lm-actions">
          <button type="button" className="button outline" onClick={runPreview} disabled={pending || !picks.length}>
            Preview
          </button>
          <button type="button" className="button" onClick={save} disabled={pending || !dirty}>
            Save picks
          </button>
        </div>
      </div>

      {error && (
        <p className="form-note error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="form-note" role="status">
          {message}
        </p>
      )}

      <div className="epm-cols">
        <section aria-label="Selected stories">
          <div className="section-head">
            <h2>Picked stories</h2>
            <span className="side-note">
              {picks.length} of {EDITORS_PICKS_LIMIT}
            </span>
          </div>
          {picks.length ? (
            <ol className="epm-list">
              {picks.map((pick, index) => (
                <li
                  key={pick.slug}
                  className={`epm-item${dragIndex === index ? " dragging" : ""}`}
                  draggable
                  onDragStart={() => setDragIndex(index)}
                  onDragEnd={() => setDragIndex(null)}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    if (dragIndex !== null && dragIndex !== index) movePick(dragIndex, index);
                    setDragIndex(null);
                  }}
                >
                  <span className="lm-grip" aria-hidden="true" title="Drag to reorder">
                    ⠿
                  </span>
                  <span className="lm-ord">#{index + 1}</span>
                  <span className="epm-item-title">
                    <strong>{pick.title}</strong>
                    <em>{pick.sectionName}</em>
                  </span>
                  <span className="lm-block-tools">
                    <button
                      type="button"
                      className="cat-move"
                      aria-label="Move up"
                      disabled={index === 0}
                      onClick={() => movePick(index, index - 1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="cat-move"
                      aria-label="Move down"
                      disabled={index === picks.length - 1}
                      onClick={() => movePick(index, index + 1)}
                    >
                      ↓
                    </button>
                    <button type="button" className="cat-delete" onClick={() => removePick(index)}>
                      Remove
                    </button>
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="side-note">No stories picked yet — search below to add some.</p>
          )}
        </section>

        <section aria-label="Search stories">
          <div className="section-head">
            <h2>Add stories</h2>
          </div>
          <label className="cms-field small">
            <span>Search published stories</span>
            <input
              type="search"
              value={query}
              placeholder="Headline or standfirst…"
              onChange={(event) => {
                const value = event.target.value;
                setQuery(value);
                // Clearing the box resets the results immediately instead of
                // waiting for the debounce.
                if (!value.trim()) {
                  setResults([]);
                  setSearching(false);
                }
              }}
            />
          </label>
          {searching && <p className="side-note">Searching…</p>}
          {!searching && query.trim() && !results.length && (
            <p className="side-note">No published stories match.</p>
          )}
          <ul className="epm-results">
            {results.map((result) => {
              const added = picks.some((pick) => pick.slug === result.slug);
              return (
                <li key={result.slug} className="epm-result">
                  <span className="epm-item-title">
                    <strong>{result.title}</strong>
                    <em>{result.sectionName}</em>
                  </span>
                  <button
                    type="button"
                    className="button outline small"
                    disabled={added}
                    onClick={() => addPick(result)}
                  >
                    {added ? "Added" : "Add"}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <section className="lm-preview-wrap" aria-label="Preview">
        <div className="section-head">
          <h2>Preview</h2>
        </div>
        {preview ? (
          <>
            <div className="ep-list">
              {preview.map((article) => (
                <article key={article.slug} className="ep-card">
                  <span className="card-image" aria-hidden="true">
                    {/* Remote hosted photos; next/image gains nothing here. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={article.image} alt="" loading="lazy" />
                  </span>
                  <span className="ep-desk">{article.subsectionName ?? article.sectionName}</span>
                  <h3>{article.title}</h3>
                  <p className="ep-dek">{article.dek}</p>
                  <p className="ep-meta">
                    <span>By {article.author}</span>
                    <span>{article.readMinutes} min read</span>
                  </p>
                </article>
              ))}
            </div>
            {preview.length < picks.length && (
              <p className="side-note">
                {picks.length - preview.length} picked{" "}
                {picks.length - preview.length === 1 ? "story is" : "stories are"} not yet published —
                {picks.length - preview.length === 1 ? " it" : " they"} won&apos;t appear on the site.
              </p>
            )}
            <p className="side-note">
              Readers see the first three on the homepage; the rest live on{" "}
              <Link href="/editors-picks">/editors-picks</Link>.
            </p>
          </>
        ) : (
          <p className="side-note">
            Press “Preview” to render the picked stories as they&apos;ll appear.
          </p>
        )}
      </section>
    </div>
  );
}
