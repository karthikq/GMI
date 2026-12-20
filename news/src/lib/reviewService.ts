// Editorial approval workflow — the database layer. Every state change goes
// through an atomic conditional update that re-checks the expected status and
// revision inside the filter, so two reviewers can never decide the same
// submission twice and a retried request stays idempotent. Pure transition
// rules live in ./review; this file only applies them.
import { ObjectId } from "mongodb";
import { collections, connect, type ArticleRevisionDoc } from "./db";
import { enqueueJob } from "./notifications/engine";
import { prepareArticle, type ArticleFields, type ArticleInput, type ReviewBlock, type StoredArticle } from "./queries";
import { notifyEditorialUsers, reviewersForDesk } from "./reviewNotify";
import {
  DEFAULT_REQUIRED_ITEMS,
  EDITABLE_STATUSES,
  QUEUE_STATUSES,
  STATUS_LABELS,
  checkTransition,
  canReviewDesk,
  isChecklistItemId,
  missingChecklistItems,
  normalizeStatus,
  type Actor,
  type ChecklistItemId,
  type ReviewStatus,
} from "./review";
import { isEditorial } from "./roles";
import { isAuthorType, storyOwnerFilter, storyOwnerId } from "./attribution";
import { DEFAULT_ARTICLE_TYPE, isArticleType } from "./taxonomy";
import { sanitizeArticleHtml } from "./sanitizeArticleHtml";
import {
  cleanKeyTakeaways,
  cleanPreviewBlocks,
  isAccessLevel,
  type EarlyAccessInput,
} from "./entitlements";

export type SessionActor = Actor & { name?: string; email?: string };

type Result<T = Record<string, never>> = T | { error: string };

const now = () => new Date();
const stripHtml = (html: string) => html.replace(/<[^>]*>/g, " ");
const slugify = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export const statusOf = (doc: StoredArticle): ReviewStatus => normalizeStatus(doc);

function actorCtx(doc: StoredArticle) {
  return {
    articleAuthorId: storyOwnerId(doc),
    articleDesk: doc.review?.desk ?? doc.section,
    status: statusOf(doc),
    reviewerId: doc.review?.reviewerId,
  };
}

async function loadArticle(idOrSlug: string): Promise<StoredArticle | null> {
  const filter = ObjectId.isValid(idOrSlug)
    ? { _id: new ObjectId(idOrSlug) }
    : { slug: String(idOrSlug) };
  return (await collections.articles.findOne(filter)) as unknown as StoredArticle | null;
}

// One immutable history row per editorial decision.
async function recordEvent(input: {
  articleId: ObjectId;
  slug: string;
  rev: number;
  prevStatus: string;
  newStatus: string;
  action: string;
  actor?: SessionActor | null;
  override?: boolean;
  feedback?: string;
  note?: string;
}) {
  await collections.approvalEvents.insertOne({
    articleId: input.articleId,
    slug: input.slug,
    rev: input.rev,
    prevStatus: input.prevStatus,
    newStatus: input.newStatus,
    action: input.action,
    actorId: input.actor?.id,
    actorRole: input.actor?.role,
    actorName: input.actor?.name,
    ...(input.override ? { override: true } : {}),
    ...(input.feedback ? { feedback: input.feedback } : {}),
    ...(input.note ? { note: input.note } : {}),
    at: now(),
  } as never);
}

// Queues the durable publish-notification job for a story going live now or
// at a scheduled time — the worker waits for publishedAt and is idempotent.
async function queuePublishJob(slug: string) {
  await enqueueJob({
    kind: "article-notify",
    idempotencyKey: `article-notify:${slug}`,
    runAt: new Date(),
    payload: { slug },
  }).catch(() => {});
}

// Auto-narration: when the audio config enables it, an approved story queues
// a synthesis job. Fire-and-forget — audio must never block approval.
async function queueAudioIfAuto(slug: string) {
  try {
    const { getAudioConfig } = await import("./audio/config");
    const { getPremiumPlusFlags } = await import("./featureFlags");
    const { requestAudio } = await import("./audio/service");
    const [cfg, flags] = await Promise.all([getAudioConfig(), getPremiumPlusFlags()]);
    if (!cfg.enabled || !cfg.autoGenerate || !flags["article-audio"]) return;
    await requestAudio(slug, { cfg });
  } catch {
    // Audio is best-effort — an enqueue failure is invisible to approval.
  }
}

async function uniqueSlug(title: string, preferred?: string): Promise<string> {
  const base = slugify(preferred?.trim() || title) || "story";
  let slug = base;
  for (let n = 2; await collections.articles.findOne({ slug }, { projection: { _id: 1 } }); n += 1) {
    slug = `${base}-${n}`;
  }
  return slug;
}

// The revision-content snapshot, built from the same prepared field set the
// article document stores — reviewers see exactly what a submit produced.
function snapshotContent(fields: ArticleFields) {
  const wordCount = (stripHtml(fields.body.join(" ")) + " " + fields.lead)
    .split(/\s+/)
    .filter(Boolean).length;
  return {
    title: fields.title,
    dek: fields.dek,
    lead: fields.lead,
    body: fields.body,
    author: fields.author,
    // Attribution model — the reviewer approves the public authorship as a
    // unit; createdBy/reviewedBy/publishedBy stay on the article doc.
    authorType: fields.authorType,
    ...(fields.authorId ? { authorId: fields.authorId } : {}),
    ...(fields.authorSlug ? { authorSlug: fields.authorSlug } : {}),
    ...(fields.externalAuthors?.length ? { externalAuthors: fields.externalAuthors } : {}),
    ...(fields.editorialDeskId
      ? { editorialDeskId: fields.editorialDeskId, editorialDeskSlug: fields.editorialDeskSlug }
      : {}),
    ...(fields.authors?.length ? { authors: fields.authors } : {}),
    ...(fields.authorIds?.length ? { authorIds: fields.authorIds } : {}),
    ...(fields.coAuthorSlugs?.some(Boolean) ? { coAuthorSlugs: fields.coAuthorSlugs } : {}),
    city: fields.city,
    section: fields.section,
    ...(fields.sectionId ? { sectionId: fields.sectionId } : {}),
    ...(fields.subsection ? { subsection: fields.subsection, subsectionId: fields.subsectionId } : {}),
    // Extended classification — the whole filing, snapshotted for review.
    articleType: fields.articleType,
    ...(fields.relatedSections?.length
      ? { relatedSections: fields.relatedSections, relatedSectionIds: fields.relatedSectionIds }
      : {}),
    ...(fields.relatedSubsections?.length
      ? { relatedSubsections: fields.relatedSubsections, relatedSubsectionIds: fields.relatedSubsectionIds }
      : {}),
    ...(fields.locations?.length ? { locations: fields.locations } : {}),
    ...(fields.topics?.length ? { topics: fields.topics } : {}),
    ...(fields.seriesId ? { seriesId: fields.seriesId, seriesSlug: fields.seriesSlug, seriesName: fields.seriesName } : {}),
    ...(fields.sponsored ? { sponsored: true } : {}),
    image: fields.image === undefined ? undefined : fields.image,
    ...(fields.imageAlt ? { imageAlt: fields.imageAlt } : {}),
    ...(fields.imageCaption ? { imageCaption: fields.imageCaption } : {}),
    ...(fields.imageCredit ? { imageCredit: fields.imageCredit } : {}),
    ...(fields.imageMeta ? { imageMeta: fields.imageMeta } : {}),
    tags: fields.tags,
    sources: fields.sources,
    related: fields.related,
    seo: fields.seo,
    breaking: fields.breaking,
    premium: fields.premium,
    // Access tier + members-first window — reviewers approve the whole
    // release plan, not just the text.
    accessLevel: fields.accessLevel,
    ...(fields.earlyAccess ? { earlyAccess: fields.earlyAccess } : {}),
    ...(fields.executiveSummary ? { executiveSummary: fields.executiveSummary } : {}),
    ...(fields.keyTakeaways?.length ? { keyTakeaways: fields.keyTakeaways } : {}),
    ...(fields.previewBlocks !== undefined ? { previewBlocks: fields.previewBlocks } : {}),
    pullQuote: fields.pullQuote,
    readMinutes: fields.readMinutes,
    wordCount,
    publishAt: fields.publishedAt ?? null,
    ...(fields.notifyOnPublish ? { notifyOnPublish: fields.notifyOnPublish } : {}),
  };
}
type RevisionContent = ReturnType<typeof snapshotContent>;

// Fields applied back onto the article document when a revision is approved.
// publishedAt is handled separately — approval decides the live date.
function contentToArticleFields(content: RevisionContent) {
  const set: Record<string, unknown> = {
    title: content.title,
    dek: content.dek,
    lead: content.lead,
    body: content.body,
    author: content.author,
    city: content.city,
    section: content.section,
    tags: content.tags,
    sources: content.sources,
    related: content.related,
    seo: content.seo,
    breaking: content.breaking,
    premium: content.premium,
    readMinutes: content.readMinutes,
  };
  const unset: Record<string, string> = {};
  // Access + release plan lands as a unit; deep-dive extras clear when the
  // revision stops being a report or the fields were emptied.
  if (content.accessLevel) set.accessLevel = content.accessLevel;
  else unset.accessLevel = "";
  if (content.earlyAccess) set.earlyAccess = content.earlyAccess;
  else unset.earlyAccess = "";
  if (content.articleType === "deep-dive") {
    if (content.executiveSummary) set.executiveSummary = content.executiveSummary;
    else unset.executiveSummary = "";
    if (content.keyTakeaways?.length) set.keyTakeaways = content.keyTakeaways;
    else unset.keyTakeaways = "";
    set.previewBlocks = content.previewBlocks;
  } else {
    unset.executiveSummary = "";
    unset.keyTakeaways = "";
    unset.previewBlocks = "";
  }
  if (content.sectionId) set.sectionId = content.sectionId;
  if (content.subsection && content.subsectionId) {
    set.subsection = content.subsection;
    set.subsectionId = content.subsectionId;
  } else {
    unset.subsection = "";
    unset.subsectionId = "";
  }
  // Extended classification lands as a unit — cleared fields are removed so
  // a revision can unfile a story from a desk cleanly.
  set.articleType = content.articleType;
  if (content.relatedSections?.length) {
    set.relatedSections = content.relatedSections;
    set.relatedSectionIds = content.relatedSectionIds;
  } else {
    unset.relatedSections = "";
    unset.relatedSectionIds = "";
  }
  if (content.relatedSubsections?.length) {
    set.relatedSubsections = content.relatedSubsections;
    set.relatedSubsectionIds = content.relatedSubsectionIds;
  } else {
    unset.relatedSubsections = "";
    unset.relatedSubsectionIds = "";
  }
  if (content.locations?.length) set.locations = content.locations;
  else unset.locations = "";
  if (content.topics?.length) set.topics = content.topics;
  else unset.topics = "";
  if (content.seriesId) {
    set.seriesId = content.seriesId;
    if (content.seriesSlug) set.seriesSlug = content.seriesSlug;
    if (content.seriesName) set.seriesName = content.seriesName;
  } else {
    unset.seriesId = "";
    unset.seriesSlug = "";
    unset.seriesName = "";
  }
  if (content.sponsored) set.sponsored = true;
  else unset.sponsored = "";
  // Attribution lands as a unit — an approved revision can change the
  // public authorship (registered/external/desk) but never touches the
  // accountability fields (createdBy/reviewedBy/publishedBy). An approved
  // author type also resolves any migration review flag.
  if (content.authorType) {
    set.authorType = content.authorType;
    unset.attributionFlagged = "";
  }
  if (content.authorType === "external" || (!content.authorType && content.externalAuthors?.length)) {
    unset.authorId = "";
    unset.authorSlug = "";
    unset.editorialDeskId = "";
    unset.editorialDeskSlug = "";
  } else if (content.authorType === "registered") {
    if (content.authorId) set.authorId = content.authorId;
    if (content.authorSlug) set.authorSlug = content.authorSlug;
    unset.externalAuthors = "";
    unset.editorialDeskId = "";
    unset.editorialDeskSlug = "";
  } else if (content.authorType === "desk") {
    if (content.editorialDeskId) set.editorialDeskId = content.editorialDeskId;
    if (content.editorialDeskSlug) set.editorialDeskSlug = content.editorialDeskSlug;
    unset.authorId = "";
    unset.authorSlug = "";
    unset.externalAuthors = "";
    unset.authors = "";
    unset.authorIds = "";
    unset.coAuthorSlugs = "";
  }
  if (content.externalAuthors?.length) set.externalAuthors = content.externalAuthors;
  else if (content.authorType === "registered") unset.externalAuthors = "";
  if (content.authors?.length) set.authors = content.authors;
  else unset.authors = "";
  if (content.authorIds?.length) set.authorIds = content.authorIds;
  else unset.authorIds = "";
  if (content.coAuthorSlugs?.some(Boolean)) set.coAuthorSlugs = content.coAuthorSlugs;
  else unset.coAuthorSlugs = "";
  if (typeof content.image === "string") set.image = content.image;
  else if (content.image === null) unset.image = "";
  if (typeof content.imageAlt === "string") set.imageAlt = content.imageAlt;
  else if (content.imageAlt === null || content.image === null) unset.imageAlt = "";
  if (typeof content.imageCaption === "string") set.imageCaption = content.imageCaption;
  else unset.imageCaption = "";
  if (typeof content.imageCredit === "string") set.imageCredit = content.imageCredit;
  else unset.imageCredit = "";
  if (content.imageMeta && typeof content.imageMeta === "object") set.imageMeta = content.imageMeta;
  else unset.imageMeta = "";
  if (content.pullQuote === null) unset.pullQuote = "";
  else if (content.pullQuote !== undefined) set.pullQuote = content.pullQuote;
  if (content.notifyOnPublish) set.notifyOnPublish = content.notifyOnPublish;
  else unset.notifyOnPublish = "";
  return { set, unset };
}

// The story's own author editing a not-yet-live draft — mirrors updateArticle
// but never writes publishedAt (that field going live is approval's job) and
// stores a requested publish date under review.scheduledFor instead.
async function applyDraftEdits(
  doc: StoredArticle,
  input: ArticleInput,
  actor: SessionActor,
): Promise<{ ok: true } | { error: string }> {
  // Draft edits stay lenient — the unverified-image gate fires on submit.
  const prepared = await prepareArticle(input, actor, { draft: true });
  if ("error" in prepared) return prepared;
  const { image, publishedAt, notifyOnPublish, pullQuote, authors, authorIds, coAuthorSlugs, imageAlt, imageCaption, imageCredit, imageMeta, ...fields } = prepared.fields;
  const unset: Record<string, string> = {};
  if (image === null) unset.image = "";
  if (pullQuote === null) unset.pullQuote = "";
  if (!authors?.length) {
    unset.authors = "";
    unset.authorIds = "";
    unset.coAuthorSlugs = "";
  }
  if (!imageAlt || image === null) unset.imageAlt = "";
  if (!imageCaption || image === null) unset.imageCaption = "";
  if (!imageCredit || image === null) unset.imageCredit = "";
  if (!imageMeta || image === null) unset.imageMeta = "";
  // A fresh author type resolves any migration review flag.
  unset.attributionFlagged = "";
  // Attribution type switches clear the other types' stored fields.
  if (fields.authorType !== "registered") {
    unset.authorId = "";
    unset.authorSlug = "";
  }
  if (fields.authorType !== "external") unset.externalAuthors = "";
  if (fields.authorType !== "desk") {
    unset.editorialDeskId = "";
    unset.editorialDeskSlug = "";
  }
  if (!fields.subsection) {
    unset.subsection = "";
    unset.subsectionId = "";
  }
  if (!fields.relatedSectionIds?.length) {
    unset.relatedSections = "";
    unset.relatedSectionIds = "";
  }
  if (!fields.relatedSubsectionIds?.length) {
    unset.relatedSubsections = "";
    unset.relatedSubsectionIds = "";
  }
  if (!fields.locations?.length) unset.locations = "";
  if (!fields.topics?.length) unset.topics = "";
  // Drafts carry a raw seriesSlug pick; resolved articles carry the id trio.
  // Only clear the whole set when neither is present.
  if (!fields.seriesId && !fields.seriesSlug) {
    unset.seriesId = "";
    unset.seriesSlug = "";
    unset.seriesName = "";
  }
  if (!fields.sponsored) unset.sponsored = "";
  if (!notifyOnPublish) unset.notifyOnPublish = "";
  // Access plan fields clear the same way the published edit path handles
  // them — drafts keep them editable end to end.
  if (!fields.earlyAccess) unset.earlyAccess = "";
  if (fields.articleType !== "deep-dive" || !fields.executiveSummary) {
    unset.executiveSummary = "";
  }
  if (fields.articleType !== "deep-dive" || !fields.keyTakeaways?.length) {
    unset.keyTakeaways = "";
  }
  if (fields.articleType !== "deep-dive") unset.previewBlocks = "";
  if (!publishedAt) unset["review.scheduledFor"] = "";
  const result = await collections.articles.updateOne(
    { _id: doc._id, ...storyOwnerFilter(storyOwnerId(doc) ?? "") },
    {
      $set: {
        ...fields,
        updatedAt: now(),
        ...(publishedAt ? { "review.scheduledFor": publishedAt } : {}),
        ...(image ? { image } : {}),
        ...(pullQuote === false || typeof pullQuote === "string" ? { pullQuote } : {}),
        ...(notifyOnPublish ? { notifyOnPublish } : {}),
        ...(authors?.length ? { authors } : {}),
        ...(authorIds?.length ? { authorIds } : {}),
        ...(coAuthorSlugs?.some(Boolean) ? { coAuthorSlugs } : {}),
        ...(imageAlt ? { imageAlt } : {}),
        ...(imageCaption ? { imageCaption } : {}),
        ...(imageCredit ? { imageCredit } : {}),
        ...(imageMeta ? { imageMeta } : {}),
        "review.updatedAt": now(),
      },
      ...(Object.keys(unset).length ? { $unset: unset } : {}),
    },
  );
  if (!result.matchedCount) return { error: "Couldn't save the story." };
  return { ok: true };
}

// ── Author operations ──────────────────────────────────────────────────────

// Drafts store the raw early-access spec; the strict UTC validation runs
// through sanitizeEarlyAccess on submit/publish like every other field.
function draftEarlyAccess(input: EarlyAccessInput | undefined) {
  if (!input?.enabled) return undefined;
  const startAt = input.startAt ? new Date(input.startAt) : undefined;
  const releaseAt = input.releaseAt ? new Date(input.releaseAt) : undefined;
  const hours = Number(input.hours);
  const base = startAt && !Number.isNaN(startAt.getTime()) ? startAt : undefined;
  const release =
    releaseAt && !Number.isNaN(releaseAt.getTime())
      ? releaseAt
      : base && Number.isFinite(hours) && hours > 0
        ? new Date(base.getTime() + hours * 3_600_000)
        : undefined;
  return {
    enabled: true,
    ...(base ? { startAt: base } : {}),
    ...(release ? { releaseAt: release } : {}),
    finalAccess: isAccessLevel(input.finalAccess) ? input.finalAccess : "public",
  };
}

// Creates a brand-new story as a draft, or straight into the review queue
// when submit=true. Never assigns publishedAt — only approval can do that.
// Drafts only need a headline to exist — everything else is validated when
// the story is submitted. Returns the raw field set the doc should store.
function draftFields(input: ArticleInput) {
  const str = (value: unknown, max = Infinity) => String(value ?? "").trim().slice(0, max);
  const title = str(input.title, 200);
  if (title.length < 2) return { error: "Give the story a headline first." } as const;
  const body = (Array.isArray(input.body) ? input.body : [])
    .map((block) => sanitizeArticleHtml(String(block).slice(0, 20000)))
    .filter(Boolean)
    .slice(0, 60);
  const publishDate = input.publishAt ? new Date(input.publishAt) : null;
  return {
    fields: {
      title,
      section: str(input.section),
      dek: str(input.dek, 300),
      author: str(input.author, 160),
      // Attribution picks stay raw on drafts — submit resolves them through
      // prepareArticle like every other field.
      authorType: isAuthorType(input.authorType) ? input.authorType : undefined,
      authorId: str(input.authorId) || undefined,
      externalAuthors: Array.isArray(input.externalAuthors)
        ? input.externalAuthors
            .map((a) => ({
              name: str(a?.name, 80),
              ...(str(a?.organisation, 120) ? { organisation: str(a.organisation, 120) } : {}),
              ...(str(a?.profileUrl, 500) ? { profileUrl: str(a.profileUrl, 500) } : {}),
            }))
            .filter((a) => a.name)
            .slice(0, 8)
        : undefined,
      editorialDeskId: str(input.editorialDeskId) || undefined,
      city: str(input.city, 80),
      lead: str(input.lead, 600),
      body,
      // Drafts keep the classification picks raw — they're validated for
      // real on submit through prepareArticle. Pick shapes are stored under
      // the field names the resolved article uses (relatedSubsections stays
      // {section, slug} pairs until submit resolves them into slug+id sets).
      articleType: isArticleType(input.articleType) ? input.articleType : "news",
      relatedSections: (input.relatedSections ?? [])
        .map((s) => str(s, 80))
        .filter(Boolean)
        .slice(0, 6),
      relatedSubsections: (input.relatedSubsections ?? [])
        .map((s) => ({ section: str(s?.section, 80), slug: str(s?.slug, 80) }))
        .filter((s) => s.section && s.slug)
        .slice(0, 10),
      locations: (input.locations ?? [])
        .map((l) => ({
          ...(l?.countryId ? { countryId: str(l.countryId, 80) } : {}),
          ...(l?.stateId ? { stateId: str(l.stateId, 80) } : {}),
          ...(l?.cityId ? { cityId: str(l.cityId, 80) } : {}),
          ...(l?.regionId ? { regionId: str(l.regionId, 80) } : {}),
          ...(l?.district ? { district: str(l.district, 80) } : {}),
        }))
        .filter((l) => l.countryId || l.regionId)
        .slice(0, 8),
      topics: (input.topics ?? []).map((t) => str(t, 40)).filter(Boolean).slice(0, 10),
      seriesSlug: str(input.series, 80) || undefined,
      sponsored: Boolean(input.sponsored),
      tags: (input.tags ?? []).map((t) => str(t, 40)).filter(Boolean).slice(0, 8),
      sources: (input.sources ?? [])
        .map((s) => ({ label: str(s?.label, 120), url: str(s?.url, 500) }))
        .filter((s) => s.label && /^https?:\/\//i.test(s.url))
        .slice(0, 8),
      related: (input.related ?? []).map((s) => str(s, 200)).filter(Boolean).slice(0, 3),
      seo: {
        ...(str(input.seo?.title, 70) ? { title: str(input.seo?.title, 70) } : {}),
        ...(str(input.seo?.description, 160) ? { description: str(input.seo?.description, 160) } : {}),
      },
      breaking: Boolean(input.breaking),
      premium: Boolean(input.premium),
      // Access plan + report extras stay raw on drafts; submit validates.
      accessLevel: isAccessLevel(input.accessLevel) ? input.accessLevel : undefined,
      earlyAccess: draftEarlyAccess(input.earlyAccess),
      executiveSummary: str(input.executiveSummary, 1200) || undefined,
      keyTakeaways: cleanKeyTakeaways(input.keyTakeaways),
      previewBlocks:
        input.previewBlocks === undefined ? undefined : cleanPreviewBlocks(input.previewBlocks),
      pullQuote:
        input.pullQuote === false || typeof input.pullQuote === "string" ? input.pullQuote : undefined,
      authors: (input.coAuthors ?? []).map((n) => str(n, 80)).filter(Boolean).slice(0, 4),
      readMinutes: Math.max(
        1,
        Math.round((stripHtml(body.join(" ")) + " " + str(input.lead)).split(/\s+/).filter(Boolean).length / 60),
      ),
      publishedAt: publishDate && !Number.isNaN(publishDate.getTime()) ? publishDate : undefined,
      notifyOnPublish: input.notify?.enabled ? input.notify : undefined,
      image: typeof input.image?.data === "string" && /^https?:\/\//i.test(input.image.data)
        ? str(input.image.data, 1000)
        : input.image?.data && /^data:image\//.test(input.image.data)
          ? input.image.data
          : undefined,
      imageAlt: str(input.imageAlt, 200) || undefined,
      imageCaption: str(input.imageCaption, 300) || undefined,
      imageCredit: str(input.imageCredit, 200) || undefined,
      // Picker provenance rides the draft so an unfinished story keeps it.
      imageMeta:
        input.imageMeta && typeof input.imageMeta === "object"
          ? {
              ...(str(input.imageMeta.provider, 40) ? { provider: str(input.imageMeta.provider, 40) } : {}),
              ...(str(input.imageMeta.providerLabel, 80)
                ? { providerLabel: str(input.imageMeta.providerLabel, 80) }
                : {}),
              ...(/^https:\/\//i.test(str(input.imageMeta.sourceUrl))
                ? { sourceUrl: str(input.imageMeta.sourceUrl, 1000) }
                : {}),
              ...(str(input.imageMeta.license, 120) ? { license: str(input.imageMeta.license, 120) } : {}),
              ...(/^https?:\/\//i.test(str(input.imageMeta.licenseUrl))
                ? { licenseUrl: str(input.imageMeta.licenseUrl, 500) }
                : {}),
              ...(input.imageMeta.usageStatus === "unverified" ||
              input.imageMeta.usageStatus === "cleared" ||
              input.imageMeta.usageStatus === "rejected"
                ? { usageStatus: input.imageMeta.usageStatus }
                : {}),
            }
          : undefined,
    } as Partial<ArticleFields> & {
      title: string;
      publishedAt?: Date;
      // Drafts store unresolved picks — submit resolves them into the
      // canonical slug/id sets.
      relatedSubsections?: { section: string; slug: string }[];
      locations?: {
        countryId?: string;
        stateId?: string;
        cityId?: string;
        regionId?: string;
        district?: string;
      }[];
      seriesSlug?: string;
    },
  } as const;
}

// Creates a brand-new story as a draft, or straight into the review queue
// when submit=true. Never assigns publishedAt — only approval can do that.
export async function createSubmission(
  input: ArticleInput,
  actor: SessionActor,
  opts: { submit?: boolean },
): Promise<Result<{ id: string; slug: string }>> {
  if (!isEditorial(actor.role)) return { error: "Only editorial staff can file stories." };
  await connect();

  // Drafts are lenient (headline only); submits must pass the full editorial
  // validation — same rules the old publish path enforced.
  const prepared = opts.submit ? await prepareArticle(input, actor) : draftFields(input);
  if (!("fields" in prepared) || !prepared.fields) {
    return { error: "error" in prepared ? prepared.error : "Couldn't prepare the story." };
  }
  // Draft docs may legitimately omit optional fields — the submit path runs
  // prepareArticle, so for it this is the full ArticleFields shape.
  const { image, pullQuote, publishedAt, notifyOnPublish, ...fields } =
    prepared.fields as ArticleFields;
  const slug = await uniqueSlug(fields.title, input.slug);
  const at = now();
  const review: ReviewBlock = opts.submit
    ? {
        status: "pending_review",
        revision: 1,
        submittedAt: at,
        desk: fields.section,
        ...(publishedAt ? { scheduledFor: publishedAt } : {}),
        updatedAt: at,
      }
    : { status: "draft", revision: 0, ...(publishedAt ? { scheduledFor: publishedAt } : {}), updatedAt: at };

  const result = await collections.articles.insertOne({
    ...fields,
    slug,
    // The filer is `createdBy` — public authorship comes from fields.
    createdBy: actor.id,
    reads: 0,
    createdAt: at,
    ...(notifyOnPublish ? { notifyOnPublish } : {}),
    ...(image ? { image } : {}),
    ...(pullQuote === false || typeof pullQuote === "string" ? { pullQuote } : {}),
    review,
  } as never);
  const id = String(result.insertedId);

  if (opts.submit) {
    await collections.articleRevisions.insertOne({
      articleId: result.insertedId,
      slug,
      rev: 1,
      status: "submitted",
      content: snapshotContent(prepared.fields as ArticleFields),
      submittedBy: actor.id,
      submittedAt: at,
      savedBy: actor.id,
      savedAt: at,
    } as never);
    await recordEvent({
      articleId: result.insertedId,
      slug,
      rev: 1,
      prevStatus: "draft",
      newStatus: "pending_review",
      action: "submit",
      actor,
    });
    await notifyReviewersOfSubmission(result.insertedId, slug, fields.title, fields.section, 1);
  }
  return { id, slug };
}

// Saves edits to an existing story.
// - draft / changes_requested / withdrawn / rejected → live doc is the working
//   copy, edits land directly.
// - published / scheduled → the public version is frozen; edits are stored as
//   a draft revision in articleRevisions until they go through approval.
// - pending_review / under_review → the submitted revision is frozen; the
//   author must withdraw first.
export async function saveEdits(
  idOrSlug: string,
  input: ArticleInput,
  actor: SessionActor,
): Promise<Result<{ slug: string; kind: "draft" | "revision" | "live" }>> {
  if (!isEditorial(actor.role)) return { error: "Only editorial staff can edit stories." };
  await connect();
  const doc = await loadArticle(idOrSlug);
  if (!doc) return { error: "Story not found." };
  if (storyOwnerId(doc) !== actor.id) return { error: "You can only edit your own stories." };
  const status = statusOf(doc);

  if (status === "pending_review" || status === "under_review") {
    return { error: "This version is with an editor — withdraw it to make changes." };
  }
  // "Live" means readers can see a version right now (or one is scheduled):
  // its fields are the public version, so edits go to a draft revision. A
  // never-published story has no public version — its fields ARE the working
  // copy, even when the review state is draft/changes_requested/rejected.
  const live = Boolean(doc.publishedAt);
  if (!live && EDITABLE_STATUSES.includes(status)) {
    const saved = await applyDraftEdits(doc, input, actor);
    if ("error" in saved) return saved;
    return { slug: doc.slug, kind: "draft" };
  }
  if (!live) return { error: "This story can't be edited in its current state." };
  // Live story: edits go to a draft revision, the public version is untouched.
  const prepared = await prepareArticle(input, actor, { draft: true });
  if ("error" in prepared) return prepared;
  const rev = doc.review?.draftRev ?? (doc.review?.revision ?? 0) + 1;
  await collections.articleRevisions.updateOne(
    { articleId: doc._id, rev },
    {
      $set: {
        status: "draft",
        content: snapshotContent(prepared.fields),
        savedBy: actor.id,
        savedAt: now(),
      },
      $setOnInsert: { articleId: doc._id, slug: doc.slug, rev },
    },
    { upsert: true },
  );
  await collections.articles.updateOne(
    { _id: doc._id },
    { $set: { "review.draftRev": rev, "review.updatedAt": now() } },
  );
  return { slug: doc.slug, kind: "revision" };
}

// Sends the current draft (or the stored draft revision on a live story) to
// the approval queue. Author only, one active submission per story.
export async function submitForReview(
  idOrSlug: string,
  actor: SessionActor,
): Promise<Result<{ id: string; slug: string; rev: number }>> {
  if (!isEditorial(actor.role)) return { error: "Only editorial staff can submit stories." };
  await connect();
  const doc = await loadArticle(idOrSlug);
  if (!doc) return { error: "Story not found." };
  const status = statusOf(doc);
  const live = Boolean(doc.publishedAt);
  // A saved draft revision only exists on live stories — submitting promotes
  // it, no matter which queue-state the review block currently shows.
  const hasDraftRev = doc.review?.draftRev !== undefined;
  const allowedFrom: ReviewStatus[] = ["draft", "changes_requested", "rejected", "withdrawn"];
  const liveFrom: ReviewStatus[] = ["published", "scheduled", "changes_requested", "rejected", "withdrawn"];
  if (!allowedFrom.includes(status) && !(live && liveFrom.includes(status))) {
    return { error: "This story isn't waiting on you — it may already be with an editor." };
  }
  if (storyOwnerId(doc) !== actor.id) {
    return { error: "Only the story's author can submit it for review." };
  }

  const at = now();
  let rev: number;
  let content: RevisionContent;

  if (hasDraftRev) {
    // Promote the saved draft revision — it already holds the new content.
    rev = doc.review!.draftRev!;
    const draft = (await collections.articleRevisions.findOne({
      articleId: doc._id,
      rev,
    })) as ArticleRevisionDoc | null;
    if (!draft) return { error: "Nothing new to submit — edit the story first." };
    content = draft.content as RevisionContent;
    await collections.articleRevisions.updateOne(
      { articleId: doc._id, rev },
      { $set: { status: "submitted", submittedBy: actor.id, submittedAt: at } },
    );
  } else if (live) {
    // Live story resubmitted without new edits — carry the revision under
    // review forward so the submitted content isn't replaced by the public
    // version stored on the document.
    const previous = (await collections.articleRevisions.findOne({
      articleId: doc._id,
      rev: doc.review?.revision ?? 0,
    })) as ArticleRevisionDoc | null;
    if (!previous) return { error: "Nothing new to submit — edit the story first." };
    rev = (doc.review?.revision ?? 0) + 1;
    content = previous.content as RevisionContent;
    await collections.articleRevisions.insertOne({
      articleId: doc._id,
      slug: doc.slug,
      rev,
      status: "submitted",
      content,
      submittedBy: actor.id,
      submittedAt: at,
      savedBy: actor.id,
      savedAt: at,
    } as never);
  } else {
    rev = (doc.review?.revision ?? 0) + 1;
    const prepared = await prepareArticle({
      title: doc.title,
      slug: doc.slug,
      section: doc.section,
      subsection: doc.subsection,
      dek: doc.dek,
      author: doc.author,
      authorType: doc.authorType,
      authorId: doc.authorId,
      externalAuthors: doc.externalAuthors,
      editorialDeskId: doc.editorialDeskId ? String(doc.editorialDeskId) : undefined,
      coAuthors: doc.authors,
      city: doc.city,
      lead: doc.lead ?? "",
      body: doc.body,
      tags: doc.tags,
      sources: doc.sources,
      related: doc.related,
      seo: doc.seo,
      breaking: doc.breaking,
      premium: doc.premium,
      pullQuote: doc.pullQuote,
      publishAt: doc.review?.scheduledFor?.toISOString(),
      image: doc.image ? { data: doc.image } : null,
      imageAlt: doc.imageAlt,
      imageCaption: doc.imageCaption,
      imageCredit: doc.imageCredit,
      imageMeta: doc.imageMeta ?? null,
      notify: doc.notifyOnPublish as ArticleInput["notify"],
    }, actor);
    if ("error" in prepared) return prepared;
    content = snapshotContent(prepared.fields);
    // A previous attempt that died between steps can leave a row at this rev —
    // upsert keyed on (articleId, rev) keeps resubmission idempotent.
    await collections.articleRevisions.updateOne(
      { articleId: doc._id, rev },
      {
        $set: {
          status: "submitted",
          content,
          submittedBy: actor.id,
          submittedAt: at,
          savedBy: actor.id,
          savedAt: at,
        },
        $setOnInsert: { articleId: doc._id, slug: doc.slug, rev },
      },
      { upsert: true },
    );
  }

  // Supersede anything still sitting in the queue from an older submission.
  await collections.articleRevisions.updateMany(
    { articleId: doc._id, rev: { $ne: rev }, status: { $in: ["submitted", "under_review", "draft"] } },
    { $set: { status: "superseded" } },
  );

  // Atomic claim: only flips if the status is still what we checked. A double
  // submit loses the race here instead of queueing twice.
  const result = await collections.articles.updateOne(
    {
      _id: doc._id,
      ...storyOwnerFilter(actor.id),
      "review.revision": doc.review?.revision ?? 0,
      $or: [
        { "review.status": { $in: allowedFrom } },
        ...(live ? [{ "review.status": { $in: liveFrom } }] : []),
      ],
    },
    {
      $set: {
        "review.status": "pending_review",
        "review.revision": rev,
        "review.submittedAt": at,
        "review.desk": doc.section,
        "review.updatedAt": at,
      },
      $unset: { "review.draftRev": "", "review.reviewerId": "" },
    },
  );
  if (!result.modifiedCount) {
    return { error: "This submission was already sent for review." };
  }

  await recordEvent({
    articleId: doc._id,
    slug: doc.slug,
    rev,
    prevStatus: status,
    newStatus: "pending_review",
    action: status === "draft" ? "submit" : "resubmit",
    actor,
  });
  await notifyReviewersOfSubmission(doc._id, doc.slug, doc.title, doc.section, rev);
  // A resubmission pings the reviewer who asked for changes.
  if (doc.review?.reviewedBy && doc.review.reviewedBy !== actor.id) {
    await notifyEditorialUsers(
      {
        key: `resubmit:${String(doc._id)}:${rev}`,
        title: "Revised story resubmitted",
        body: doc.title,
        url: `/newsroom/approvals/${String(doc._id)}`,
      },
      [doc.review.reviewedBy],
    ).catch(() => {});
  }
  return { id: String(doc._id), slug: doc.slug, rev };
}

// Pulls a queued submission back to the author. Live stories restore their
// public status; never-published ones become "withdrawn".
export async function withdrawSubmission(
  idOrSlug: string,
  actor: SessionActor,
): Promise<Result<{ slug: string }>> {
  await connect();
  const doc = await loadArticle(idOrSlug);
  if (!doc) return { error: "Story not found." };
  if (storyOwnerId(doc) !== actor.id) return { error: "Only the author can withdraw a submission." };
  const status = statusOf(doc);
  const check = checkTransition("withdraw", actor, actorCtx(doc));
  if (!check.ok) return check;

  const restore: ReviewStatus = doc.publishedAt
    ? doc.publishedAt.getTime() > Date.now()
      ? "scheduled"
      : "published"
    : "withdrawn";
  const at = now();
  const result = await collections.articles.updateOne(
    { _id: doc._id, ...storyOwnerFilter(actor.id), "review.status": status, "review.revision": doc.review?.revision ?? 0 },
    {
      $set: {
        "review.status": restore,
        "review.updatedAt": at,
      },
      $unset: { "review.reviewerId": "" },
    },
  );
  if (!result.modifiedCount) return { error: "That submission is no longer waiting — refresh the page." };
  await collections.articleRevisions.updateOne(
    { articleId: doc._id, rev: doc.review?.revision ?? 0 },
    { $set: { status: "withdrawn" } },
  );
  await recordEvent({
    articleId: doc._id,
    slug: doc.slug,
    rev: doc.review?.revision ?? 0,
    prevStatus: status,
    newStatus: restore,
    action: "withdraw",
    actor,
  });
  return { slug: doc.slug };
}

// ── Reviewer operations ────────────────────────────────────────────────────

async function notifyReviewersOfSubmission(
  articleId: ObjectId,
  slug: string,
  title: string,
  desk: string,
  rev: number,
) {
  const reviewers = await reviewersForDesk(desk).catch(() => []);
  await notifyEditorialUsers(
    {
      key: `submit:${String(articleId)}:${rev}`,
      title: "Story submitted for review",
      body: title,
      url: `/newsroom/approvals/${String(articleId)}`,
    },
    reviewers.map((r) => r.id),
  ).catch(() => {});
}

async function notifyAuthor(
  doc: StoredArticle,
  key: string,
  title: string,
  url: string,
) {
  const owner = storyOwnerId(doc);
  if (!owner || !ObjectId.isValid(owner)) return;
  await notifyEditorialUsers({ key, title, body: doc.title, url }, [owner]).catch(() => {});
}

// Takes a pending submission into review under the calling editor.
export async function startReview(
  articleId: string,
  actor: SessionActor,
): Promise<Result<{ slug: string }>> {
  await connect();
  const doc = await loadArticle(articleId);
  if (!doc) return { error: "Story not found." };
  const status = statusOf(doc);
  const check = checkTransition("start_review", actor, actorCtx(doc));
  if (!check.ok) return check;

  const at = now();
  const result = await collections.articles.updateOne(
    { _id: doc._id, "review.status": "pending_review", "review.revision": doc.review?.revision ?? 0 },
    {
      $set: {
        "review.status": "under_review",
        "review.reviewerId": actor.id,
        "review.reviewStartedAt": at,
        "review.updatedAt": at,
      },
    },
  );
  if (!result.modifiedCount) {
    return { error: "Another reviewer already picked this up — refresh the queue." };
  }
  await collections.articleRevisions.updateOne(
    { articleId: doc._id, rev: doc.review?.revision ?? 0 },
    { $set: { status: "under_review", reviewedBy: actor.id } },
  );
  await recordEvent({
    articleId: doc._id,
    slug: doc.slug,
    rev: doc.review?.revision ?? 0,
    prevStatus: status,
    newStatus: "under_review",
    action: "start_review",
    actor,
  });
  await notifyAuthor(
    doc,
    `review-start:${String(doc._id)}:${doc.review?.revision ?? 0}`,
    "An editor started reviewing your story",
    `/profile/submissions/${String(doc._id)}`,
  );
  return { slug: doc.slug };
}

// Checklist state is stored against the reviewed revision — an approval only
// counts items ticked on the exact version under review.
export async function saveChecklist(
  articleId: string,
  items: Record<string, boolean>,
  actor: SessionActor,
): Promise<Result<{ saved: number }>> {
  await connect();
  const doc = await loadArticle(articleId);
  if (!doc) return { error: "Story not found." };
  if (!canReviewDesk(actor, doc.review?.desk ?? doc.section)) {
    return { error: "You don't review this desk." };
  }
  const clean: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(items ?? {})) {
    if (isChecklistItemId(key)) clean[key] = value === true;
  }
  const rev = doc.review?.revision ?? 0;
  const result = await collections.articleRevisions.updateOne(
    { articleId: doc._id, rev, status: { $in: ["submitted", "under_review"] } },
    { $set: { checklist: clean, checklistBy: actor.id, checklistAt: now() } },
  );
  if (!result.matchedCount) return { error: "That revision is no longer under review." };
  return { saved: Object.keys(clean).length };
}

// Approves the exact submitted revision and publishes it — immediately, or at
// the requested future date when the story was never published before.
export async function approveSubmission(
  articleId: string,
  actor: SessionActor,
  opts: { publishAt?: string | null } = {},
): Promise<Result<{ slug: string; published: boolean; scheduledFor?: string }>> {
  await connect();
  const doc = await loadArticle(articleId);
  if (!doc) return { error: "Story not found." };
  const status = statusOf(doc);
  const check = checkTransition("approve", actor, actorCtx(doc));
  if (!check.ok) return check;

  const rev = doc.review?.revision ?? 0;
  const revision = (await collections.articleRevisions.findOne({
    articleId: doc._id,
    rev,
  })) as ArticleRevisionDoc | null;
  if (!revision || !["submitted", "under_review"].includes(revision.status)) {
    return { error: "The submitted revision could not be found — refresh the page." };
  }

  const required = await requiredChecklist();
  const missing = missingChecklistItems(revision.checklist, required);
  if (missing.length) {
    return { error: `Complete the checklist first: ${missing.join(", ")}.` };
  }

  // A future date only schedules a FIRST publish; edits to a live story go
  // live on approval so the public version can't be silently unpublished.
  const requested = opts.publishAt ? new Date(opts.publishAt) : null;
  // An early-access start instant is itself a scheduled first publish — the
  // story goes live into its members-only window at startAt.
  const eaStartRaw = (revision.content as RevisionContent).earlyAccess?.startAt;
  const eaStart =
    eaStartRaw && !requested
      ? new Date(eaStartRaw as unknown as Date)
      : null;
  const firstPublish = !doc.publishedAt;
  const scheduledFor =
    firstPublish &&
    requested &&
    !Number.isNaN(requested.getTime()) &&
    requested.getTime() > Date.now()
      ? requested
      : firstPublish && eaStart && !Number.isNaN(eaStart.getTime()) && eaStart.getTime() > Date.now()
        ? eaStart
        : null;
  const nextStatus: ReviewStatus = scheduledFor ? "scheduled" : "published";
  const at = now();

  const { set, unset } = contentToArticleFields(revision.content as RevisionContent);
  const result = await collections.articles.updateOne(
    {
      _id: doc._id,
      "review.status": { $in: ["pending_review", "under_review"] },
      "review.revision": rev,
    },
    {
      $set: {
        ...set,
        updatedAt: at,
        ...(scheduledFor
          ? { publishedAt: scheduledFor, "review.scheduledFor": scheduledFor }
          : doc.publishedAt
            ? {}
            : { publishedAt: at }),
        "review.status": nextStatus,
        "review.reviewedBy": actor.id,
        "review.reviewerId": actor.id,
        "review.reviewCompletedAt": at,
        "review.approvedBy": actor.id,
        "review.approvedAt": at,
        "review.approvedRevision": rev,
        "review.updatedAt": at,
        // Accountability stamps — approval never alters public authorship.
        reviewedBy: actor.id,
        publishedBy: actor.id,
      },
      $unset: { ...unset, "review.draftRev": "" },
    },
  );
  if (!result.modifiedCount) {
    return { error: "This revision was already decided by another reviewer — refresh the queue." };
  }

  await collections.articleRevisions.updateOne(
    { articleId: doc._id, rev },
    { $set: { status: "approved", reviewedBy: actor.id, reviewedAt: at } },
  );
  await recordEvent({
    articleId: doc._id,
    slug: doc.slug,
    rev,
    prevStatus: status,
    newStatus: nextStatus,
    action: "approve",
    actor,
    override: check.override,
    note: scheduledFor ? `Scheduled for ${scheduledFor.toISOString()}` : undefined,
  });
  await notifyAuthor(
    doc,
    `approved:${String(doc._id)}:${rev}`,
    scheduledFor ? "Your story was approved and scheduled" : "Your story was approved and published",
    `/profile/submissions/${String(doc._id)}`,
  );
  await queuePublishJob(doc.slug);
  void queueAudioIfAuto(doc.slug);
  return {
    slug: doc.slug,
    published: !scheduledFor,
    ...(scheduledFor ? { scheduledFor: scheduledFor.toISOString() } : {}),
  };
}

// Sends a submission back with required feedback; the author edits and
// resubmits a new revision.
export async function requestChanges(
  articleId: string,
  feedback: string,
  actor: SessionActor,
): Promise<Result<{ slug: string }>> {
  const text = String(feedback ?? "").trim();
  if (text.length < 10) return { error: "Tell the journalist what needs to change (10+ characters)." };
  await connect();
  const doc = await loadArticle(articleId);
  if (!doc) return { error: "Story not found." };
  const status = statusOf(doc);
  const check = checkTransition("request_changes", actor, actorCtx(doc));
  if (!check.ok) return check;

  const at = now();
  const result = await collections.articles.updateOne(
    {
      _id: doc._id,
      "review.status": { $in: ["pending_review", "under_review"] },
      "review.revision": doc.review?.revision ?? 0,
    },
    {
      $set: {
        "review.status": "changes_requested",
        "review.feedback": text.slice(0, 2000),
        "review.reviewedBy": actor.id,
        "review.reviewerId": actor.id,
        "review.reviewCompletedAt": at,
        "review.updatedAt": at,
      },
    },
  );
  if (!result.modifiedCount) {
    return { error: "This revision was already decided by another reviewer — refresh the queue." };
  }
  const rev = doc.review?.revision ?? 0;
  await collections.articleRevisions.updateOne(
    { articleId: doc._id, rev },
    { $set: { status: "changes_requested", reviewedBy: actor.id, reviewedAt: at, feedback: text.slice(0, 2000) } },
  );
  await recordEvent({
    articleId: doc._id,
    slug: doc.slug,
    rev,
    prevStatus: status,
    newStatus: "changes_requested",
    action: "request_changes",
    actor,
    feedback: text.slice(0, 2000),
  });
  await notifyAuthor(
    doc,
    `changes:${String(doc._id)}:${rev}`,
    "An editor requested changes on your story",
    `/profile/submissions/${String(doc._id)}`,
  );
  return { slug: doc.slug };
}

// Rejects a submission with a required reason. Live stories keep serving the
// previously approved version — rejection only kills the pending revision.
export async function rejectSubmission(
  articleId: string,
  reason: string,
  actor: SessionActor,
): Promise<Result<{ slug: string }>> {
  const text = String(reason ?? "").trim();
  if (text.length < 10) return { error: "Give a reason for rejecting this story (10+ characters)." };
  await connect();
  const doc = await loadArticle(articleId);
  if (!doc) return { error: "Story not found." };
  const status = statusOf(doc);
  const check = checkTransition("reject", actor, actorCtx(doc));
  if (!check.ok) return check;

  const at = now();
  const result = await collections.articles.updateOne(
    {
      _id: doc._id,
      "review.status": { $in: ["pending_review", "under_review"] },
      "review.revision": doc.review?.revision ?? 0,
    },
    {
      $set: {
        "review.status": "rejected",
        "review.rejectionReason": text.slice(0, 2000),
        "review.reviewedBy": actor.id,
        "review.reviewerId": actor.id,
        "review.reviewCompletedAt": at,
        "review.updatedAt": at,
      },
    },
  );
  if (!result.modifiedCount) {
    return { error: "This revision was already decided by another reviewer — refresh the queue." };
  }
  const rev = doc.review?.revision ?? 0;
  await collections.articleRevisions.updateOne(
    { articleId: doc._id, rev },
    { $set: { status: "rejected", reviewedBy: actor.id, reviewedAt: at, feedback: text.slice(0, 2000) } },
  );
  await recordEvent({
    articleId: doc._id,
    slug: doc.slug,
    rev,
    prevStatus: status,
    newStatus: "rejected",
    action: "reject",
    actor,
    feedback: text.slice(0, 2000),
  });
  await notifyAuthor(
    doc,
    `rejected:${String(doc._id)}:${rev}`,
    "Your story was rejected",
    `/profile/submissions/${String(doc._id)}`,
  );
  return { slug: doc.slug };
}

// Admin assigns (or clears, with null) the reviewer on a queued submission.
export async function assignReviewer(
  articleId: string,
  reviewerId: string | null,
  actor: SessionActor,
): Promise<Result<{ slug: string }>> {
  await connect();
  const doc = await loadArticle(articleId);
  if (!doc) return { error: "Story not found." };
  const status = statusOf(doc);
  const check = checkTransition("assign", actor, actorCtx(doc));
  if (!check.ok) return check;

  let reviewerName: string | undefined;
  if (reviewerId) {
    if (!ObjectId.isValid(reviewerId)) return { error: "Unknown reviewer." };
    const reviewer = await collections.users.findOne(
      { _id: new ObjectId(reviewerId) },
      { projection: { role: 1, name: 1, desks: 1 } },
    );
    const role = reviewer?.role === "editorial" ? "editor" : reviewer?.role;
    if (!reviewer || (role !== "admin" && role !== "editor")) {
      return { error: "Choose an editor or admin as reviewer." };
    }
    const desk = doc.review?.desk ?? doc.section;
    if (role === "editor" && Array.isArray(reviewer.desks) && reviewer.desks.length && !reviewer.desks.includes(desk)) {
      return { error: "That editor doesn't cover this desk." };
    }
    reviewerName = reviewer.name;
  }

  const at = now();
  const result = await collections.articles.updateOne(
    { _id: doc._id, "review.status": { $in: QUEUE_STATUSES } },
    {
      $set: {
        "review.updatedAt": at,
        ...(reviewerId ? { "review.reviewerId": reviewerId } : {}),
      },
      ...(!reviewerId ? { $unset: { "review.reviewerId": "" } } : {}),
    },
  );
  if (!result.modifiedCount) return { error: "That submission is no longer in the queue." };
  await recordEvent({
    articleId: doc._id,
    slug: doc.slug,
    rev: doc.review?.revision ?? 0,
    prevStatus: status,
    newStatus: status,
    action: "assign",
    actor,
    note: reviewerId ? `Assigned to ${reviewerName ?? reviewerId}` : "Assignment cleared",
  });
  if (reviewerId) {
    await notifyEditorialUsers(
      {
        key: `assign:${String(doc._id)}:${doc.review?.revision ?? 0}:${reviewerId}`,
        title: "A story was assigned to you for review",
        body: doc.title,
        url: `/newsroom/approvals/${String(doc._id)}`,
      },
      [reviewerId],
    ).catch(() => {});
  }
  return { slug: doc.slug };
}

// Admin override: pushes an approved/scheduled story live immediately.
export async function publishNow(
  articleId: string,
  actor: SessionActor,
): Promise<Result<{ slug: string }>> {
  await connect();
  const doc = await loadArticle(articleId);
  if (!doc) return { error: "Story not found." };
  const status = statusOf(doc);
  const check = checkTransition("publish_now", actor, actorCtx(doc));
  if (!check.ok) return check;

  const at = now();
  const result = await collections.articles.updateOne(
    { _id: doc._id, "review.status": { $in: ["approved", "scheduled"] } },
    {
      $set: {
        publishedAt: at,
        updatedAt: at,
        "review.status": "published",
        "review.updatedAt": at,
      },
      $unset: { "review.scheduledFor": "" },
    },
  );
  if (!result.modifiedCount) return { error: "That story is already live." };
  await recordEvent({
    articleId: doc._id,
    slug: doc.slug,
    rev: doc.review?.revision ?? 0,
    prevStatus: status,
    newStatus: "published",
    action: "publish_now",
    actor,
    override: true,
  });
  await notifyAuthor(
    doc,
    `published:${String(doc._id)}:${doc.review?.revision ?? 0}`,
    "Your story is now live",
    `/profile/submissions/${String(doc._id)}`,
  );
  await queuePublishJob(doc.slug);
  void queueAudioIfAuto(doc.slug);
  return { slug: doc.slug };
}

// ── Checklist configuration ────────────────────────────────────────────────

export async function requiredChecklist(): Promise<ChecklistItemId[]> {
  await connect();
  const doc = await collections.settings.findOne({ _id: "editorialChecklist" });
  try {
    const parsed = JSON.parse(doc?.value ?? "") as { required?: string[] };
    const items = (Array.isArray(parsed.required) ? parsed.required : []).filter(isChecklistItemId);
    return items.length ? items : [...DEFAULT_REQUIRED_ITEMS];
  } catch {
    return [...DEFAULT_REQUIRED_ITEMS];
  }
}

export async function saveRequiredChecklist(
  items: unknown,
  actor: SessionActor,
): Promise<Result<{ required: ChecklistItemId[] }>> {
  if (actor.role !== "admin") return { error: "Only admins can change the checklist." };
  const required = (Array.isArray(items) ? items : []).filter(isChecklistItemId);
  await connect();
  await collections.settings.updateOne(
    { _id: "editorialChecklist" },
    { $set: { value: JSON.stringify({ required }) } },
    { upsert: true },
  );
  return { required };
}

// ── Queries powering the dashboards ────────────────────────────────────────

export type SubmissionRow = {
  id: string;
  slug: string;
  title: string;
  dek: string;
  image?: string;
  section: string;
  subsection?: string;
  status: ReviewStatus;
  statusLabel: string;
  revision: number;
  submittedAt?: string;
  updatedAt?: string;
  publishedAt?: string;
  scheduledFor?: string;
  reviewerName?: string;
  feedback?: string;
  hasDraftRevision: boolean;
};

const REVIEW_PROJECTION = {
  slug: 1, title: 1, dek: 1, image: 1, section: 1, subsection: 1, authorId: 1,
  publishedAt: 1, updatedAt: 1, review: 1, readMinutes: 1,
};

async function reviewerNames(ids: (string | undefined)[]): Promise<Map<string, string>> {
  const valid = [...new Set(ids.filter((id): id is string => Boolean(id && ObjectId.isValid(id))))];
  if (!valid.length) return new Map();
  const users = await collections.users
    .find({ _id: { $in: valid.map((id) => new ObjectId(id)) } }, { projection: { name: 1 } })
    .toArray();
  return new Map(users.map((user) => [String(user._id), String(user.name ?? "")]));
}

function toRow(
  doc: StoredArticle,
  names: Map<string, string>,
  image: string | undefined = doc.image,
): SubmissionRow {
  const status = statusOf(doc);
  return {
    id: String(doc._id),
    slug: doc.slug,
    title: doc.title,
    dek: doc.dek,
    image,
    section: doc.section,
    subsection: doc.subsection,
    status,
    statusLabel: STATUS_LABELS[status],
    revision: doc.review?.revision ?? 0,
    submittedAt: doc.review?.submittedAt?.toISOString(),
    updatedAt: doc.updatedAt?.toISOString(),
    publishedAt: doc.publishedAt?.toISOString(),
    scheduledFor: doc.review?.scheduledFor?.toISOString(),
    reviewerName: doc.review?.reviewerId ? names.get(doc.review.reviewerId) : undefined,
    feedback: doc.review?.feedback ?? doc.review?.rejectionReason,
    hasDraftRevision: doc.review?.draftRev !== undefined,
  };
}

const TAB_FILTERS: Record<string, ReviewStatus[]> = {
  pending: ["pending_review"],
  under_review: ["under_review"],
  changes_requested: ["changes_requested"],
  approved: ["approved"],
  scheduled: ["scheduled"],
  published: ["published"],
  rejected: ["rejected"],
  drafts: ["draft"],
};

export async function mySubmissions(
  actor: SessionActor,
  params: {
    tab?: string;
    q?: string;
    desk?: string;
    from?: string;
    to?: string;
    sort?: string;
    page?: number;
    pageSize?: number;
  },
): Promise<{ total: number; rows: SubmissionRow[]; counts: Record<string, number>; page: number; pageSize: number }> {
  await connect();
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(50, Math.max(5, params.pageSize ?? 15));
  const filter: Record<string, unknown> = {
    ...storyOwnerFilter(actor.id),
    "review.status": { $exists: true },
  };
  const statuses = TAB_FILTERS[params.tab ?? ""];
  if (statuses) filter["review.status"] = { $in: statuses };
  if (params.desk) filter.section = String(params.desk);
  if (params.q) {
    const rx = { $regex: String(params.q).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
    filter.$or = [{ title: rx }, { dek: rx }];
  }
  const range: Record<string, Date> = {};
  if (params.from) {
    const from = new Date(params.from);
    if (!Number.isNaN(from.getTime())) range.$gte = from;
  }
  if (params.to) {
    const to = new Date(params.to);
    if (!Number.isNaN(to.getTime())) range.$lte = new Date(to.getTime() + 86399999);
  }
  if (Object.keys(range).length) filter["review.submittedAt"] = range;

  const sort: Record<string, 1 | -1> =
    params.sort === "oldest"
      ? { "review.submittedAt": 1 }
      : params.sort === "newest"
        ? { "review.submittedAt": -1 }
        : { "review.updatedAt": -1 };

  const [docs, total, countRows] = await Promise.all([
    collections.articles
      .find(filter, { projection: REVIEW_PROJECTION })
      .sort(sort)
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .toArray(),
    collections.articles.countDocuments(filter),
    collections.articles
      .aggregate<{ _id: string; n: number }>([
        { $match: { ...storyOwnerFilter(actor.id), "review.status": { $exists: true } } },
        { $group: { _id: "$review.status", n: { $sum: 1 } } },
      ])
      .toArray(),
  ]);
  const storedDocs = docs as unknown as StoredArticle[];
  const activeRevisions = storedDocs.flatMap((doc) => {
    const rev = doc.review?.revision;
    return rev && rev > 0 ? [{ articleId: doc._id, rev }] : [];
  });
  const [names, revisionDocs] = await Promise.all([
    reviewerNames(storedDocs.map((doc) => doc.review?.reviewerId)),
    activeRevisions.length
      ? collections.articleRevisions
          .find(
            { $or: activeRevisions },
            { projection: { articleId: 1, rev: 1, "content.image": 1 } },
          )
          .toArray()
      : Promise.resolve([]),
  ]);
  const revisionImages = new Map<string, string | null>();
  for (const revision of revisionDocs) {
    const image = revision.content?.image;
    if (typeof image === "string" || image === null) {
      revisionImages.set(`${revision.articleId}:${revision.rev}`, image);
    }
  }
  const counts: Record<string, number> = { all: 0 };
  for (const row of countRows) {
    counts[row._id] = row.n;
    counts.all += row.n;
  }
  return {
    total,
    rows: storedDocs.map((doc) => {
      const key = `${doc._id}:${doc.review?.revision ?? 0}`;
      const image = revisionImages.has(key)
        ? revisionImages.get(key) ?? undefined
        : doc.image;
      return toRow(doc, names, image);
    }),
    counts,
    page,
    pageSize,
  };
}

export type SubmissionDetail = {
  row: SubmissionRow;
  authorId?: string;
  authorName?: string;
  events: {
    id: string;
    action: string;
    prevStatus: string;
    newStatus: string;
    actorName?: string;
    actorRole?: string;
    feedback?: string;
    note?: string;
    at: string;
    rev: number;
    override?: boolean;
  }[];
  revisions: { rev: number; status: string; submittedAt?: string; reviewedAt?: string; feedback?: string }[];
  content: RevisionContent | null;
};

// The author's private view of one submission — or a reviewer's. `content` is
// the submitted revision under review when one exists, else the live fields.
export async function submissionDetail(
  idOrSlug: string,
  actor: SessionActor,
): Promise<SubmissionDetail | { error: string } | null> {
  await connect();
  const doc = await loadArticle(idOrSlug);
  if (!doc) return null;
  const own = storyOwnerId(doc) === actor.id;
  const reviewer = canReviewDesk(actor, doc.review?.desk ?? doc.section);
  if (!own && !reviewer) return { error: "You don't have access to this submission." };

  const rev = doc.review?.revision ?? 0;
  const ownerForLookup = storyOwnerId(doc);
  const [events, revisions, activeRev, author] = await Promise.all([
    collections.approvalEvents.find({ articleId: doc._id }).sort({ at: 1 }).toArray(),
    collections.articleRevisions
      .find(
        { articleId: doc._id },
        { projection: { rev: 1, status: 1, submittedAt: 1, reviewedAt: 1, feedback: 1 } },
      )
      .sort({ rev: -1 })
      .toArray(),
    rev
      ? collections.articleRevisions.findOne({ articleId: doc._id, rev })
      : Promise.resolve(null),
    ownerForLookup && ObjectId.isValid(ownerForLookup)
      ? collections.users.findOne({ _id: new ObjectId(ownerForLookup) }, { projection: { name: 1 } })
      : Promise.resolve(null),
  ]);
  const names = await reviewerNames([doc.review?.reviewerId]);
  const content = (activeRev?.content as RevisionContent | undefined) ?? null;
  return {
    row: toRow(doc, names),
    authorId: storyOwnerId(doc),
    authorName: author?.name ?? doc.author,
    events: events.map((event) => ({
      id: String(event._id),
      action: event.action,
      prevStatus: event.prevStatus,
      newStatus: event.newStatus,
      actorName: event.actorName,
      actorRole: event.actorRole,
      feedback: event.feedback,
      note: event.note,
      at: event.at.toISOString(),
      rev: event.rev,
      override: event.override,
    })),
    revisions: revisions.map((r) => ({
      rev: r.rev,
      status: r.status,
      submittedAt: r.submittedAt?.toISOString(),
      reviewedAt: r.reviewedAt?.toISOString(),
      feedback: r.feedback,
    })),
    content,
  };
}

// ── Approval queue (editor/admin) ──────────────────────────────────────────

export async function approvalQueue(
  actor: SessionActor,
  params: {
    tab?: string;
    q?: string;
    desk?: string;
    reviewer?: string;
    mine?: boolean;
    unassigned?: boolean;
    sort?: string;
    page?: number;
    pageSize?: number;
  },
): Promise<{ total: number; rows: (SubmissionRow & { authorName?: string; waitingHours?: number; wordCount?: number })[]; counts: Record<string, number>; page: number; pageSize: number } | { error: string }> {
  if (actor.role !== "admin" && actor.role !== "editor") {
    return { error: "Only editors and admins can see the approval queue." };
  }
  await connect();
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(50, Math.max(5, params.pageSize ?? 15));

  const filter: Record<string, unknown> = { "review.status": { $exists: true } };
  // Editors only see their desks; admins see everything.
  if (actor.role === "editor" && actor.desks?.length) {
    filter.section = { $in: actor.desks };
  }
  const queueTabs: Record<string, ReviewStatus[]> = {
    pending: ["pending_review"],
    under_review: ["under_review"],
    changes_requested: ["changes_requested"],
    approved: ["approved"],
    scheduled: ["scheduled"],
    rejected: ["rejected"],
  };
  const statuses = queueTabs[params.tab ?? ""];
  if (statuses) {
    filter["review.status"] = { $in: statuses };
  } else if (!params.tab || params.tab === "queue") {
    filter["review.status"] = { $in: QUEUE_STATUSES };
  }
  if (params.desk) filter.section = String(params.desk);
  if (params.q) {
    filter.title = { $regex: String(params.q).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  }
  if (params.mine) filter["review.reviewerId"] = actor.id;
  else if (params.unassigned) filter["review.reviewerId"] = { $exists: false };
  else if (params.reviewer && ObjectId.isValid(params.reviewer)) {
    filter["review.reviewerId"] = params.reviewer;
  }

  const sort: Record<string, 1 | -1> =
    params.sort === "newest"
      ? { "review.submittedAt": -1 }
      : params.sort === "updated"
        ? { "review.updatedAt": -1 }
        : { "review.submittedAt": 1 }; // oldest first — the queue default

  const base = { ...filter };
  delete base["review.status"];
  const countMatch: Record<string, unknown> = { "review.status": { $exists: true } };
  if (actor.role === "editor" && actor.desks?.length) countMatch.section = { $in: actor.desks };

  const [docs, total, countRows] = await Promise.all([
    collections.articles
      .find(filter, { projection: { ...REVIEW_PROJECTION, body: 1, author: 1 } })
      .sort(sort)
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .toArray(),
    collections.articles.countDocuments(filter),
    collections.articles
      .aggregate<{ _id: string; n: number }>([
        { $match: countMatch },
        { $group: { _id: "$review.status", n: { $sum: 1 } } },
      ])
      .toArray(),
  ]);
  void base;

  const stored = docs as unknown as StoredArticle[];
  const [names, authors] = await Promise.all([
    reviewerNames(stored.map((doc) => doc.review?.reviewerId)),
    reviewerNames(stored.map((doc) => storyOwnerId(doc))),
  ]);
  const counts: Record<string, number> = { all: 0 };
  for (const row of countRows) {
    counts[row._id] = row.n;
    counts.all += row.n;
  }
  const rows = stored.map((doc) => {
    const row = toRow(doc, names);
    const words = (doc.body ?? []).join(" ").replace(/<[^>]*>/g, " ").split(/\s+/).filter(Boolean).length;
    return {
      ...row,
      authorName: storyOwnerId(doc) ? authors.get(storyOwnerId(doc)!) ?? doc.author : doc.author,
      waitingHours: doc.review?.submittedAt
        ? Math.max(0, Math.floor((Date.now() - doc.review.submittedAt.getTime()) / 3_600_000))
        : undefined,
      wordCount: words,
    };
  });
  return { total, rows, counts, page, pageSize };
}

// Full review payload: the submitted revision's frozen content, checklist,
// timeline and the live story shell.
export async function approvalDetail(
  articleId: string,
  actor: SessionActor,
): Promise<
  | {
      row: SubmissionRow;
      content: RevisionContent;
      revision: { rev: number; status: string; checklist?: Record<string, boolean>; submittedAt?: string };
      events: SubmissionDetail["events"];
      requiredItems: ChecklistItemId[];
      reviewers: { id: string; name: string; role: string }[];
      authorName?: string;
    }
  | { error: string }
  | null
> {
  await connect();
  const doc = await loadArticle(articleId);
  if (!doc) return null;
  const desk = doc.review?.desk ?? doc.section;
  if (!canReviewDesk(actor, desk)) return { error: "You don't review this desk." };

  const rev = doc.review?.revision ?? 0;
  const revision = (await collections.articleRevisions.findOne({
    articleId: doc._id,
    rev,
  })) as ArticleRevisionDoc | null;
  const ownerForLookup = storyOwnerId(doc);
  const [events, requiredItems, eligible, names, author] = await Promise.all([
    collections.approvalEvents.find({ articleId: doc._id }).sort({ at: 1 }).toArray(),
    requiredChecklist(),
    reviewersForDesk(desk),
    reviewerNames([doc.review?.reviewerId]),
    ownerForLookup && ObjectId.isValid(ownerForLookup)
      ? collections.users.findOne({ _id: new ObjectId(ownerForLookup) }, { projection: { name: 1 } })
      : Promise.resolve(null),
  ]);
  const content = (revision?.content as RevisionContent | undefined) ?? {
    // Never-submitted stories (legacy) have no revision — present the live
    // fields so the reviewer still sees the article.
    title: doc.title,
    dek: doc.dek,
    lead: doc.lead ?? "",
    body: doc.body,
    author: doc.author,
    authorType: doc.authorType,
    authorId: doc.authorId,
    authorSlug: doc.authorSlug,
    externalAuthors: doc.externalAuthors,
    editorialDeskId: doc.editorialDeskId,
    editorialDeskSlug: doc.editorialDeskSlug,
    authors: doc.authors,
    authorIds: doc.authorIds,
    city: doc.city,
    section: doc.section,
    sectionId: doc.sectionId,
    subsection: doc.subsection,
    subsectionId: doc.subsectionId,
    // Legacy docs may predate the classification fields — keep the snapshot
    // honest with the same defaults prepareArticle would produce.
    articleType: isArticleType(doc.articleType) ? doc.articleType : DEFAULT_ARTICLE_TYPE,
    relatedSections: doc.relatedSections ?? [],
    relatedSectionIds: doc.relatedSectionIds,
    relatedSubsections: doc.relatedSubsections,
    relatedSubsectionIds: doc.relatedSubsectionIds,
    locations: doc.locations,
    topics: doc.topics,
    seriesId: doc.seriesId,
    seriesSlug: doc.seriesSlug,
    seriesName: doc.seriesName,
    sponsored: Boolean(doc.sponsored),
    // Access + deep-dive fields — legacy docs predating them fall back to
    // the same defaults prepareArticle stamps.
    accessLevel: isAccessLevel(doc.accessLevel) ? doc.accessLevel : "public",
    earlyAccess: doc.earlyAccess,
    executiveSummary: doc.executiveSummary,
    keyTakeaways: doc.keyTakeaways,
    previewBlocks: doc.previewBlocks,
    image: doc.image,
    ...(doc.imageAlt ? { imageAlt: doc.imageAlt } : {}),
    ...(doc.imageCaption ? { imageCaption: doc.imageCaption } : {}),
    ...(doc.imageCredit ? { imageCredit: doc.imageCredit } : {}),
    ...(doc.imageMeta ? { imageMeta: doc.imageMeta } : {}),
    tags: doc.tags ?? [],
    sources: doc.sources ?? [],
    related: doc.related ?? [],
    seo: doc.seo ?? {},
    breaking: Boolean(doc.breaking),
    premium: Boolean(doc.premium),
    pullQuote: doc.pullQuote,
    readMinutes: doc.readMinutes,
    wordCount: (doc.body ?? []).join(" ").replace(/<[^>]*>/g, " ").split(/\s+/).filter(Boolean).length,
    publishAt: null,
  };
  return {
    row: toRow(doc, names),
    content,
    revision: {
      rev,
      status: revision?.status ?? "none",
      checklist: revision?.checklist,
      submittedAt: revision?.submittedAt?.toISOString(),
    },
    events: events.map((event) => ({
      id: String(event._id),
      action: event.action,
      prevStatus: event.prevStatus,
      newStatus: event.newStatus,
      actorName: event.actorName,
      actorRole: event.actorRole,
      feedback: event.feedback,
      note: event.note,
      at: event.at.toISOString(),
      rev: event.rev,
      override: event.override,
    })),
    requiredItems,
    reviewers: eligible.map((r) => ({ id: r.id, name: r.name ?? "Editor", role: r.role })),
    authorName: author?.name ?? doc.author,
  };
}

// Dashboard headline numbers for editors/admins.
export async function approvalStats(actor: SessionActor): Promise<Record<string, number>> {
  await connect();
  const filter: Record<string, unknown> = { "review.status": { $exists: true } };
  if (actor.role === "editor" && actor.desks?.length) filter.section = { $in: actor.desks };
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const [statusRows, approvedToday, publishedToday] = await Promise.all([
    collections.articles
      .aggregate<{ _id: string; n: number }>([
        { $match: filter },
        { $group: { _id: "$review.status", n: { $sum: 1 } } },
      ])
      .toArray(),
    collections.approvalEvents.countDocuments({ action: "approve", at: { $gte: today } }),
    collections.approvalEvents.countDocuments({
      action: { $in: ["approve", "publish_now"] },
      newStatus: "published",
      at: { $gte: today },
    }),
  ]);
  const counts: Record<string, number> = { approvedToday, publishedToday };
  for (const row of statusRows) counts[row._id] = row.n;
  return counts;
}

// The nav badge — how many submissions are waiting in the actor's queue.
export async function pendingCount(actor: SessionActor): Promise<number> {
  if (actor.role !== "admin" && actor.role !== "editor") return 0;
  await connect();
  const filter: Record<string, unknown> = { "review.status": "pending_review" };
  if (actor.role === "editor" && actor.desks?.length) filter.section = { $in: actor.desks };
  return collections.articles.countDocuments(filter);
}
