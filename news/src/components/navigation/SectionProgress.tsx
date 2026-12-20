"use client";

import type { CSSProperties } from "react";

type Props = {
  progress: number;
};

export default function SectionProgress({ progress }: Props) {
  return (
    <span
      className="section-navigator-progress"
      aria-hidden="true"
      style={{ "--section-progress": `${progress}%` } as CSSProperties}
    />
  );
}
