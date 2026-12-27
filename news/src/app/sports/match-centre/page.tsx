import type { Metadata } from "next";
import MatchCentreDashboard from "./MatchCentreDashboard";

export const metadata: Metadata = {
  title: "Sports Match Centre",
  description: "Live scores, fixtures and match details across sports.",
};

export default function MatchCentrePage() {
  return <MatchCentreDashboard />;
}
