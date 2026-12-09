import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import ArticleForm from "@/components/ArticleForm";
import { getLocationOptions, getSectionTree, getSeries, type Section } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { getDiscoveryStory, type DiscoveryStory } from "@/lib/discovery";
import { canNotify } from "@/lib/notifications/permissions";
import { isEditorial } from "@/lib/roles";

export const metadata: Metadata = {
  title: "Write a story",
  robots: { index: false },
};

const clip = (value: string, max: number) =>
  value.length <= max ? value : `${value.slice(0, max - 1).trimEnd()}…`;

function discoveryPrefill(story: DiscoveryStory, sections: Section[]) {
  const section = sections.find((desk) => desk.slug === story.desk);
  const subsection = section?.children?.some((sub) => sub.slug === story.subsection)
    ? story.subsection
    : "";
  return {
    slug: "",
    title: clip(story.title, 200),
    dek: clip(story.summary || story.title, 300),
    lead: clip(story.summary || story.title, 600),
    body: [],
    section: section?.slug ?? "",
    subsection,
    articleType: "news",
    author: "",
    city: "",
    tags: [],
    sources: [{ label: `${story.sourceName} — Original report`, url: story.url }],
    related: [],
    seo: {
      title: clip(story.title, 70),
      description: clip(story.summary || story.title, 160),
    },
    breaking: false,
    premium: false,
    image: null,
    discoveryId: story.id,
    discoverySource: { name: story.sourceName, url: story.url },
  };
}

async function Form({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams;
  const discoveryId = typeof raw.discovery === "string" ? raw.discovery : "";
  const [sections, user, seriesList, locationOptions] = await Promise.all([
    getSectionTree(),
    getSessionUser(),
    getSeries(),
    getLocationOptions(),
  ]);

  if (!user || !isEditorial(user.role)) {
    return (
      <section className="compose">
        <p className="kicker">Newsroom</p>
        <h1>Write a story</h1>
        <p className="form-note error" role="status">
          {user
            ? "Your account doesn't have editorial access, so you can't publish stories."
            : "Sign in with an editorial account to publish stories."}
        </p>
        {!user && (
          <Link href="/signin" className="button">
            Sign in
          </Link>
        )}
      </section>
    );
  }

  if (!sections?.length) {
    return (
      <section className="compose">
        <p className="kicker">Newsroom</p>
        <h1>Write a story</h1>
        <p className="form-note error" role="status">
          Can&apos;t reach the news server, so the desk list is unavailable. Try again shortly.
        </p>
      </section>
    );
  }

  let prefill;
  let discoveryNotice = "";
  if (discoveryId) {
    if (user.role !== "admin" && user.role !== "editor") {
      discoveryNotice = "Only admins and editors can start drafts from News Discovery.";
    } else {
      try {
        const { story } = await getDiscoveryStory(discoveryId, {
          id: user.id,
          name: user.name || user.email,
        });
        if (story.status === "dismissed" || story.status === "duplicate") {
          discoveryNotice = "This discovered story has been removed from the triage queue.";
        } else if (story.status === "converted") {
          discoveryNotice = "This discovered story has already been converted to an article draft.";
        } else {
          prefill = discoveryPrefill(story, sections);
        }
      } catch {
        discoveryNotice = "Couldn't load the discovered story. You can still file an article manually.";
      }
    }
  }

  if (discoveryNotice && !prefill) {
    return (
      <section className="compose">
        <p className="kicker">Newsroom</p>
        <h1>Write a story</h1>
        <p className="form-note error" role="status">
          {discoveryNotice}
        </p>
        <div className="notice-actions">
          <Link href="/admin/discovery" className="button outline">
            Back to discovery
          </Link>
          <Link href="/write" className="button">
            New story
          </Link>
        </div>
      </section>
    );
  }

  return (
    <ArticleForm
      sections={sections}
      prefill={prefill}
      seriesList={seriesList ?? []}
      locationOptions={locationOptions ?? undefined}
      notifyPerms={{
        desk: canNotify(user?.role, "sendDesk"),
        global: canNotify(user?.role, "sendGlobal"),
        breaking: canNotify(user?.role, "sendBreaking"),
      }}
      canPublish={user?.role === "admin"}
    />
  );
}

export default function WritePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <Suspense>
      <Form searchParams={searchParams} />
    </Suspense>
  );
}
