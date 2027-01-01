import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import SourceManager from "@/components/discovery/SourceManager";
import { PageSkeleton } from "@/components/States";
import { getSessionUser } from "@/lib/auth";
import { getDiscoverySourceLogs, getDiscoverySources, type NewsFetchLog } from "@/lib/discovery";
import { getSectionTree } from "@/lib/api";
import { canManageSources } from "@/lib/roles";

export const metadata: Metadata = { title: "Source Management", robots: { index: false } };

async function SourcesContent() {
  const user = await getSessionUser();
  if (!user) redirect("/signin");
  if (!canManageSources(user.role)) {
    return (
      <section className="compose">
        <p className="kicker">Admin</p>
        <h1>Source Management</h1>
        <p className="form-note error" role="status">
          Source management is only available to admins and editors.
        </p>
      </section>
    );
  }

  let directory;
  try {
    directory = await getDiscoverySources({
      id: user.id,
      name: user.name || user.email,
      role: user.role,
    });
  } catch (error) {
    return (
      <section className="compose">
        <p className="kicker">Admin</p>
        <h1>Source Management</h1>
        <p className="form-note error" role="status">
          {error instanceof Error ? error.message : "Discovery service is unavailable."}
        </p>
      </section>
    );
  }

  const [tree, logs] = await Promise.all([
    getSectionTree().catch(() => []),
    Promise.all(
      directory.sources.map(async (source) => [
        source.id,
        await getDiscoverySourceLogs(source.id, {
          id: user.id,
          name: user.name || user.email,
          role: user.role,
        })
          .then((result) => result.logs)
          .catch(() => []),
      ] as const),
    ),
  ]);
  const logsBySource = Object.fromEntries(logs) as Record<string, NewsFetchLog[]>;

  return (
    <>
      <header className="page-head">
        <p className="kicker">Admin</p>
        <h1>Source Management</h1>
        <p>
          Configure verified RSS/Atom feeds, desk defaults, fetch intervals and connectivity checks.{" "}
          <Link href="/admin/discovery" className="more">
            News discovery →
          </Link>
        </p>
      </header>
      <SourceManager directory={directory} desks={tree ?? []} logsBySource={logsBySource} />
    </>
  );
}

export default function SourceManagementPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SourcesContent />
    </Suspense>
  );
}
