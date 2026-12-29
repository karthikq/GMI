"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { fetchSportData, HIGHLIGHTLY_SPORTS } from "@/lib/sportsApi";
import {
  normalizeHighlightlyMatches,
  todayInIST,
  type HighlightlyMatchCard,
} from "@/lib/highlightlyMatches";

const PINNED_MATCH_ID_KEY = "gmi:pinnedMatchId";
const PINNED_MATCH_SPORT_KEY = "gmi:pinnedMatchSport";
const DISMISSED_MATCH_IDS_KEY = "gmi:dismissedMatchIds";
const SERVER_SNAPSHOT = "__server__";
const STORAGE_ERROR_SNAPSHOT = "__storage_error__";

type MatchReference = { id: string; sport: HighlightlyMatchCard["sport"] };

type LiveMatchPinContextValue = {
  pinnedMatch: HighlightlyMatchCard | null;
  ready: boolean;
  refreshError: string;
  storageError: string;
  isPinned: (match: MatchReference) => boolean;
  isDismissed: (match: MatchReference) => boolean;
  pinMatch: (match: HighlightlyMatchCard) => void;
  unpinMatch: () => void;
  dismissPrompt: (match: MatchReference) => void;
};

const LiveMatchPinContext = createContext<LiveMatchPinContextValue | null>(null);
const storageListeners = new Set<() => void>();

function referenceKey(match: MatchReference) {
  return `${match.sport}:${match.id}`;
}

function readReference(): MatchReference | null {
  const id = localStorage.getItem(PINNED_MATCH_ID_KEY);
  const storedSport = localStorage.getItem(PINNED_MATCH_SPORT_KEY);
  const sport = HIGHLIGHTLY_SPORTS.find((item) => item.id === storedSport)?.id;
  return id && sport
    ? { id, sport }
    : null;
}

function readDismissedIds(): string[] {
  const value = localStorage.getItem(DISMISSED_MATCH_IDS_KEY);
  if (!value) return [];
  const parsed: unknown = JSON.parse(value);
  return Array.isArray(parsed)
    ? parsed.filter((item): item is string => typeof item === "string")
    : [];
}

function getStorageSnapshot() {
  try {
    return JSON.stringify({ reference: readReference(), dismissed: readDismissedIds() });
  } catch {
    return STORAGE_ERROR_SNAPSHOT;
  }
}

function subscribeToStorage(listener: () => void) {
  storageListeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (
      event.key === PINNED_MATCH_ID_KEY ||
      event.key === PINNED_MATCH_SPORT_KEY ||
      event.key === DISMISSED_MATCH_IDS_KEY ||
      event.key === null
    ) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    storageListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function notifyStorageChanged() {
  storageListeners.forEach((listener) => listener());
}

function getServerSnapshot() {
  return SERVER_SNAPSHOT;
}

export function LiveMatchPinProvider({ children }: { children: React.ReactNode }) {
  const snapshot = useSyncExternalStore(subscribeToStorage, getStorageSnapshot, getServerSnapshot);
  const persisted = useMemo(() => {
    if (snapshot === SERVER_SNAPSHOT || snapshot === STORAGE_ERROR_SNAPSHOT) {
      return { reference: null, dismissed: [] as string[] };
    }
    return JSON.parse(snapshot) as { reference: MatchReference | null; dismissed: string[] };
  }, [snapshot]);
  const pinnedReference = persisted.reference;
  const dismissedMatchIds = persisted.dismissed;
  const ready = snapshot !== SERVER_SNAPSHOT;
  const [pinnedMatch, setPinnedMatch] = useState<HighlightlyMatchCard | null>(null);
  const [refreshError, setRefreshError] = useState("");
  const [writeStorageError, setWriteStorageError] = useState("");
  const storageError = snapshot === STORAGE_ERROR_SNAPSHOT
    ? "Pinned match settings could not be read from this device."
    : writeStorageError;
  const pinnedMatchId = pinnedReference?.id ?? "";
  const pinnedSport = pinnedReference?.sport ?? null;
  const currentPinnedMatch = pinnedMatch?.id === pinnedMatchId && pinnedMatch.sport === pinnedSport
    ? pinnedMatch
    : null;

  const unpinMatch = useCallback(() => {
    setPinnedMatch(null);
    setRefreshError("");
    try {
      localStorage.removeItem(PINNED_MATCH_ID_KEY);
      localStorage.removeItem(PINNED_MATCH_SPORT_KEY);
      setWriteStorageError("");
      notifyStorageChanged();
    } catch (reason) {
      setWriteStorageError(reason instanceof Error ? reason.message : "The pinned match could not be removed from this device.");
    }
  }, []);

  const pinMatch = useCallback((match: HighlightlyMatchCard) => {
    if (match.state !== "live") return;
    try {
      localStorage.setItem(PINNED_MATCH_ID_KEY, match.id);
      localStorage.setItem(PINNED_MATCH_SPORT_KEY, match.sport);
      setWriteStorageError("");
      setPinnedMatch(match);
      setRefreshError("");
      notifyStorageChanged();
    } catch (reason) {
      setWriteStorageError(reason instanceof Error ? reason.message : "The pinned match could not be saved on this device.");
    }
  }, []);

  const dismissPrompt = useCallback((match: MatchReference) => {
    const key = referenceKey(match);
    if (dismissedMatchIds.includes(key)) return;
    const dismissed = [...dismissedMatchIds, key].slice(-100);
    try {
      localStorage.setItem(DISMISSED_MATCH_IDS_KEY, JSON.stringify(dismissed));
      setWriteStorageError("");
      notifyStorageChanged();
    } catch (reason) {
      setWriteStorageError(reason instanceof Error ? reason.message : "The dismissed prompt could not be saved on this device.");
    }
  }, [dismissedMatchIds]);

  useEffect(() => {
    if (!pinnedMatchId || !pinnedSport) return;
    const pinnedReference = { id: pinnedMatchId, sport: pinnedSport };

    const controller = new AbortController();
    let active = true;
    let refreshing = false;
    const refresh = async () => {
      if (
        !active ||
        refreshing ||
        (document.visibilityState && document.visibilityState !== "visible")
      ) return;
      refreshing = true;
      try {
        const response = await fetchSportData(
          pinnedReference.sport,
          "matches",
          { date: todayInIST() },
          { signal: controller.signal },
        );
        if (!active) return;
        if (!response.ok) {
          const error = (response.data as { error?: string } | null)?.error;
          setRefreshError(error || `Live match refresh failed (${response.status}).`);
          return;
        }
        const latest = normalizeHighlightlyMatches(response.data, pinnedReference.sport)
          .find((match) => match.id === pinnedReference.id);
        if (!latest || latest.state !== "live") {
          unpinMatch();
          return;
        }
        setPinnedMatch(latest);
        setRefreshError("");
      } catch (reason) {
        if (active && !controller.signal.aborted) {
          setRefreshError(reason instanceof Error ? reason.message : "Live match status could not be refreshed.");
        }
      } finally {
        refreshing = false;
      }
    };

    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 30_000);
    const onVisibilityChange = () => { void refresh(); };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      active = false;
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [pinnedMatchId, pinnedSport, unpinMatch]);

  const isPinned = useCallback(
    (match: MatchReference) => Boolean(
      pinnedMatchId === match.id &&
      pinnedSport === match.sport,
    ),
    [pinnedMatchId, pinnedSport],
  );
  const isDismissed = useCallback(
    (match: MatchReference) => dismissedMatchIds.includes(referenceKey(match)),
    [dismissedMatchIds],
  );

  const value = useMemo<LiveMatchPinContextValue>(() => ({
    pinnedMatch: currentPinnedMatch,
    ready,
    refreshError,
    storageError,
    isPinned,
    isDismissed,
    pinMatch,
    unpinMatch,
    dismissPrompt,
  }), [
    currentPinnedMatch,
    ready,
    refreshError,
    storageError,
    isPinned,
    isDismissed,
    pinMatch,
    unpinMatch,
    dismissPrompt,
  ]);

  return <LiveMatchPinContext.Provider value={value}>{children}</LiveMatchPinContext.Provider>;
}

export function useLiveMatchPin() {
  const context = useContext(LiveMatchPinContext);
  if (!context) throw new Error("useLiveMatchPin must be used within LiveMatchPinProvider.");
  return context;
}
