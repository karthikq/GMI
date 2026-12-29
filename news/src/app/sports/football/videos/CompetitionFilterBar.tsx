"use client";

import { useMemo, useState } from "react";
import styles from "./CompetitionFilterBar.module.css";

export type CompetitionOption = { value: string; label: string };

const SHORT_LABELS: Record<string, string> = {
  "premier league": "Premier League",
  "champions league": "Champions League",
  "uefa champions league": "Champions League",
  "fa cup": "FA Cup",
  "serie a": "Serie A",
  "ligue 1": "Ligue 1",
  "bundesliga": "Bundesliga",
  "la liga": "La Liga",
};

export function competitionLabel(value: string) {
  const normalized = value.trim();
  return SHORT_LABELS[normalized.toLowerCase()] ?? normalized;
}

export default function CompetitionFilterBar({
  competitions,
  value,
  onChange,
}: {
  competitions: string[];
  value: string;
  onChange: (value: string) => void;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const options = useMemo<CompetitionOption[]>(() => [
    { value: "all", label: "All Competitions" },
    ...competitions.map((competition) => ({ value: competition, label: competitionLabel(competition) })),
  ], [competitions]);
  const primary = options.slice(0, 8);
  const remaining = options.slice(8);
  const selectedOutsidePrimary = remaining.some((option) => option.value === value);

  return (
    <div className={styles.filterWrap}>
      <div className={styles.fade} aria-hidden="true" />
      <div className={styles.row} role="group" aria-label="Filter by competition">
        {primary.map((option) => (
          <button
            type="button"
            key={option.value}
            className={value === option.value ? styles.active : ""}
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
        {remaining.length > 0 && (
          <div className={styles.more}>
            <button type="button" className={selectedOutsidePrimary ? styles.active : ""}
              aria-expanded={moreOpen} onClick={() => setMoreOpen((open) => !open)}>
              + More ▾
            </button>
            {moreOpen && (
              <div className={styles.popover} role="menu">
                {remaining.map((option) => (
                  <button type="button" key={option.value} role="menuitem"
                    aria-pressed={value === option.value}
                    onClick={() => { onChange(option.value); setMoreOpen(false); }}>
                    {option.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
