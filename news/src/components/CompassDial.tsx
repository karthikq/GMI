"use client";

import type {
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  RefObject,
} from "react";

type Props = {
  expanded: boolean;
  angle: number;
  buttonRef: RefObject<HTMLButtonElement | null>;
  onClick: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerUp: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerCancel: (event: ReactPointerEvent<HTMLButtonElement>) => void;
};

export default function CompassDial({
  expanded,
  angle,
  buttonRef,
  onClick,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
}: Props) {
  return (
    <button
      ref={buttonRef}
      type="button"
      className="news-compass-button"
      aria-label={expanded ? "Close News Compass" : "Open News Compass"}
      aria-expanded={expanded}
      aria-controls="news-compass-dialog"
      onClick={onClick}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
    >
      <svg
        className="news-compass-dial"
        viewBox="0 0 64 64"
        aria-hidden="true"
        style={{ transform: `rotate(${angle}deg)` }}
      >
        <circle cx="32" cy="32" r="29" fill="none" stroke="currentColor" strokeOpacity=".32" />
        <circle cx="32" cy="32" r="25" fill="none" stroke="currentColor" strokeOpacity=".22" />
        {Array.from({ length: 24 }, (_, index) => (
          <line
            key={index}
            x1="32"
            y1="5"
            x2="32"
            y2={index % 3 === 0 ? 11 : 8}
            transform={`rotate(${index * 15} 32 32)`}
            stroke="currentColor"
            strokeOpacity={index % 3 === 0 ? ".92" : ".46"}
            strokeWidth={index % 3 === 0 ? "1.5" : "1"}
          />
        ))}
        <path d="M32 10 43 50 32 42 21 50Z" fill="currentColor" />
        <path d="m32 22-5 17 5-3 5 3Z" fill="var(--color-brand-crimson)" />
        <circle cx="32" cy="32" r="2.2" fill="currentColor" />
      </svg>
      <span className="sr-only">
        {expanded ? "Close News Compass" : "Open News Compass"}
      </span>
    </button>
  );
}
