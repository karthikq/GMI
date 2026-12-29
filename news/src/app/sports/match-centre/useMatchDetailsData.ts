"use client";

import { useQuery } from "@tanstack/react-query";
import type { HighlightlyMatchCard } from "@/lib/highlightlyMatches";
import { fetchSportData } from "@/lib/sportsApi";

export type MatchDetailsState = {
  key: string;
  loading: boolean;
  error: string;
  result: { ok: boolean; data: unknown } | null;
};

export function useMatchDetailsData(match: Pick<HighlightlyMatchCard, "sport" | "id"> | null) {
  const requestKey = match ? `${match.sport}:${match.id}` : "";
  const detail = useQuery({
    queryKey: ["sports-match-details", match?.sport, match?.id],
    enabled: Boolean(match),
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      if (!match) throw new Error("Select a match to load its details.");
      const response = await fetchSportData(match.sport, `matches/${match.id}`, undefined, { signal });
      if (!response.ok) {
        const apiError = (response.data as { error?: string } | null)?.error;
        throw new Error(apiError || `Match details returned status ${response.status}.`);
      }
      return response;
    },
  });

  if (!match) return null;
  return {
    key: requestKey,
    loading: detail.isLoading,
    error: detail.error instanceof Error ? detail.error.message : "",
    result: detail.data ?? null,
  };
}
