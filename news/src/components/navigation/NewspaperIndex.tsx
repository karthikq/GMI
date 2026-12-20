"use client";

import type { CompassSection } from "../useCompassNavigation";

type Props = {
  sections: CompassSection[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onClose: () => void;
};

export default function NewspaperIndex({
  sections,
  activeId,
  onSelect,
  onClose,
}: Props) {
  return (
    <section id="newspaper-index" className="newspaper-index" aria-labelledby="newspaper-index-heading">
      <header className="newspaper-index-header">
        <div>
          <p className="newspaper-index-masthead">GOOD MORNING INDIAN</p>
          <p className="newspaper-index-edition">Today&apos;s Edition</p>
        </div>
        <button
          type="button"
          className="newspaper-index-close"
          aria-label="Close edition index"
          onClick={onClose}
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="m5 5 10 10M15 5 5 15" />
          </svg>
        </button>
      </header>
      <div className="newspaper-index-rule" aria-hidden="true" />
      <h2 id="newspaper-index-heading" className="newspaper-index-title">
        EXPLORE THIS EDITION
      </h2>
      <ol className="newspaper-index-list">
        {sections.map((section, index) => {
          const current = section.id === activeId;
          return (
            <li key={section.id}>
              <button
                type="button"
                className={`newspaper-index-row${current ? " is-current" : ""}`}
                aria-current={current ? "location" : undefined}
                aria-label={`Go to section ${String(index + 1).padStart(2, "0")}: ${section.label}`}
                onClick={() => onSelect(section.id)}
              >
                <span className="newspaper-index-number">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="newspaper-index-name">{section.label}</span>
                <span className="newspaper-index-leader" aria-hidden="true" />
                <svg className="newspaper-index-arrow" viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M4 10h11m-5-5 5 5-5 5" />
                </svg>
              </button>
            </li>
          );
        })}
      </ol>
      <footer className="newspaper-index-footer">
        <span>{sections.length} {sections.length === 1 ? "section" : "sections"}</span>
        <span>Select a section to jump</span>
      </footer>
    </section>
  );
}
