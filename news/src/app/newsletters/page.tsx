import { Suspense } from "react";
import NewspaperLoader from "@/components/loaders/NewspaperLoader";
import NewsletterExplorer from "@/components/newsletters/NewsletterExplorer";
import { getSessionUser } from "@/lib/auth";
import { getTemplates } from "@/lib/deliveryEngine";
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
  const [letterIds, formats, sendTime] = user
    ? await Promise.all([
        fetchSubscriberLetters(user.email),
        fetchSubscriberFormats(user.email),
        fetchSubscriberSendTime(user.email),
      ])
    : [[], {} as Record<string, string>, { time: null, timeZone: null }];
  const templates = await getTemplates().catch(() => []);
  const premium = user?.plan === "premium" || user?.plan === "premium-plus";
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
