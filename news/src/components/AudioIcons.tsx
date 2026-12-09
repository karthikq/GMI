// Outline icons for the article audio player — same stroke-only Feather
// style as src/components/account/icons.tsx (24px viewBox, 1.8px strokes).

export type AudioIconProps = { className?: string };

export const HeadphonesIcon = ({ className }: AudioIconProps) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path
      d="M4 14v-2a8 8 0 0 1 16 0v2"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
    <rect
      x="3"
      y="13.5"
      width="4.4"
      height="6.5"
      rx="2"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
    />
    <rect
      x="16.6"
      y="13.5"
      width="4.4"
      height="6.5"
      rx="2"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
    />
  </svg>
);

export const LockIcon = ({ className }: AudioIconProps) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <rect
      x="4.5"
      y="10.5"
      width="15"
      height="9.5"
      rx="1.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
    />
    <path
      d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
    <circle cx="12" cy="15.2" r="1.3" fill="currentColor" />
  </svg>
);
