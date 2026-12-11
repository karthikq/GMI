import "server-only";
import { createHash } from "node:crypto";
import type { LanguageCode } from "./languages";

export type TipTapNode = {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: TipTapNode[];
  [key: string]: unknown;
};

export function articleSourceVersion(article: Record<string, unknown>): string {
  const source = {
    title: article.title,
    dek: article.dek,
    lead: article.lead,
    summary: article.summary,
    body: article.body,
    seo: article.seo,
    seoTitle: article.seoTitle,
    seoDescription: article.seoDescription,
    poll: article.poll,
    quiz: article.quiz,
    image: article.image,
    imageAlt: article.imageAlt,
    imageCaption: article.imageCaption,
    images: article.images,
    imageCaptions: article.imageCaptions,
    pullQuote: article.pullQuote,
    updatedAt: article.updatedAt,
  };
  return createHash("sha256").update(JSON.stringify(source)).digest("hex").slice(0, 16);
}

export function isTipTapNode(value: unknown): value is TipTapNode {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const node = value as Record<string, unknown>;
  return (
    (node.type === undefined || typeof node.type === "string") &&
    (node.text === undefined || typeof node.text === "string") &&
    (node.content === undefined || Array.isArray(node.content))
  );
}

export function collectTipTapTextNodes(node: TipTapNode): TipTapNode[] {
  const result: TipTapNode[] = [];
  if (typeof node.text === "string" && node.text.trim()) result.push(node);
  for (const child of node.content ?? []) {
    result.push(...collectTipTapTextNodes(child));
  }
  return result;
}

export function replaceTipTapTextNodes(node: TipTapNode, translations: string[]): TipTapNode {
  const copy = structuredClone(node);
  const textNodes = collectTipTapTextNodes(copy);
  if (textNodes.length !== translations.length) {
    throw new Error("Translation text-node count does not match the TipTap document.");
  }
  textNodes.forEach((textNode, index) => {
    textNode.text = translations[index];
  });
  return copy;
}

export type { LanguageCode };
