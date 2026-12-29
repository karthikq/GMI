"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  fetchPublicSportsConfig,
  fetchSportData,
  HIGHLIGHTLY_SPORTS,
  type HighlightlySport,
  type SportsConfigItem,
} from "@/lib/sportsApi";
import { normalizeHighlightlyMatches, todayInIST, type HighlightlyMatchCard } from "@/lib/highlightlyMatches";
import LeagueAccordion, { type LeagueMatchGroup } from "./LeagueAccordion";
import MatchCentreFilters, {
  type CompetitionFilterOption,
  type MatchStatusCounts,
  type MatchStatusFilter,
} from "./MatchCentreFilters";
import MatchDetailsRail from "./MatchDetailsRail";
import styles from "./matchCentre.module.css";

type SportFilter = "all" | HighlightlySport;
type ErrorPayload = { error?: string };

function message(error: unknown) {
  return error instanceof Error ? error.message : "Sports data could not be loaded.";
}

function matchCardId(match: Pick<HighlightlyMatchCard, "sport" | "id">) {
  return `match-${match.sport}-${encodeURIComponent(match.id)}`;
}

function groupKey(match: Pick<HighlightlyMatchCard, "sport" | "competitionId" | "competition">) {
  return `${match.sport}:${match.competitionId || match.competition}`;
}

function sameMatch(left: HighlightlyMatchCard | null, right: HighlightlyMatchCard) {
  return left?.sport === right.sport && left.id === right.id;
}

export default function MatchCentreDashboard() {
  const initialMatch = useRef<{ sport: HighlightlySport; id: string } | null>(null);
  const scrollToInitialMatch = useRef(false);
  const [sports, setSports] = useState<SportsConfigItem[]>([]);
  const [globallyEnabled, setGloballyEnabled] = useState<boolean | null>(null);
  const [configLoading, setConfigLoading] = useState(true);
  const [configError, setConfigError] = useState("");
  const [selectedSport, setSelectedSport] = useState<SportFilter>("all");
  const [selectedCompetition, setSelectedCompetition] = useState("all");
  const [statusFilter, setStatusFilter] = useState<MatchStatusFilter>("all");
  const [showDetails, setShowDetails] = useState(true);
  const [date, setDate] = useState(todayInIST);
  const [matches, setMatches] = useState<HighlightlyMatchCard[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selectedMatch, setSelectedMatch] = useState<HighlightlyMatchCard | null>(null);
  const [expandedOverrides, setExpandedOverrides] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const controller = new AbortController();
    let current = true;
    fetchPublicSportsConfig(controller.signal)
      .then((config) => {
        if (!current) return;
        setGloballyEnabled(config.enabled);
        const enabled = config.sports.filter((sport) => sport.enabled);
        setSports(enabled);
        if (enabled.length) {
          const search = new URLSearchParams(window.location.search);
          const requested = search.get("sport");
          const requestedId = search.get("matchId");
          const isEnabledRequest = requested && enabled.some((sport) => sport.id === requested);
          if (isEnabledRequest && requestedId) {
            initialMatch.current = { sport: requested as HighlightlySport, id: requestedId };
          }
          setSelectedSport(isEnabledRequest ? requested as HighlightlySport : "all");
        }
      })
      .catch((reason: unknown) => {
        if (current && !controller.signal.aborted) setConfigError(message(reason));
      })
      .finally(() => {
        if (current) setConfigLoading(false);
      });
    return () => {
      current = false;
      controller.abort();
    };
  }, []);

  const enabledSports = useMemo(
    () => sports.map((sport) => sport.id).filter((id): id is HighlightlySport =>
      HIGHLIGHTLY_SPORTS.some((sport) => sport.id === id),
    ),
    [sports],
  );

  useEffect(() => {
    if (configLoading) return;
    const controller = new AbortController();
    let current = true;

    async function load() {
      if (!globallyEnabled || !enabledSports.length) {
        setMatches([]);
        setLoading(false);
        return;
      }

      const requested = selectedSport === "all"
        ? enabledSports
        : enabledSports.includes(selectedSport)
          ? [selectedSport]
          : [];
      if (!requested.length) {
        setMatches([]);
        setLoading(false);
        return;
      }

      setLoading(true);
      setMatches([]);
      setError("");
      setSelectedMatch(null);
      try {
        const feeds = await Promise.all(requested.map(async (sport) => {
          try {
            const response = await fetchSportData(sport, "matches", { date }, { signal: controller.signal });
            return {
              matches: response.ok ? normalizeHighlightlyMatches(response.data, sport) : [],
              error: response.ok
                ? ""
                : (response.data as ErrorPayload | null)?.error || `Could not load ${sport} matches (${response.status}).`,
            };
          } catch (reason) {
            return { matches: [], error: message(reason) };
          }
        }));
        if (!current) return;
        const received = feeds.flatMap((feed) => feed.matches);
        received.sort((left, right) => {
          const priority = (state: HighlightlyMatchCard["state"]) => state === "live" ? 0 : state === "upcoming" ? 1 : 2;
          return priority(left.state) - priority(right.state) ||
            (left.scheduledAt ?? "").localeCompare(right.scheduledAt ?? "");
        });
        setMatches(received);
        setError(feeds.map((feed) => feed.error).filter(Boolean).join(" "));
        const target = initialMatch.current;
        if (target) {
          const match = received.find((item) => item.sport === target.sport && item.id === target.id);
          if (match) {
            scrollToInitialMatch.current = true;
            setSelectedMatch(match);
          }
          initialMatch.current = null;
        }
      } catch (reason) {
        if (current && !controller.signal.aborted) setError(message(reason));
      } finally {
        if (current) setLoading(false);
      }
    }

    void load();
    return () => {
      current = false;
      controller.abort();
    };
  }, [configLoading, date, enabledSports, globallyEnabled, selectedSport]);

  useEffect(() => {
    if (!selectedMatch || !scrollToInitialMatch.current) return;
    scrollToInitialMatch.current = false;
    document.getElementById(matchCardId(selectedMatch))?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      block: "center",
    });
  }, [selectedMatch]);

  const sportMatches = useMemo(
    () => selectedSport === "all" ? matches : matches.filter((match) => match.sport === selectedSport),
    [matches, selectedSport],
  );

  const competitions = useMemo<CompetitionFilterOption[]>(() => {
    const values = new Map<string, string>();
    for (const match of sportMatches) {
      values.set(groupKey(match), match.competition);
    }
    return Array.from(values, ([value, label]) => ({ value, label }))
      .sort((left, right) => left.label.localeCompare(right.label));
  }, [sportMatches]);

  const competitionMatches = useMemo(
    () => selectedCompetition === "all"
      ? sportMatches
      : sportMatches.filter((match) => groupKey(match) === selectedCompetition),
    [selectedCompetition, sportMatches],
  );

  const counts = useMemo<MatchStatusCounts>(() => ({
    all: competitionMatches.length,
    live: competitionMatches.filter((match) => match.state === "live").length,
    completed: competitionMatches.filter((match) => match.state === "completed").length,
    upcoming: competitionMatches.filter((match) => match.state === "upcoming").length,
  }), [competitionMatches]);

  const filteredMatches = useMemo(
    () => statusFilter === "all"
      ? competitionMatches
      : competitionMatches.filter((match) => match.state === statusFilter),
    [competitionMatches, statusFilter],
  );

  const groups = useMemo<LeagueMatchGroup[]>(() => {
    const byLeague = new Map<string, LeagueMatchGroup>();
    for (const match of filteredMatches) {
      const key = groupKey(match);
      const group = byLeague.get(key) ?? {
        key,
        sport: match.sport,
        competition: match.competition,
        matches: [],
      };
      group.matches.push(match);
      byLeague.set(key, group);
    }
    return Array.from(byLeague.values());
  }, [filteredMatches]);

  const noMatches = !configLoading && !loading && !filteredMatches.length;

  function selectSport(sport: SportFilter) {
    setSelectedSport(sport);
    setSelectedCompetition("all");
  }

  function selectDate(value: string) {
    setDate(value);
    setSelectedCompetition("all");
  }

  function selectMatch(match: HighlightlyMatchCard) {
    setSelectedMatch((current) => sameMatch(current, match) ? null : match);
    setShowDetails(true);
  }

  function isGroupExpanded(group: LeagueMatchGroup) {
    if (selectedCompetition !== "all" || expandedOverrides[group.key] !== undefined) {
      return selectedCompetition !== "all" ? true : expandedOverrides[group.key];
    }
    return group.matches.some((match) => match.state === "live") || group.matches.length >= 3 ||
      Boolean(selectedMatch && group.matches.some((match) => sameMatch(selectedMatch, match)));
  }

  const statusEmptyCopy = statusFilter === "all"
    ? `No matches were returned for ${date}. Try another date or sport.`
    : `No ${statusFilter === "completed" ? "finished" : statusFilter} matches were found for these filters.`;

  return (
    <div className={styles.page}>
      <MatchCentreFilters
        date={date}
        onDateChange={selectDate}
        selectedSport={selectedSport}
        onSportChange={selectSport}
        sports={sports}
        selectedCompetition={selectedCompetition}
        onCompetitionChange={setSelectedCompetition}
        competitions={competitions}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        counts={counts}
        showDetails={showDetails}
        onShowDetailsChange={setShowDetails}
      />

      {configLoading && <p className={styles.state} role="status">Loading enabled sports…</p>}
      {!configLoading && configError && <div className={styles.error} role="alert">{configError}</div>}
      {!configLoading && !configError && globallyEnabled === false && (
        <div className={styles.emptyState}><h2>Live sports data is paused</h2><p>The sports API has been disabled by an administrator.</p></div>
      )}
      {!configLoading && !configError && globallyEnabled && !sports.length && (
        <div className={styles.emptyState}><h2>No sports are enabled</h2><p>There are no Highlightly sports available right now.</p></div>
      )}
      {error && <p className={styles.error} role="alert">{error}</p>}

      {loading && (
        <div className={styles.loadingGrid} aria-label="Loading matches">
          {Array.from({ length: 6 }, (_, index) => <div className={styles.skeleton} key={index} />)}
        </div>
      )}
      {noMatches && !error && globallyEnabled && Boolean(sports.length) && (
        <div className={styles.emptyState}>
          <h2>{statusFilter === "all" ? "No matches scheduled" : "No matches in this category"}</h2>
          <p>{statusEmptyCopy}</p>
        </div>
      )}

      {!loading && groups.length > 0 && (
        <div className={`${styles.workspace} ${showDetails ? styles.withDetails : ""}`}>
          <div className={styles.leagues}>
            {groups.map((group) => (
              <LeagueAccordion
                key={group.key}
                group={group}
                expanded={isGroupExpanded(group)}
                onExpandedChange={(expanded) => setExpandedOverrides((current) => ({ ...current, [group.key]: expanded }))}
                selectedMatch={selectedMatch}
                onSelectMatch={selectMatch}
              />
            ))}
          </div>
          {showDetails && (
            <MatchDetailsRail
              key={selectedMatch ? `${selectedMatch.sport}:${selectedMatch.id}` : "empty"}
              match={selectedMatch}
              onClose={() => setSelectedMatch(null)}
            />
          )}
        </div>
      )}
    </div>
  );
}
