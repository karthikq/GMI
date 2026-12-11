import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import AdsManagementForm from "@/components/admin/AdsManagementForm";
import { getAdsConfig } from "@/lib/ads";
import { getSessionUser } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Advertisement management",
  robots: { index: false },
};

export default async function AdsAdminPage() {
  const user = await getSessionUser();
  if (!user) redirect("/signin");
  if (user.role !== "admin") redirect("/");
  const config = await getAdsConfig();

  return (
    <>
      <header className="page-head">
        <p className="kicker">Admin</p>
        <h1>Advertisement management</h1>
        <p>
          Configure AdSense, placements, visibility and consent requirements. Real ads remain
          disabled until both the deployment environment and this dashboard enable them.
        </p>
        <p><Link href="/admin" className="more">← Admin dashboard</Link></p>
      </header>
      <AdsManagementForm initial={config} />
    </>
  );
}
