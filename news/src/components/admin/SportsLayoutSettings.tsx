"use client";

import type { SportsExploreConfig } from "@/lib/layouts";
import {
  SPORTS_SUBSECTIONS,
} from "@/lib/sports/sections";
import SportsAssetUpload from "./SportsAssetUpload";

export default function SportsLayoutSettings({
  subsection,
  heroBanner,
  explore,
  onExploreChange,
  onHeroBannerChange,
}: {
  subsection?: { name: string; slug: string };
  heroBanner?: string;
  explore: SportsExploreConfig;
  onExploreChange: (config: SportsExploreConfig) => void;
  onHeroBannerChange: (url: string) => void;
}) {
  if (subsection) {
    return (
      <section className="lm-sports-directory">
        <div className="section-head">
          <h2>{subsection.name} hero banner</h2>
        </div>
        <p className="side-note">
          Upload an image the newsroom owns or is licensed to use. It is converted to WebP and stored with the site.
        </p>
        <SportsAssetUpload
          assetKey={`hero-${subsection.slug}`}
          onUploaded={onHeroBannerChange}
        />
        {heroBanner && <p className="side-note">Current banner: {heroBanner}</p>}
      </section>
    );
  }

  const move = (index: number, offset: number) => {
    const next = [...explore.order];
    const target = index + offset;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    onExploreChange({ ...explore, order: next });
  };

  return (
    <section className="lm-sports-directory">
      <div className="section-head">
        <h2>Explore Sports directory</h2>
      </div>
      <div className="lm-fields">
        <label className="cms-switch">
          <input
            type="checkbox"
            checked={explore.visible}
            onChange={(event) => onExploreChange({ ...explore, visible: event.target.checked })}
          />
          <span className="switch" aria-hidden="true" />
          <span>Show Explore Sports</span>
        </label>
        <label className="cms-field small">
          <span>Initially visible sports</span>
          <input
            type="number"
            min={1}
            max={32}
            value={explore.initiallyVisible}
            onChange={(event) => onExploreChange({
              ...explore,
              initiallyVisible: Number(event.target.value),
            })}
          />
        </label>
        <label className="cms-field small">
          <span>Card height (px)</span>
          <input
            type="number"
            min={130}
            max={260}
            value={explore.cardHeight}
            onChange={(event) => onExploreChange({
              ...explore,
              cardHeight: Number(event.target.value),
            })}
          />
        </label>
        <label className="cms-field small">
          <span>Grid columns</span>
          <select
            value={explore.columns}
            onChange={(event) => onExploreChange({
              ...explore,
              columns: Number(event.target.value) === 2 ? 2 : 3,
            })}
          >
            <option value={3}>Three columns</option>
            <option value={2}>Two columns</option>
          </select>
        </label>
        <label className="cms-switch">
          <input
            type="checkbox"
            checked={explore.showAllButton}
            onChange={(event) => onExploreChange({
              ...explore,
              showAllButton: event.target.checked,
            })}
          />
          <span className="switch" aria-hidden="true" />
          <span>Show “Explore all sports” button</span>
        </label>
      </div>
      <p className="side-note">
        Images are stored as WebP. Upload only images the newsroom owns or has permission to publish.
      </p>
      <ol className="sports-layout-sport-order" aria-label="Sport card display order and background images">
        {explore.order.map((slug, index) => {
          const sport = SPORTS_SUBSECTIONS.find((item) => item.slug === slug);
          if (!sport) return null;
          return (
            <li key={slug}>
              <span className="sports-layout-sport-name">{sport.name}</span>
              <div className="sports-layout-order-actions">
                <button type="button" className="button outline small" disabled={index === 0} onClick={() => move(index, -1)} aria-label={`Move ${sport.name} up`}>↑</button>
                <button type="button" className="button outline small" disabled={index === explore.order.length - 1} onClick={() => move(index, 1)} aria-label={`Move ${sport.name} down`}>↓</button>
              </div>
              <span className="sports-layout-image">
                {explore.backgroundImages[slug] ?? `/sports/${slug}.webp`}
              </span>
              <SportsAssetUpload
                assetKey={`card-${slug}`}
                onUploaded={(url) => onExploreChange({
                  ...explore,
                  backgroundImages: { ...explore.backgroundImages, [slug]: url },
                })}
              />
            </li>
          );
        })}
      </ol>
    </section>
  );
}
