"use client";

// Premium Plus admin controls — feature toggles, the TTS configuration form
// and archive-collection management. All mutations go through the admin-only
// server actions in /admin/premium-plus/actions.
import { useActionState, useState, useTransition } from "react";
import {
  removeCollection,
  saveAudioConfig,
  saveCollection,
  togglePremiumFeature,
} from "@/app/admin/premium-plus/actions";
import type { AudioConfig } from "@/lib/audio/config";
import type { ArchiveCollectionDoc } from "@/lib/db";

export function FeatureToggle({ feature, label, enabled }: { feature: string; label: string; enabled: boolean }) {
  const [state, action, pending] = useActionState(togglePremiumFeature, null);
  return (
    <form action={action} className="pp-toggle">
      <input type="hidden" name="feature" value={feature} />
      <input type="hidden" name="enabled" value={enabled ? "0" : "1"} />
      <span className="pp-toggle-label">{label}</span>
      <span className={`pp-state ${enabled ? "on" : "off"}`}>{enabled ? "On" : "Off"}</span>
      <button type="submit" className="button ghost" disabled={pending}>
        {enabled ? "Disable" : "Enable"}
      </button>
      {state && !state.ok && (
        <p className="form-note error" role="alert">
          {state.message}
        </p>
      )}
    </form>
  );
}

export function AudioConfigForm({ config }: { config: AudioConfig }) {
  const [state, action, pending] = useActionState(saveAudioConfig, null);
  return (
    <form action={action} className="pp-audio-form">
      <label className="pp-check">
        <input type="checkbox" name="enabled" defaultChecked={config.enabled} />
        Enable article audio
      </label>
      <div className="pp-grid">
        <label>
          <span>Provider</span>
          <select name="provider" defaultValue={config.provider}>
            <option value="google">Google Cloud TTS</option>
            <option value="custom">Custom HTTP endpoint</option>
            <option value="kokoro">Kokoro (local, free)</option>
          </select>
        </label>
        <label>
          <span>Voice</span>
          <input type="text" name="voice" defaultValue={config.voice} placeholder="e.g. en-IN-Wavenet-A or af_heart" maxLength={80} />
        </label>
        <label>
          <span>Language</span>
          <input type="text" name="language" defaultValue={config.language} maxLength={16} />
        </label>
        <label>
          <span>Speed</span>
          <input type="number" name="speed" defaultValue={config.speed} min={0.25} max={4} step={0.05} />
        </label>
        <label>
          <span>Monthly character budget (0 = unlimited)</span>
          <input type="number" name="monthlyCharBudget" defaultValue={config.monthlyCharBudget} min={0} step={1000} />
        </label>
      </div>
      <label className="pp-check">
        <input type="checkbox" name="autoGenerate" defaultChecked={config.autoGenerate} />
        Generate automatically when a story is approved
      </label>
      <button type="submit" className="button" disabled={pending}>
        {pending ? "Saving…" : "Save audio settings"}
      </button>
      {state && (
        <p className={state.ok ? "form-note ok" : "form-note error"} role="status">
          {state.message}
        </p>
      )}
      <p className="form-note">
        Provider credentials come from environment variables (GOOGLE_TTS_API_KEY or
        AUDIO_TTS_ENDPOINT/AUDIO_TTS_API_KEY) — they are never stored here.
      </p>
    </form>
  );
}

type CollectionRow = ArchiveCollectionDoc & { id: string };

export function CollectionManager({ collections }: { collections: CollectionRow[] }) {
  const [state, action, pending] = useActionState(saveCollection, null);
  const [kind, setKind] = useState<"curated" | "on-this-day">("curated");
  const [pendingDelete, startDelete] = useTransition();
  const [deleteError, setDeleteError] = useState<string | null>(null);

  return (
    <div className="pp-collections">
      <form action={action} className="pp-collection-form">
        <h3>New collection</h3>
        <div className="pp-grid">
          <label>
            <span>Name</span>
            <input type="text" name="name" required maxLength={120} />
          </label>
          <label>
            <span>Kind</span>
            <select name="kind" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
              <option value="curated">Curated stories</option>
              <option value="on-this-day">On This Day</option>
            </select>
          </label>
          <label className="pp-wide">
            <span>Description</span>
            <input type="text" name="description" maxLength={300} />
          </label>
          {kind === "curated" ? (
            <label className="pp-wide">
              <span>Story slugs (comma or space separated)</span>
              <input type="text" name="slugs" required placeholder="story-one, story-two" />
            </label>
          ) : (
            <>
              <label>
                <span>Month (1–12)</span>
                <input type="number" name="month" min={1} max={12} required />
              </label>
              <label>
                <span>Day (1–31)</span>
                <input type="number" name="day" min={1} max={31} required />
              </label>
            </>
          )}
          <label className="pp-check">
            <input type="checkbox" name="premiumOnly" />
            Premium Plus only
          </label>
        </div>
        <button type="submit" className="button" disabled={pending}>
          {pending ? "Saving…" : "Create collection"}
        </button>
        {state && (
          <p className={state.ok ? "form-note ok" : "form-note error"} role="status">
            {state.message}
          </p>
        )}
      </form>

      <ul className="pp-collection-list">
        {collections.map((collection) => (
          <li key={collection.id}>
            <div>
              <strong>{collection.name}</strong>
              <span className="pp-collection-meta">
                {collection.kind === "on-this-day"
                  ? `On This Day · ${collection.month}/${collection.day}`
                  : `Curated · ${collection.slugs?.length ?? 0} stories`}
                {collection.premiumOnly ? " · Premium Plus only" : ""}
                {collection.active === false ? " · inactive" : ""}
              </span>
            </div>
            <button
              type="button"
              className="button ghost"
              disabled={pendingDelete}
              onClick={() => {
                setDeleteError(null);
                startDelete(async () => {
                  const result = await removeCollection(collection.id);
                  if (!result.ok) setDeleteError(result.message);
                });
              }}
            >
              Remove
            </button>
          </li>
        ))}
        {!collections.length && <li>No collections yet.</li>}
      </ul>
      {deleteError && (
        <p className="form-note error" role="alert">
          {deleteError}
        </p>
      )}
    </div>
  );
}
