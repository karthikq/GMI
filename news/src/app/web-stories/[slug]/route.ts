import { connection } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { canServeRealAds, getAdsConfig } from "@/lib/ads";
import { shouldShowStoryAds } from "@/lib/webStoryAds";
import { getPublicWebStory, renderAmpStory } from "@/lib/webStories";

type Props = { params: Promise<{ slug: string }> };

export async function GET(_request: Request, { params }: Props) {
  await connection();
  const { slug } = await params;
  if (!/^[a-z0-9][a-z0-9-]{0,119}$/.test(slug)) return new Response("Not found", { status: 404 });
  const story = await getPublicWebStory(slug);
  if (!story) return new Response("Not found", { status: 404 });
  const [user, adsConfig] = await Promise.all([
    getSessionUser(),
    getAdsConfig().catch((error: unknown) => {
      console.error(
        "[ads] Could not load Web Story AMP advertisement settings:",
        error instanceof Error ? error.message : error,
      );
      return null;
    }),
  ]);
  const eligible = shouldShowStoryAds({
    user,
    isPreview: false,
    adConfig: adsConfig,
    totalSlides: story.slides.length,
  });
  const ampStoryAds =
    eligible &&
    adsConfig &&
    story.slides.length >= Math.max(7, adsConfig.webStoryInterstitial.minContentSlides) &&
    adsConfig.webStoryInterstitial.adSlot &&
    canServeRealAds(adsConfig)
      ? {
          adClient: adsConfig.webStoryInterstitial.adClient,
          adSlot: adsConfig.webStoryInterstitial.adSlot,
        }
      : undefined;
  return new Response(renderAmpStory(story, { storyAds: ampStoryAds }), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
