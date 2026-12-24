import sanitizeHtml from "sanitize-html";
import { collections } from "./db.js";

export const PLACEHOLDER_RE =
  /(asdsad|lorem ipsum|detailed coverage unavailable|test post|dummy)/i;

export function articlePlainText(body) {
  const html = Array.isArray(body)
    ? body
        .map((block) => {
          if (typeof block === "string") return block;
          if (!block || typeof block !== "object") return "";
          if (typeof block.text === "string") return block.text;
          if (Array.isArray(block.items)) return block.items.join(" ");
          if (typeof block.content === "string") return block.content;
          return "";
        })
        .join(" ")
    : String(body ?? "");
  return sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} })
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function articleWordCount(body) {
  const text = articlePlainText(body);
  return text ? text.split(/\s+/).filter(Boolean).length : 0;
}

export function normalizeTitleKey(title) {
  return String(title ?? "")
    .toLowerCase()
    .replace(
      /\s*(?:[-|]\s*(?:the hindu|mashable|science daily|reuters|ani|pti|bbc|cnn|associated press|press release))\s*$/i,
      "",
    )
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function draftArticleMetadata() {
  return {
    status: "draft",
    noindex: true,
    isHumanReviewed: false,
  };
}

function sameDocument(left, right) {
  if (left == null || right == null) return false;
  return String(left) === String(right);
}

export async function validateArticleForPublish(
  article,
  { articlesCollection = collections.articles } = {},
) {
  const errors = [];
  const wordCount = articleWordCount(article.body);
  if (wordCount < 400) {
    errors.push({
      code: "body_too_short",
      message: `Article body has ${wordCount} plain-text words; at least 400 are required.`,
    });
  }

  const placeholderText = [
    article.title,
    articlePlainText(article.body),
    article.excerpt,
    article.dek,
    article.summary,
  ]
    .filter(Boolean)
    .join(" ");
  if (PLACEHOLDER_RE.test(placeholderText)) {
    errors.push({
      code: "placeholder_content",
      message: "Title or body contains placeholder/test content.",
    });
  }

  if (article.isHumanReviewed !== true) {
    errors.push({
      code: "human_review_required",
      message: "The article must be explicitly marked as human reviewed before publishing.",
    });
  }

  const titleKey = normalizeTitleKey(article.title);
  if (titleKey) {
    const published = await articlesCollection
      .find(
        { status: "published", title: { $exists: true } },
        { projection: { _id: 1, slug: 1, title: 1 } },
      )
      .toArray();
    const duplicate = published.find(
      (candidate) =>
        normalizeTitleKey(candidate.title) === titleKey &&
        !sameDocument(candidate._id, article._id) &&
        !sameDocument(candidate.slug, article.slug),
    );
    if (duplicate) {
      errors.push({
        code: "duplicate_published_title",
        message: `A published article already uses the normalized title "${duplicate.title}".`,
      });
    }
  }

  return { ok: errors.length === 0, errors };
}
