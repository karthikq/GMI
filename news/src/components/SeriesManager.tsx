"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createSeries, editSeries, setSeriesActive } from "@/app/actions";
import Modal from "@/components/Modal";

export type SeriesRow = {
  id: string;
  slug: string;
  name: string;
  description?: string;
  active: boolean;
  storyCount: number;
};

const slugify = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

// The /admin/series manager — editorial series a story can be filed under.
// Series are deactivated, never deleted, so existing story links keep working.
export default function SeriesManager({ series }: { series: SeriesRow[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<{ mode: "create" } | { mode: "edit"; row: SeriesRow } | null>(
    null,
  );
  const [form, setForm] = useState({ name: "", slug: "", slugTouched: false, description: "" });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const openCreate = () => {
    setError(null);
    setForm({ name: "", slug: "", slugTouched: false, description: "" });
    setEditing({ mode: "create" });
  };

  const openEdit = (row: SeriesRow) => {
    setError(null);
    setForm({ name: row.name, slug: row.slug, slugTouched: true, description: row.description ?? "" });
    setEditing({ mode: "edit", row });
  };

  const run = (work: () => Promise<{ ok?: true; error?: string }>) => {
    setError(null);
    startTransition(async () => {
      const result = await work();
      if ("error" in result) setError(result.error ?? "Something went wrong.");
      else router.refresh();
    });
  };

  const save = () => {
    const input = {
      name: form.name,
      slug: form.slug || undefined,
      description: form.description,
    };
    if (editing && "row" in editing) {
      run(() => editSeries(editing.row.id, input));
    } else {
      run(async () => {
        const result = await createSeries(input);
        if ("error" in result) return result;
        return { ok: true };
      });
    }
    setEditing(null);
  };

  const needle = query.trim().toLowerCase();
  const visible = series.filter(
    (row) =>
      !needle ||
      row.name.toLowerCase().includes(needle) ||
      row.slug.toLowerCase().includes(needle),
  );

  return (
    <div className="cat-manager">
      <div className="cat-toolbar">
        <input
          type="search"
          value={query}
          placeholder="Search series"
          aria-label="Search series"
          onChange={(event) => setQuery(event.target.value)}
        />
        <button type="button" className="button" onClick={openCreate}>
          Add series
        </button>
      </div>

      {error && (
        <p className="form-note error" role="alert">
          {error}
        </p>
      )}

      <div className="cat-table" role="table" aria-label="Series">
        <div className="cat-row cat-head" role="row">
          <span>Series</span>
          <span>Status</span>
          <span className="cat-count">Stories</span>
          <span className="cat-actions">Actions</span>
        </div>
        {visible.map((row) => (
          <div key={row.id} className={`cat-row${row.active ? "" : " off"}`} role="row">
            <span className="cat-name">
              <span>
                <strong>{row.name}</strong>
                <em>
                  /series/{row.slug}
                  {row.description ? ` — ${row.description}` : ""}
                </em>
              </span>
            </span>
            <span className="cat-flags">
              <button
                type="button"
                className={`cat-flag${row.active ? " on" : ""}`}
                aria-pressed={row.active}
                disabled={pending}
                onClick={() => run(() => setSeriesActive(row.id, !row.active))}
              >
                {row.active ? "Active" : "Inactive"}
              </button>
            </span>
            <span className="cat-count">{row.storyCount}</span>
            <span className="cat-actions">
              <button type="button" className="cat-edit" onClick={() => openEdit(row)}>
                Edit
              </button>
            </span>
          </div>
        ))}
        {!visible.length && <p className="side-note">No series match “{query}”.</p>}
      </div>

      {editing && (
        <Modal
          label={"row" in editing ? `Edit ${editing.row.name}` : "New series"}
          onClose={() => setEditing(null)}
        >
          <div className="cat-form">
            <h2>{"row" in editing ? `Edit ${editing.row.name}` : "New series"}</h2>
            <label className="cms-field small">
              <span>Name</span>
              <input
                type="text"
                value={form.name}
                maxLength={80}
                onChange={(event) => {
                  setForm((current) => ({
                    ...current,
                    name: event.target.value,
                    slug: current.slugTouched ? current.slug : slugify(event.target.value).slice(0, 80),
                  }));
                }}
              />
            </label>
            <label className="cms-field small">
              <span>Slug</span>
              <input
                type="text"
                value={form.slug}
                maxLength={80}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    slugTouched: true,
                    slug: slugify(event.target.value).slice(0, 80),
                  }))
                }
              />
              <small className="compose-hint">/series/{form.slug || "…"}</small>
            </label>
            <label className="cms-field small">
              <span>Description</span>
              <textarea
                value={form.description}
                maxLength={300}
                rows={2}
                placeholder="What the series follows — shown on its landing page"
                onChange={(event) =>
                  setForm((current) => ({ ...current, description: event.target.value }))
                }
              />
            </label>
            <div className="modal-confirm-actions">
              <button type="button" className="button outline" onClick={() => setEditing(null)}>
                Cancel
              </button>
              <button type="button" className="button" onClick={save} disabled={pending || !form.name.trim()}>
                {"row" in editing ? "Save changes" : "Create"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
