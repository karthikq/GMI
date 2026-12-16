import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import FollowingManager from "@/components/FollowingManager";
import { PageSkeleton } from "@/components/States";
import { getSessionUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Following", robots: { index: false, follow: false } };

async function FollowingContent() {
  const user = await getSessionUser();
  if (!user) redirect("/signin?next=/following");
  return <FollowingManager />;
}

export default function FollowingPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <FollowingContent />
    </Suspense>
  );
}
