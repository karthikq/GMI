import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import WatchlistTable from "@/components/markets/WatchlistTable";

export const metadata: Metadata = { title: "My market watchlist" };

export default async function WatchlistPage() {
  const user = await getSessionUser();
  if (!user) redirect("/signin");
  return <WatchlistTable />;
}
