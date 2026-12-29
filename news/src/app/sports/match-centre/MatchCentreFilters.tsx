"use client";

import Link from "next/link";
import type { HighlightlySport, SportsConfigItem } from "@/lib/sportsApi";
import styles from "./MatchCentreFilters.module.css";

export type MatchStatusFilter = "all" | "live" | "completed" | "upcoming";

export type CompetitionFilterOption = {
  value: string;
  label: string;
};

export type MatchStatusCounts = Record<MatchStatusFilter, number>;

export default function MatchCentreFilters({
  date,
  onDateChange,
  selectedSport,
  onSportChange,
  sports,
  selectedCompetition,
  onCompetitionChange,
  competitions,
  statusFilter,
  onStatusFilterChange,
  counts,
  showDetails,
  onShowDetailsChange,
}: {
  date: string;
  onDateChange: (value: string) => void;
  selectedSport: "all" | HighlightlySport;
  onSportChange: (value: "all" | HighlightlySport) => void;
  sports: SportsConfigItem[];
  selectedCompetition: string;
  onCompetitionChange: (value: string) => void;
  competitions: CompetitionFilterOption[];
  statusFilter: MatchStatusFilter;
  onStatusFilterChange: (value: MatchStatusFilter) => void;
  counts: MatchStatusCounts;
  showDetails: boolean;
  onShowDetailsChange: (value: boolean) => void;
}) {
  const statuses: Array<{ id: MatchStatusFilter; label: string }> = [
    { id: "all", label: "All" },
    { id: "live", label: "Live" },
    { id: "completed", label: "Finished" },
    { id: "upcoming", label: "Upcoming" },
  ];

  return (
    <>
      <header className={styles.heading}>
        <div>
          <nav className={styles.breadcrumbs} aria-label="Breadcrumb">
            <Link href="/">Home</Link>
            <span aria-hidden="true">›</span>
            <Link href="/sports">Sports</Link>
            <span aria-hidden="true">›</span>
            <span aria-current="page">Match Centre</span>
          </nav>
          <h1>Match Centre</h1>
          <p>Scores, fixtures and match details across the sports you follow.</p>
        </div>
        <label className={styles.datePicker}>
          <span>Match date</span>
          <input type="date" value={date} onChange={(event) => onDateChange(event.target.value)} />
        </label>
      </header>

      <div className={styles.stickyFilters}>
        <div className={styles.statusFilters} role="group" aria-label="Filter matches by status">
          {statuses.map((status) => (
            <button
              type="button"
              key={status.id}
              className={statusFilter === status.id ? styles.active : ""}
              aria-pressed={statusFilter === status.id}
              onClick={() => onStatusFilterChange(status.id)}
            >
              {status.id === "live" && <span className={styles.liveDot} aria-hidden="true" />}
              {status.label}
              <span className={styles.count}>{counts[status.id]}</span>
            </button>
          ))}
        </div>

        <div className={styles.selectFilters}>
          <label>
            <span className={styles.srOnly}>Sport</span>
            <select
              value={selectedSport}
              onChange={(event) => onSportChange(event.target.value as "all" | HighlightlySport)}
            >
              <option value="all">All sports</option>
              {sports.map((sport) => <option key={sport.id} value={sport.id}>{sport.label}</option>)}
            </select>
          </label>
          <label>
            <span className={styles.srOnly}>Competition</span>
            <select
              value={selectedCompetition}
              onChange={(event) => onCompetitionChange(event.target.value)}
              disabled={!competitions.length}
            >
              <option value="all">All competitions</option>
              {competitions.map((competition) => (
                <option key={competition.value} value={competition.value}>{competition.label}</option>
              ))}
            </select>
          </label>
        </div>

        <label className={styles.detailsToggle}>
          <input
            type="checkbox"
            checked={showDetails}
            onChange={(event) => onShowDetailsChange(event.target.checked)}
          />
          <span className={styles.toggleTrack} aria-hidden="true"><span /></span>
          <span>{showDetails ? "Hide" : "Show"} Match Details</span>
        </label>
      </div>
    </>
  );
}
