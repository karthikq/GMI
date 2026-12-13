import Link from "next/link";
import type { Sport } from "@/lib/sports/types";

const LABELS: Record<Sport, string> = {
  cricket: "Cricket",
  football: "Football",
  tennis: "Tennis",
  "formula-1": "Formula 1",
  badminton: "Badminton",
  kabaddi: "Kabaddi",
};

export default function SportsNav({
  enabledSports,
  active,
}: {
  enabledSports: Sport[];
  active?: Sport;
}) {
  return (
    <nav className="sports-nav" aria-label="Sports">
      <Link href="/sports" aria-current={!active ? "page" : undefined}>Overview</Link>
      {enabledSports.map((sport) => (
        <Link key={sport} href={`/sports/${sport}`} aria-current={active === sport ? "page" : undefined}>
          {LABELS[sport]}
        </Link>
      ))}
    </nav>
  );
}
