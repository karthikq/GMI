"use client";

import type {
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import type { CompassSection } from "./useCompassNavigation";

type Props = {
  sections: CompassSection[];
  selectedIndex: number;
  radius: number;
  onSelect: (
    id: string,
    rotation: number,
    event: ReactMouseEvent<HTMLButtonElement>,
  ) => void;
  onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerUp: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => void;
};

const modulo = (value: number, total: number) => ((value % total) + total) % total;

export default function OrbitalSectionLabels({
  sections,
  selectedIndex,
  radius,
  onSelect,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
}: Props) {
  if (!sections.length) return null;

  const visibleCount = Math.min(5, sections.length);
  const selectedSlot = Math.floor(visibleCount / 2);
  const labels = Array.from({ length: visibleCount }, (_, slot) => {
    const offset = slot - selectedSlot;
    const index = modulo(selectedIndex + offset, sections.length);
    const angle = ((225 + offset * 22.5) * Math.PI) / 180;
    return {
      section: sections[index],
      index,
      offset,
      left: Math.cos(angle) * radius,
      top: Math.sin(angle) * radius,
    };
  });

  return (
    <>
      <div className="news-compass-guide news-compass-guide-outer" aria-hidden="true" />
      <div className="news-compass-guide news-compass-guide-inner" aria-hidden="true" />
      <nav className="news-compass-labels" aria-label="Homepage sections">
        {labels.map(({ section, index, offset, left, top }) => (
          <button
            key={section.id}
            type="button"
            className="news-compass-label"
            data-distance={Math.abs(offset)}
            aria-current={index === selectedIndex ? "location" : undefined}
            aria-label={`${section.label}, section ${index + 1} of ${sections.length}`}
            title={section.label}
            onClick={(event) => onSelect(section.id, offset, event)}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerCancel}
            style={{
              left: `calc(100% - ${32 - left}px)`,
              top: `calc(100% - ${32 - top}px)`,
            }}
          >
            <span>{section.label}</span>
          </button>
        ))}
      </nav>
      <div className="news-compass-readout" aria-live="polite" aria-atomic="true">
        <strong>{String(selectedIndex + 1).padStart(2, "0")}</strong>
        <span aria-hidden="true">/</span>
        <span>{String(sections.length).padStart(2, "0")}</span>
      </div>
      <p className="news-compass-instruction">Drag to explore</p>
    </>
  );
}
