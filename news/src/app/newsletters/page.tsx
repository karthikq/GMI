import { Suspense } from "react";
import NewspaperLoader from "@/components/loaders/NewspaperLoader";
import NewsletterExplorer from "@/components/newsletters/NewsletterExplorer";
import { getSessionUser } from "@/lib/auth";
import { getTemplates } from "@/lib/deliveryEngine";
import { effectivePlan } from "@/lib/entitlements";
import { getBriefingFreeEmailCount } from "@/lib/newsletterAccess";
import { DESK_NEWSLETTERS, FLAGSHIP_NEWSLETTERS } from "@/lib/newsletters";
import { normalizeFormatList } from "@/lib/newsletterFormats";
import {
  fetchSubscriberFormats,
  fetchSubscriberLetters,
  fetchSubscriberSendTime,
} from "@/lib/queries";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  title: "Newsletters",
  description: "Morning briefings and weekly letters from the Good Morning Indian newsroom.",
  path: "/newsletters",
});

async function Letters() {
  const user = await getSessionUser();
  let letterIds: string[] = [];
  let formats: Record<string, string> = {};
  let sendTime: Awaited<ReturnType<typeof fetchSubscriberSendTime>> = {
    time: null,
    timeZone: null,
  };
  let preferencesUnavailable = false;

  if (user) {
    try {
      [letterIds, formats, sendTime] = await Promise.all([
        fetchSubscriberLetters(user.email),
        fetchSubscriberFormats(user.email),
        fetchSubscriberSendTime(user.email),
      ]);
    } catch (error) {
      console.error("[newsletters] subscriber preferences failed to load", error);
      preferencesUnavailable = true;
    }
  }

  let templates: Awaited<ReturnType<typeof getTemplates>> = [];
  let templatesUnavailable = false;
  try {
    templates = await getTemplates();
  } catch (error) {
    console.error("[newsletters] templates failed to load", error);
    templatesUnavailable = true;
  }

  let loadWarning = preferencesUnavailable
    ? "Your newsletter list is available, but we couldn't load your saved preferences. Reload the page to try again."
    : templatesUnavailable
      ? "Your newsletter list is available, but some newsletter settings couldn't be loaded. Reload the page to try again."
      : undefined;
  const plan = effectivePlan({ plan: user?.plan, subscription: user?.subscription });
  const premium = plan === "premium" || plan === "premium-plus";
  const premiumPlus = plan === "premium-plus";
  let briefingFreeCount: number | undefined;
  if (user?.email && !premium) {
    try {
      briefingFreeCount = await getBriefingFreeEmailCount(user.email);
    } catch (error) {
      console.error("[newsletters] Morning Briefing free-send count failed to load", error);
      loadWarning ??= "Your Morning Briefing free-email count couldn't be loaded. Reload the page to try again.";
    }
  }
  // Which formats each newsletter's template enables — the picker only
  // offers those; letters without a template offer the full catalogue.
  const supported = Object.fromEntries(
    templates.map((t) => [t.id, normalizeFormatList(t.formats)]),
  );
  // Editorial recommendations per newsletter — badges in the picker, never
  // an overwrite of the subscriber's stored pick.
  const recommended = Object.fromEntries(
    templates
      .filter((t) => t.recommendedFormat)
      .map((t) => [t.id, t.recommendedFormat as string]),
  );

  return (
    <NewsletterExplorer
      flagships={FLAGSHIP_NEWSLETTERS}
      desks={DESK_NEWSLETTERS}
      subscribedIds={letterIds}
      formats={formats}
      supportedFormats={supported}
      recommendedFormats={recommended}
      sendTime={sendTime.time}
      signedIn={Boolean(user)}
      premium={premium}
      premiumPlus={premiumPlus}
      briefingFreeCount={briefingFreeCount}
      loadWarning={loadWarning}
    />
  );
}

export default function NewslettersPage() {
  return (
    <Suspense fallback={<NewspaperLoader size="md" message="Loading newsletters..." />}>
      <Letters />
    </Suspense>
  );
}
