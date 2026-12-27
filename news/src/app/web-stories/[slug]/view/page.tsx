import type { Metadata } from "next";
import { notFound } from "next/navigation";
import WebStoryPlayer from "@/components/web-stories/WebStoryPlayer";
import { getSessionUser } from "@/lib/auth";
import {
  canServeRealAds,
  getAdsConfig,
  publicAdsConfig,
} from "@/lib/ads";
import { buildStorySlideDeck, shouldShowStoryAds } from "@/lib/webStoryAds";
import { getPublicWebStory } from "@/lib/webStories";

type Props = { params: Promise<{ slug: string }> };

async function findStory(params: Props["params"]) {
  const { slug } = await params;
  if (!/^[a-z0-9][a-z0-9-]{0,119}$/.test(slug)) return null;
  return getPublicWebStory(slug);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const story = await findStory(params);
  if (!story) return { title: "Web Story not found" };
  return {
    title: story.seo.title || story.title,
    description: story.seo.description || story.description,
    alternates: { canonical: `/web-stories/${story.slug}` },
    openGraph: {
      type: "article",
      title: story.seo.title || story.title,
      description: story.seo.description || story.description,
      images: [story.posters.portrait],
    },
  };
}

export default async function WebStoryViewPage({ params }: Props) {
  const story = await findStory(params);
  if (!story || story.slides.length === 0) notFound();

  const [user, loadedAdsConfig] = await Promise.all([
    getSessionUser(),
    getAdsConfig().catch((error: unknown) => {
      console.error(
        "[ads] Could not load Web Story advertisement settings:",
        error instanceof Error ? error.message : error,
      );
      return null;
    }),
  ]);
  const showAds = shouldShowStoryAds({
    user,
    isPreview: false,
    adConfig: loadedAdsConfig,
    totalSlides: story.slides.length,
  });
  const deck = buildStorySlideDeck(story.slides, {
    showAds,
    adConfig: loadedAdsConfig?.webStoryInterstitial ?? {
      adClient: "",
      adSlot: "",
      frequency: 3,
    },
  });
  const adConfig = loadedAdsConfig ? publicAdsConfig(loadedAdsConfig) : null;
  const adMode =
    loadedAdsConfig &&
    loadedAdsConfig.webStoryInterstitial.adSlot &&
    canServeRealAds(loadedAdsConfig)
      ? "live"
      : "mock";

  return (
    <WebStoryPlayer
      title={story.title}
      slug={story.slug}
      deck={deck}
      adConfig={adConfig}
      adMode={adMode}
    />
  );
}
