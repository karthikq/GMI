import type { SportsMatch } from "./types";

export function formatTeamScore(match: SportsMatch, teamIndex: number): string {
  const score = match.scores[teamIndex];
  if (match.sport === "football") return score?.value ?? "—";
  if (match.sport !== "cricket") return score?.value ?? "—";

  const teamName = match.teams[teamIndex]?.name.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!teamName) return "—";
  const innings = match.scores.filter((item) =>
    item.label.toLowerCase().replace(/[^a-z0-9]/g, "").includes(teamName),
  );
  if (!innings.length) return "—";

  return innings.map((item) =>
    `${item.runs ?? "—"}/${item.wickets ?? "—"}${item.overs === undefined ? "" : ` (${item.overs})`}`,
  ).join(", ");
}
