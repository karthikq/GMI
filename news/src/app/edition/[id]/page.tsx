import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ObjectId } from "mongodb";
import WebEdition, { WEB_STYLESHEET } from "@/components/edition/WebEdition";
import { collections, connect } from "@/lib/db";
import { getTemplate } from "@/lib/deliveryEngine";
import { buildEditionContent } from "@/lib/editionContent";
import { unsubscribeToken } from "@/lib/email";
import { articlesBySlugs } from "@/lib/issue";
import { newsletterForTemplate } from "@/lib/letterTemplates";

export const metadata: Metadata = { title: "Web edition", robots: { index: false } };

// Per-recipient, token-gated edition — can never produce a prerendered shell.
export const instant = false;

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
};

// The signed "View web edition" target. Authorization = the same HMAC token
// the unsubscribe link carries plus a delivery row proving this edition was
// actually planned for that address — so premium editions are never exposed
// through a public or guessable URL.
export default async function EditionPage({ params, searchParams }: Props) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const email = String(sp.e ?? "").trim().toLowerCase();
  const letterId = String(sp.l ?? "").trim();
  const token = String(sp.t ?? "").trim();
  if (!ObjectId.isValid(id) || !email || !letterId || !token) notFound();
  if (unsubscribeToken(email, letterId) !== token) notFound();

  await connect();
  const editionId = new ObjectId(id);
  const [edition, delivery] = await Promise.all([
    collections.letterEditions.findOne({ _id: editionId }),
    collections.letterDeliveries.findOne({ editionId, email }),
  ]);
  if (!edition || !delivery || edition.templateId !== letterId) notFound();
  if (edition.status !== "ready") notFound();

  const template = await getTemplate(edition.templateId);
  if (!template) notFound();

  const siteUrl = (process.env.SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  const articles = await articlesBySlugs(edition.articleSlugs).catch(() => []);
  const content = await buildEditionContent({
    letter: newsletterForTemplate(template),
    editionDate: edition.editionDate,
    articles,
    siteUrl,
    name: delivery.name,
    template,
  });
  const unsubscribe = `${siteUrl}/unsubscribe?e=${encodeURIComponent(email)}&l=${encodeURIComponent(letterId)}&t=${encodeURIComponent(token)}`;

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: WEB_STYLESHEET }} />
      <WebEdition format={delivery.format} c={content} unsubscribeUrl={unsubscribe} />
    </>
  );
}
