import type { EditionContent, EditionStory as EditionContentStory } from "../src/lib/editionContent";
import type {
  AthleticActiveProps,
  EditionStory,
  EditorialNewspaperProps,
  FooterLinks,
  IllustratedWellnessProps,
  LifestyleHabitsProps,
  WellnessJournalProps,
} from "./types/healthEditions";

export type HealthEditionSource = {
  content: EditionContent;
  logoSrc?: string;
  unsubscribeUrl?: string;
  webUrl?: string;
};

function siteUrl(content: EditionContent): string {
  return content.siteUrl.replace(/\/+$/, "");
}

function footerLinks(source: HealthEditionSource): FooterLinks {
  const baseUrl = siteUrl(source.content);
  return {
    preferencesUrl: `${baseUrl}/profile?view=reader`,
    viewInBrowserUrl: source.webUrl ?? `${baseUrl}/newsletters`,
    unsubscribeUrl: source.unsubscribeUrl ?? `${baseUrl}/newsletters`,
  };
}

function healthStories(stories: EditionContentStory[]): EditionStory[] {
  return stories.map((story) => ({
    id: story.slug,
    tag: story.tag,
    title: story.title,
    summary: story.summary,
    readTime: `${story.readMinutes} min read`,
    url: story.url,
    ...(story.image
      ? { imageUrl: story.image, imageAlt: story.caption ?? story.title }
      : {}),
  }));
}

function fallbackStory(source: HealthEditionSource): EditionStory {
  const baseUrl = siteUrl(source.content);
  return {
    id: "health-desk",
    tag: "Health & Wellness",
    title: source.content.letterName,
    summary:
      source.content.extras.editorsNote ??
      source.content.extras.fact ??
      "The latest reporting from the Health & Wellness desk.",
    readTime: "3 min read",
    url: `${baseUrl}/health`,
  };
}

export function buildHealthNewspaperProps(source: HealthEditionSource): EditorialNewspaperProps {
  const { content } = source;
  const stories = healthStories(content.stories);
  const lead = stories[0] ?? fallbackStory(source);
  const isFoodStory = (story: EditionStory) => /food|nutrition|recipe|cooking/i.test(story.tag);
  const recipes = stories.filter(isFoodStory);
  const wellnessTips = stories.filter((story) => story.id !== lead.id && !isFoodStory(story));

  return {
    ...footerLinks(source),
    issueNumber: content.volNumber ?? "HEALTH",
    dateLabel: content.editionDate,
    headline: lead.title,
    leadImageUrl: lead.imageUrl ?? source.logoSrc ?? `${siteUrl(content)}/logo.png`,
    wellnessTips,
    herbalSidebarTitle: content.extras.fact ? "A useful fact" : "From the desk",
    herbalSidebarCopy:
      content.extras.fact ??
      content.extras.editorsNote ??
      stories.find((story) => story.id !== lead.id)?.summary ??
      "Reporting on health, wellbeing and the evidence behind the headlines.",
    recipes,
  };
}

export function buildLifestyleHabitsProps(source: HealthEditionSource): LifestyleHabitsProps {
  const stories = healthStories(source.content.stories);
  return {
    ...footerLinks(source),
    tagline: `${source.content.letterName} · ${source.content.editionDate}`,
    habits: stories.map((story, index) => ({
      icon: ["◌", "↗", "•"][index % 3],
      label: story.title,
      desc: story.summary || story.tag,
    })),
    ...(source.content.extras.quote ? { quote: source.content.extras.quote.text } : {}),
    ...(source.content.extras.editorsNote
      ? { noteToSelf: source.content.extras.editorsNote }
      : {}),
    galleryImages: stories
      .flatMap((story) =>
        story.imageUrl
          ? [{ url: story.imageUrl, alt: story.imageAlt ?? story.title }]
          : [],
      ),
  };
}

export function buildIllustratedWellnessProps(source: HealthEditionSource): IllustratedWellnessProps {
  const stories = healthStories(source.content.stories);
  const buckets: EditionStory[][] = [[], [], [], []];
  stories.forEach((story, index) => buckets[index % buckets.length].push(story));
  return {
    ...footerLinks(source),
    monthLabel: source.content.editionDate,
    editionSubtitle: source.content.letterName,
    badgeCount: stories.length,
    reflections: buckets[0],
    habitsAndTips: buckets[1],
    bookRecs: buckets[2],
    seasonalActivities: buckets[3],
    ...(source.content.extras.quote
      ? { quoteOfMonth: source.content.extras.quote.text }
      : {}),
    socialLinks: [
      { label: "Instagram", url: "https://www.instagram.com/goodmorningindian/" },
      { label: "Website", url: `${siteUrl(source.content)}/health` },
    ],
  };
}

export function buildAthleticActiveProps(source: HealthEditionSource): AthleticActiveProps {
  const stories = healthStories(source.content.stories);
  const fallback = fallbackStory(source);
  const [first = fallback, second = first, third = second] = stories;
  return {
    ...footerLinks(source),
    logoUrl: source.logoSrc ?? `${siteUrl(source.content)}/logo.png`,
    tagline: `${source.content.letterName} · ${source.content.editionDate}`,
    ctaLabel: "More from Health & Wellness",
    ctaUrl: `${siteUrl(source.content)}/health`,
    blocks: {
      getOutAndMove: first,
      flexibleAndFunctional: second,
      teamworkAndCommunity: third,
    },
    socialLinks: [
      { label: "Instagram", url: "https://www.instagram.com/goodmorningindian/" },
      { label: "Website", url: `${siteUrl(source.content)}/health` },
    ],
  };
}

export function buildWellnessJournalProps(source: HealthEditionSource): WellnessJournalProps {
  const stories = healthStories(source.content.stories);
  const hero = stories[0] ?? fallbackStory(source);
  return {
    ...footerLinks(source),
    journalTitle: source.content.letterName,
    heroImageUrl: hero.imageUrl ?? source.logoSrc ?? `${siteUrl(source.content)}/logo.png`,
    heroTitle: hero.title,
    heroSummary: hero.summary,
    ctaLabel: "Read more from the Health desk",
    ctaUrl: `${siteUrl(source.content)}/health`,
    cards: stories.slice(1),
    hexSwatches: ["#2F5233", "#9BAF8C", "#C8D6B8", "#EEF3EC"],
  };
}
