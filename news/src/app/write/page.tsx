import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import ArticleForm from "@/components/ArticleForm";
import { getAiGeneration, type AiGeneration } from "@/lib/ai";
import { getLocationOptions, getSectionTree, getSeries, type Section } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { getDiscoveryStory, type DiscoveryStory } from "@/lib/discovery";
import { listRegisteredAuthors } from "@/lib/queries";
import { canNotify } from "@/lib/notifications/permissions";
import { isEditorial } from "@/lib/roles";

export const metadata: Metadata = {
  title: "Write a story",
  robots: { index: false },
};

const clip = (value: string, max: number) =>
  value.length <= max ? value : `${value.slice(0, max - 1).trimEnd()}…`;

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function discoveryPrefill(story: DiscoveryStory, sections: Section[]) {
  const section = sections.find((desk) => desk.slug === story.desk);
  const subsection = section?.children?.some((sub) => sub.slug === story.subsection)
    ? story.subsection
    : "";
  const summary = story.summary ? clip(story.summary, 500) : "";
  // Only a rights-cleared image is prefilled — unverified story images stay
  // in the picker's Original source tab until an editor confirms them.
  const clearedImage = Boolean(story.imageUrl) && story.imageUsageStatus === "cleared";
  return {
    slug: "",
    title: clip(story.title, 200),
    dek: clip(story.summary || story.title, 300),
    lead: clip(story.summary || story.title, 600),
    body: summary ? [`<p>${escapeHtml(summary)}</p>`] : [],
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
    image: clearedImage ? (story.imageUrl ?? null) : null,
    imageAlt: clip(story.imageAltText || "", 200) || undefined,
    imageCaption: clip(story.imageCaption || "", 300) || undefined,
    imageCredit: clip(story.imageCredit || "", 200) || undefined,
    imageMeta: clearedImage
      ? {
          ...(story.imageSource ? { provider: story.imageSource } : {}),
          ...(story.sourceName ? { providerLabel: story.sourceName } : {}),
          ...(story.imageSourceUrl ? { sourceUrl: story.imageSourceUrl } : {}),
          ...(story.imageLicense ? { license: story.imageLicense } : {}),
          ...(story.imageLicenseUrl ? { licenseUrl: story.imageLicenseUrl } : {}),
          usageStatus: "cleared" as const,
        }
      : null,
    discoveryId: story.id,
    discoverySource: { name: story.sourceName, url: story.url },
  };
}

function aiPrefill(
  generation: AiGeneration,
  sections: Section[],
  user: { name?: string | null; email?: string | null },
) {
  const draft = generation.draft!;
  const section = sections.find((desk) => desk.slug === draft.section);
  const subsection = section?.children?.some((sub) => sub.slug === draft.subsection)
    ? draft.subsection
    : "";
  const deepDive = draft.articleType === "deep-dive";
  return {
    slug: clip(draft.slug, 80),
    title: clip(draft.headline, 200),
    dek: clip(draft.dek, 300),
    lead: clip(draft.lead, 600),
    body: draft.bodyHtml,
    section: section?.slug ?? "",
    subsection,
    articleType: draft.articleType || "news",
    author: user.name || user.email || "",
    city: clip(draft.city, 80),
    tags: draft.tags.slice(0, 8),
    sources: draft.sources.map((source) => ({
      label: clip(source.label, 120),
      url: source.url,
    })),
    related: [],
    seo: {
      title: clip(draft.seo.title, 70),
      description: clip(draft.seo.description, 160),
    },
    breaking: false,
    premium: deepDive,
    accessLevel: deepDive ? "premium-plus" : "public",
    executiveSummary: deepDive ? clip(draft.dek, 300) : undefined,
    keyTakeaways: draft.keyTakeaways,
    previewBlocks: deepDive && draft.keyTakeaways.length ? 3 : undefined,
    image: null,
    imageAlt: clip(draft.imageAlt, 200),
    discoveryId: generation.storyId,
    discoverySource: {
      name: generation.storySource || "News Discovery",
      url: draft.sources[0]?.url ?? "",
    },
    ai: {
      generationId: generation.id,
      modelName: generation.modelName || generation.model,
      warnings: draft.warnings,
      imageSuggestion: draft.imageSuggestion,
      insufficient: draft.insufficient,
    },
  };
}

async function Form({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams;
  const discoveryId = typeof raw.discovery === "string" ? raw.discovery : "";
  const generationId = typeof raw.generation === "string" ? raw.generation : "";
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
  if (generationId) {
    if (user.role !== "admin" && user.role !== "editor") {
      discoveryNotice = "Only admins and editors can open AI-generated drafts.";
    } else {
      try {
        const { generation } = await getAiGeneration(generationId, {
          id: user.id,
          name: user.name || user.email,
          role: user.role,
        });
        if (generation.status === "completed" && generation.draft) {
          prefill = aiPrefill(generation, sections, user);
        } else if (generation.status === "failed") {
          discoveryNotice = `AI generation failed${generation.error ? ` — ${generation.error}` : "."} The story is still listed in News Discovery.`;
        } else {
          discoveryNotice = "This AI generation is still processing or produced no draft. Try again from News Discovery.";
        }
      } catch {
        discoveryNotice = "Couldn't load the AI draft. You can still file an article manually.";
      }
    }
  } else if (discoveryId) {
    if (user.role !== "admin" && user.role !== "editor") {
      discoveryNotice = "Only admins and editors can start drafts from News Discovery.";
    } else {
      try {
        const { story } = await getDiscoveryStory(discoveryId, {
          id: user.id,
          name: user.name || user.email,
          role: user.role,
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
      me={{ id: user.id, name: user.name || user.email || "Newsroom user", role: user.role }}
      registeredAuthors={await listRegisteredAuthors().catch(() => [])}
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
