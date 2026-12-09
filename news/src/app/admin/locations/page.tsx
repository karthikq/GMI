import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import LocationsManager from "@/components/LocationsManager";
import { Offline, PageSkeleton } from "@/components/States";
import { getAdminLocations, getLocationOptions } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Locations", robots: { index: false } };

async function LocationsContent() {
  const user = await getSessionUser();
  if (!user) redirect("/signin");
  if (user.role !== "admin") {
    return (
      <section className="compose">
        <p className="kicker">Newsroom</p>
        <h1>Locations</h1>
        <p className="form-note error" role="status">
          Location management is only available to admins.
        </p>
      </section>
    );
  }

  const [locations, options] = await Promise.all([getAdminLocations(), getLocationOptions()]);
  if (!locations || !options) return <Offline />;

  // Parents a managed city/district can hang under: countries, Indian states
  // and UTs, plus cities (so districts can sit under them).
  const parents = [
    ...options.countries,
    ...Object.values(options.statesByCountry).flat(),
    ...Object.values(options.citiesByParent).flat(),
  ];

  return (
    <>
      <header className="page-head">
        <p className="kicker">Admin</p>
        <h1>Locations</h1>
        <p>
          Extra cities and districts that extend the built-in catalogue —
          journalists tag stories with these in the editor&apos;s location
          pickers. Deactivating a location removes it from pickers without
          breaking stored tags.{" "}
          <Link href="/admin/categories" className="more">
            Categories →
          </Link>
        </p>
      </header>
      <LocationsManager locations={locations} parents={parents} />
    </>
  );
}

export default function AdminLocationsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <LocationsContent />
    </Suspense>
  );
}
