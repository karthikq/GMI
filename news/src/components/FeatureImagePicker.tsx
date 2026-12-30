"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import {
  confirmImageSelection,
  fetchMediaLibrary,
  findStoryImages,
  searchFeatureImages,
} from "@/app/actions";
import Modal from "@/components/Modal";
import type { DiscoveryImageCandidate, DiscoveryImageProvider } from "@/lib/discovery";
import { uploadArticleImage } from "@/lib/image";
import type { ImageMeta } from "@/lib/queries";

export type PickedImage = {
  url: string;
  alt: string;
  caption: string;
  credit: string;
  meta: ImageMeta | null;
};

// Stock/archive providers can never be a photograph of the actual news
// event — captions prefill with a "Representative image" label so the page
// never presents one as the real thing.
const STOCK_PROVIDERS = new Set([
  "wikimedia",
  "openverse",
  "nasa",
  "pexels",
  "unsplash",
  "pixabay",
]);

const TABS = [
  { id: "source", label: "Original source" },
  { id: "search", label: "Free image search" },
  { id: "library", label: "Media library" },
  { id: "upload", label: "Upload image" },
] as const;

type Tab = (typeof TABS)[number]["id"];

type FeatureImagePickerProps = {
  // News Discovery story id — enables the Original source tab.
  discoveryId?: string;
  headline: string;
  initialSearchQuery?: string;
  onSearchQueryChange?: (query: string) => void;
  onSelect: (picked: PickedImage) => void;
  onClose: () => void;
};

type LibraryImage = {
  url: string;
  title: string;
  slug: string;
  caption: string;
  credit: string;
  alt: string;
};

const pick = (candidate: DiscoveryImageCandidate, headline: string): PickedImage => ({
  url: candidate.url,
  alt: (candidate.altText || candidate.caption || headline || "Article image").slice(0, 200),
  caption: (
    candidate.caption || (STOCK_PROVIDERS.has(candidate.provider) ? "Representative image." : "")
  ).slice(0, 300),
  credit: (candidate.credit || candidate.providerLabel || "").slice(0, 200),
  meta: {
    ...(candidate.provider ? { provider: candidate.provider } : {}),
    ...(candidate.providerLabel ? { providerLabel: candidate.providerLabel } : {}),
    ...(candidate.sourceUrl ? { sourceUrl: candidate.sourceUrl } : {}),
    ...(candidate.license ? { license: candidate.license } : {}),
    ...(candidate.licenseUrl ? { licenseUrl: candidate.licenseUrl } : {}),
    usageStatus: candidate.reuse === "verified" ? "cleared" : "unverified",
  },
});

function CandidateCard({
  candidate,
  headline,
  busy,
  onSelect,
}: {
  candidate: DiscoveryImageCandidate;
  headline: string;
  busy: boolean;
  onSelect: (picked: PickedImage, candidate: DiscoveryImageCandidate) => void;
}) {
  const verified = candidate.reuse === "verified";
  return (
    <figure className="image-pick-card">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={candidate.url}
        alt={candidate.altText || candidate.caption || headline || "Image candidate"}
        loading="lazy"
        decoding="async"
      />
      <figcaption>
        <span className="image-pick-source">
          {candidate.providerLabel || candidate.provider}
          {candidate.width && candidate.height ? ` · ${candidate.width}×${candidate.height}` : ""}
        </span>
        {candidate.credit && <span className="image-pick-credit">{candidate.credit}</span>}
        {candidate.license && (
          <span className="image-pick-license">
            {candidate.licenseUrl ? (
              <a href={candidate.licenseUrl} target="_blank" rel="noreferrer">
                {candidate.license}
              </a>
            ) : (
              candidate.license
            )}
          </span>
        )}
        <span className={verified ? "status-chip green" : "status-chip amber"}>
          {verified ? "Reuse cleared" : "Rights check needed"}
        </span>
        <button
          type="button"
          className="button small"
          disabled={busy}
          onClick={() => onSelect(pick(candidate, headline), candidate)}
        >
          Use this image
        </button>
      </figcaption>
    </figure>
  );
}

function FeatureImagePickerContent({
  discoveryId,
  headline,
  initialSearchQuery,
  onSearchQueryChange,
  onSelect,
  onClose,
}: FeatureImagePickerProps) {
  const [tab, setTab] = useState<Tab>(discoveryId ? "source" : "search");
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState("");

  const [sourceCandidates, setSourceCandidates] = useState<DiscoveryImageCandidate[] | null>(null);
  const [keywords, setKeywords] = useState<string[]>([]);

  const [query, setQuery] = useState((initialSearchQuery || headline).slice(0, 80));
  const [providers, setProviders] = useState<DiscoveryImageProvider[]>([]);
  const [results, setResults] = useState<DiscoveryImageCandidate[] | null>(null);
  const [searched, setSearched] = useState(false);

  const [library, setLibrary] = useState<LibraryImage[] | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const loadedTabs = useRef(new Set<Tab>());

  useEffect(() => {
    if (loadedTabs.current.has(tab)) return;
    loadedTabs.current.add(tab);
    if (tab === "source" && discoveryId) {
      startTransition(async () => {
        const result = await findStoryImages(discoveryId);
        if ("error" in result) setError(result.error);
        else {
          setSourceCandidates(result.story.imageCandidates ?? []);
          setKeywords(result.keywords);
          setProviders(result.providers);
        }
      });
    } else if (tab === "library") {
      startTransition(async () => {
        const result = await fetchMediaLibrary();
        if ("error" in result) setError(result.error);
        else setLibrary(result.images);
      });
    }
  }, [tab, discoveryId]);

  const runSearch = () => {
    const q = query.trim();
    if (!q) return;
    onSearchQueryChange?.(q);
    setError("");
    setSearched(true);
    startTransition(async () => {
      const result = await searchFeatureImages(q);
      if ("error" in result) setError(result.error);
      else {
        setProviders(result.providers);
        setResults(result.candidates);
      }
    });
  };

  const choose = (picked: PickedImage, candidate: DiscoveryImageCandidate) => {
    // Provider bookkeeping (e.g. Unsplash download ping) — fire and forget.
    if (candidate.downloadUrl || candidate.provider) {
      confirmImageSelection({
        url: candidate.url,
        provider: candidate.provider,
        downloadUrl: candidate.downloadUrl,
      }).catch(() => {});
    }
    onSelect(picked);
  };

  const uploadFile = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 20 * 1024 * 1024) {
      setError("Choose an image under 20 MB.");
      return;
    }
    setError("");
    try {
      const url = await uploadArticleImage(file);
      // Own uploads carry no import provenance — no rights gate applies.
      onSelect({ url, alt: headline.slice(0, 200), caption: "", credit: "", meta: null });
    } catch (err) {
      setError(err instanceof Error ? err.message : "The image couldn't be uploaded. Try again.");
    }
  };

  const disabledProviders = providers.filter((provider) => !provider.enabled);
  const resultGroups =
    results?.reduce<Array<{ id: string; name: string; candidates: DiscoveryImageCandidate[] }>>(
      (groups, candidate) => {
        const id = candidate.provider || "other";
        let group = groups.find((item) => item.id === id);
        if (!group) {
          group = {
            id,
            name:
              providers.find((provider) => provider.id === id)?.name ||
              candidate.providerLabel?.split(" / ")[0] ||
              candidate.provider ||
              "Other sources",
            candidates: [],
          };
          groups.push(group);
        }
        group.candidates.push(candidate);
        return groups;
      },
      [],
    ) ?? [];

  return (
    <Modal label="Choose feature image" onClose={onClose} size="wide" panelClassName="studio-image-picker-modal">
      <div className="image-picker">
        <p className="kicker">Featured image</p>
        <h2>Choose a feature image</h2>

        <div className="image-picker-tabs" role="tablist" aria-label="Image sources">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={tab === item.id ? "image-picker-tab active" : "image-picker-tab"}
              disabled={item.id === "source" && !discoveryId}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        {error && (
          <p className="form-note error" role="alert">
            {error}
          </p>
        )}

        {tab === "source" && (
          <div className="image-picker-pane custom-scrollbar">
            <p className="compose-hint">
              Images from the feed and the original article page. These belong to the
              publisher — picking one marks it <em>unverified</em> until an editor confirms
              reuse rights.
            </p>
            {keywords.length > 0 && (
              <p className="compose-hint">Search keywords suggested: {keywords.join(", ")}</p>
            )}
            {sourceCandidates === null && !error ? (
              <p className="form-note" role="status">
                Scanning the source page and free libraries…
              </p>
            ) : sourceCandidates?.length ? (
              <div className="image-pick-grid">
                {sourceCandidates.map((candidate) => (
                  <CandidateCard
                    key={candidate.url}
                    candidate={candidate}
                    headline={headline}
                    busy={busy}
                    onSelect={choose}
                  />
                ))}
              </div>
            ) : (
              !busy && (
                <p className="form-note">No image candidates found for this story.</p>
              )
            )}
          </div>
        )}

        {tab === "search" && (
          <div className="image-picker-pane custom-scrollbar">
            <form
              className="image-picker-search"
              onSubmit={(event) => {
                event.preventDefault();
                runSearch();
              }}
            >
              <input
                type="search"
                value={query}
                placeholder="Search free image libraries"
                autoComplete="off"
                maxLength={120}
                onChange={(event) => setQuery(event.target.value)}
              />
              <button type="submit" className="button" disabled={busy || !query.trim()}>
                {busy ? "Searching…" : "Search"}
              </button>
            </form>
            {disabledProviders.length > 0 && (
              <p className="compose-hint">
                Not configured:{" "}
                {disabledProviders
                  .map((provider) => provider.name)
                  .join(", ")}
                .
              </p>
            )}
            {resultGroups.length ? (
              <div className="image-pick-provider-groups">
                {resultGroups.map((group) => (
                  <details className="image-pick-provider-group" key={group.id} open>
                    <summary>
                      <span>{group.name}</span>
                      <span className="image-pick-provider-count">
                        {group.candidates.length} {group.candidates.length === 1 ? "image" : "images"}
                      </span>
                    </summary>
                    <div className="image-pick-grid">
                      {group.candidates.map((candidate) => (
                        <CandidateCard
                          key={`${candidate.provider}:${candidate.url}`}
                          candidate={candidate}
                          headline={headline}
                          busy={busy}
                          onSelect={choose}
                        />
                      ))}
                    </div>
                  </details>
                ))}
              </div>
            ) : searched && !busy && !error ? (
              <p className="form-note">No results — try different keywords.</p>
            ) : null}
          </div>
        )}

        {tab === "library" && (
          <div className="image-picker-pane custom-scrollbar">
            {library === null && !error ? (
              <p className="form-note" role="status">
                Loading the media library…
              </p>
            ) : library?.length ? (
              <div className="image-pick-grid">
                {library.map((item) => (
                  <figure className="image-pick-card" key={item.url}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={item.url} alt={item.alt || item.title} loading="lazy" decoding="async" />
                    <figcaption>
                      <span className="image-pick-source">{item.title || item.slug}</span>
                      {item.credit && <span className="image-pick-credit">{item.credit}</span>}
                      <button
                        type="button"
                        className="button small"
                        disabled={busy}
                        onClick={() =>
                          onSelect({
                            url: item.url,
                            alt: item.alt || item.title,
                            caption: item.caption,
                            credit: item.credit,
                            // Our own hosted file — reuse is already ours.
                            meta: { usageStatus: "cleared", provider: "media-library" },
                          })
                        }
                      >
                        Use this image
                      </button>
                    </figcaption>
                  </figure>
                ))}
              </div>
            ) : (
              <p className="form-note">No published story images yet.</p>
            )}
          </div>
        )}

        {tab === "upload" && (
          <div className="image-picker-pane custom-scrollbar">
            <p className="compose-hint">
              Upload an image the desk owns or is licensed to use. It goes straight to the
              media host and stays with the story.
            </p>
            <button
              type="button"
              className="button outline"
              disabled={busy}
              onClick={() => fileInput.current?.click()}
            >
              Choose file
            </button>
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              hidden
              onChange={(event) => {
                uploadFile(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </div>
        )}

        <div className="modal-confirm-actions">
          <button type="button" className="button outline" onClick={onClose} disabled={busy}>
            Cancel
          </button>
        </div>
      </div>
    </Modal>
  );
}

export default function FeatureImagePicker(props: FeatureImagePickerProps) {
  return <FeatureImagePickerContent key={props.headline} {...props} />;
}
