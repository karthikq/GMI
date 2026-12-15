import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import NewsroomSettingsForm from "@/components/discovery/NewsroomSettingsForm";
import { getNewsroomSettings } from "@/lib/discovery";
import { getSessionUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Newsroom settings", robots: { index: false } };

export default async function NewsroomSettingsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/signin");
  if (user.role !== "admin") {
    return (
      <section className="compose">
        <p className="kicker">Admin</p>
        <h1>Newsroom settings</h1>
        <p className="form-note error" role="status">Newsroom settings are only available to admins.</p>
      </section>
    );
  }

  let settings;
  try {
    settings = (await getNewsroomSettings({
      id: user.id,
      name: user.name || user.email,
      role: user.role,
    })).settings;
  } catch (error) {
    return (
      <section className="compose">
        <p className="kicker">Admin</p>
        <h1>Newsroom settings</h1>
        <p className="form-note error" role="status">
          {error instanceof Error ? error.message : "Newsroom settings are unavailable."}
        </p>
      </section>
    );
  }

  return (
    <>
      <header className="page-head">
        <p className="kicker">Admin</p>
        <h1>Newsroom settings</h1>
        <p>
          Configure radar scoring, clustering, trends and newsroom alerts.{" "}
          <Link href="/admin/discovery" className="more">Return to Discovery Centre →</Link>
        </p>
      </header>
      <NewsroomSettingsForm initial={settings} />
    </>
  );
}
