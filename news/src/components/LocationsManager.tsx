"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createLocation, editLocation, setLocationActive } from "@/app/actions";
import Modal from "@/components/Modal";
import type { LocationEntry } from "@/lib/locations";

export type ManagedLocation = {
  id: string;
  locId: string;
  name: string;
  kind: string;
  parentId?: string;
  active: boolean;
};

const slugify = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

// The /admin/locations manager — extra cities and districts that extend the
// built-in catalogue. Locations are deactivated, not deleted, so stored
// article tags keep resolving.
export default function LocationsManager({
  locations,
  parents,
}: {
  locations: ManagedLocation[];
  // Possible parents: countries, Indian states/UTs and cities (for districts).
  parents: LocationEntry[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<
    { mode: "create" } | { mode: "edit"; row: ManagedLocation } | null
  >(null);
  const [form, setForm] = useState({ name: "", locId: "", idTouched: false, kind: "city", parentId: "" });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const parentName = (id?: string) => parents.find((p) => p.id === id)?.name ?? id ?? "—";

  const openCreate = () => {
    setError(null);
    setForm({ name: "", locId: "", idTouched: false, kind: "city", parentId: "" });
    setEditing({ mode: "create" });
  };

  const openEdit = (row: ManagedLocation) => {
    setError(null);
    setForm({ name: row.name, locId: row.locId, idTouched: true, kind: row.kind, parentId: row.parentId ?? "" });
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
      locId: form.locId || undefined,
      kind: form.kind as "city" | "district",
      parentId: form.parentId,
    };
    if (editing && "row" in editing) {
      run(() => editLocation(editing.row.id, input));
    } else {
      run(async () => {
        const result = await createLocation(input);
        if ("error" in result) return result;
        return { ok: true };
      });
    }
    setEditing(null);
  };

  const needle = query.trim().toLowerCase();
  const visible = locations.filter(
    (row) =>
      !needle ||
      row.name.toLowerCase().includes(needle) ||
      row.locId.toLowerCase().includes(needle) ||
      parentName(row.parentId).toLowerCase().includes(needle),
  );

  return (
    <div className="cat-manager">
      <div className="cat-toolbar">
        <input
          type="search"
          value={query}
          placeholder="Search managed locations"
          aria-label="Search managed locations"
          onChange={(event) => setQuery(event.target.value)}
        />
        <button type="button" className="button" onClick={openCreate}>
          Add location
        </button>
      </div>

      {error && (
        <p className="form-note error" role="alert">
          {error}
        </p>
      )}

      <div className="cat-table" role="table" aria-label="Managed locations">
        <div className="cat-row cat-head" role="row">
          <span>Location</span>
          <span>Status</span>
          <span className="cat-count">Under</span>
          <span className="cat-actions">Actions</span>
        </div>
        {visible.map((row) => (
          <div key={row.id} className={`cat-row${row.active ? "" : " off"}`} role="row">
            <span className="cat-name">
              <span>
                <strong>{row.name}</strong>
                <em>
                  {row.kind} · {row.locId}
                </em>
              </span>
            </span>
            <span className="cat-flags">
              <button
                type="button"
                className={`cat-flag${row.active ? " on" : ""}`}
                aria-pressed={row.active}
                disabled={pending}
                onClick={() => run(() => setLocationActive(row.id, !row.active))}
              >
                {row.active ? "Active" : "Inactive"}
              </button>
            </span>
            <span className="cat-count">{parentName(row.parentId)}</span>
            <span className="cat-actions">
              <button type="button" className="cat-edit" onClick={() => openEdit(row)}>
                Edit
              </button>
            </span>
          </div>
        ))}
        {!visible.length && <p className="side-note">No managed locations match “{query}”.</p>}
      </div>

      {editing && (
        <Modal
          label={"row" in editing ? `Edit ${editing.row.name}` : "New location"}
          onClose={() => setEditing(null)}
        >
          <div className="cat-form">
            <h2>{"row" in editing ? `Edit ${editing.row.name}` : "New location"}</h2>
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
                    locId: current.idTouched
                      ? current.locId
                      : `${current.kind === "district" ? "dist" : "city"}-${slugify(event.target.value)}`.slice(0, 80),
                  }));
                }}
              />
            </label>
            {"row" in editing ? null : (
              <label className="cms-field small">
                <span>Location id</span>
                <input
                  type="text"
                  value={form.locId}
                  maxLength={80}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      idTouched: true,
                      locId: event.target.value.trim().slice(0, 80),
                    }))
                  }
                />
                <small className="compose-hint">
                  Stable id stored on articles — lowercase, hyphenated, e.g. city-pune.
                </small>
              </label>
            )}
            <label className="cms-field small">
              <span>Kind</span>
              <select
                value={form.kind}
                disabled={"row" in editing}
                onChange={(event) =>
                  setForm((current) => ({ ...current, kind: event.target.value }))
                }
              >
                <option value="city">City</option>
                <option value="district">District</option>
              </select>
            </label>
            <label className="cms-field small">
              <span>Under</span>
              <select
                value={form.parentId}
                disabled={"row" in editing}
                onChange={(event) =>
                  setForm((current) => ({ ...current, parentId: event.target.value }))
                }
              >
                <option value="" disabled>
                  Choose a state, UT or country
                </option>
                {parents.map((parent) => (
                  <option key={parent.id} value={parent.id}>
                    {parent.name}
                    {parent.kind === "ut" ? " (UT)" : parent.kind === "state" ? " (state)" : parent.kind === "country" ? " (country)" : ""}
                  </option>
                ))}
              </select>
              <small className="compose-hint">
                Indian cities sit under their state or UT; foreign ones under the
                country; districts under a city or state.
              </small>
            </label>
            <div className="modal-confirm-actions">
              <button type="button" className="button outline" onClick={() => setEditing(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="button"
                onClick={save}
                disabled={pending || !form.name.trim() || !form.parentId}
              >
                {"row" in editing ? "Save changes" : "Create"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
