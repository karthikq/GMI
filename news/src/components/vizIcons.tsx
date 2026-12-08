import type { VizType } from "@/lib/dataviz";

// Compact line icons for the visualization-type picker — one small SVG per
// type, matching the toolbar's stroke-icon style.

const S = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

export const VIZ_ICONS: Record<VizType, React.ReactNode> = {
  comparison: (
    <g {...S}>
      <path d="M4 7h9" strokeWidth="4" />
      <path d="M4 15h14" strokeWidth="4" />
      <path d="M4 5v18" />
    </g>
  ),
  bar: (
    <g {...S}>
      <path d="M4 20h16" />
      <path d="M7 16v-6M12 16V5M17 16v-4" strokeWidth="3.4" />
    </g>
  ),
  barh: (
    <g {...S}>
      <path d="M4 5v15" />
      <path d="M7 8h10M7 13h14M7 18h7" strokeWidth="3" />
    </g>
  ),
  line: (
    <g {...S}>
      <path d="M4 20h16" />
      <path d="m4 15 5-5 4 3 7-8" />
    </g>
  ),
  area: (
    <g {...S}>
      <path d="M4 20h16" />
      <path d="m4 15 5-5 4 3 7-8v15H4z" fill="currentColor" fillOpacity=".18" stroke="none" />
      <path d="m4 15 5-5 4 3 7-8" />
    </g>
  ),
  pie: (
    <g {...S}>
      <circle cx="12" cy="13" r="7" />
      <path d="M12 13V6M12 13l5.5 4" />
    </g>
  ),
  donut: (
    <g {...S}>
      <circle cx="12" cy="13" r="7" />
      <circle cx="12" cy="13" r="2.6" />
      <path d="M12 13V6" />
    </g>
  ),
  stats: (
    <g {...S}>
      <rect x="4" y="6" width="7" height="6" rx="1" />
      <rect x="13" y="6" width="7" height="6" rx="1" />
      <rect x="4" y="14" width="7" height="5" rx="1" />
      <rect x="13" y="14" width="7" height="5" rx="1" />
    </g>
  ),
  beforeAfter: (
    <g {...S}>
      <rect x="3.5" y="7" width="7" height="11" rx="1" />
      <rect x="13.5" y="4" width="7" height="14" rx="1" />
      <path d="M11.5 11h1" strokeDasharray="1.5 2" />
    </g>
  ),
  progress: (
    <g {...S}>
      <rect x="4" y="7" width="16" height="4" rx="2" />
      <rect x="4" y="7" width="9" height="4" rx="2" fill="currentColor" stroke="none" />
      <rect x="4" y="15" width="16" height="4" rx="2" />
      <rect x="4" y="15" width="13" height="4" rx="2" fill="currentColor" stroke="none" />
    </g>
  ),
  timeline: (
    <g {...S}>
      <path d="M7 4v16" />
      <circle cx="7" cy="7" r="1.8" fill="currentColor" />
      <circle cx="7" cy="13" r="1.8" fill="currentColor" />
      <circle cx="7" cy="19" r="1.8" fill="currentColor" />
      <path d="M12 7h8M12 13h8M12 19h8" />
    </g>
  ),
  table: (
    <g {...S}>
      <rect x="3.5" y="5" width="17" height="14" rx="1" />
      <path d="M3.5 9.5h17M3.5 14h17M9.5 9.5V19M15 9.5V19" />
    </g>
  ),
};

export function VizIcon({ type, size = 20 }: { type: VizType; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      {VIZ_ICONS[type]}
    </svg>
  );
}

// Toolbar chart icon.
export function ChartIcon({ size = 15 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <g {...S}>
        <path d="M4 20h16" />
        <path d="M7.5 16v-5M12 16V7M16.5 16v-8" strokeWidth="2.6" />
      </g>
    </svg>
  );
}
