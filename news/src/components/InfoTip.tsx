import type { ReactNode } from "react";

// A small ⓘ marker that reveals an explanatory card on hover or keyboard
// focus — pure CSS, so it needs no client behaviour.
export default function InfoTip({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <span className="info-tip" tabIndex={0} role="note" aria-label={label}>
      <i aria-hidden="true">i</i>
      <span className="info-tip-card">{children}</span>
    </span>
  );
}
