"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { Fragment, useEffect, useRef, useState, useTransition } from "react";
import {
  saveStory,
  saveStoryEdits,
  searchArticles,
  updateStoryImageUsage,
  type ArticleInput,
  type RelatedPick,
} from "@/app/actions";
import ArticleEditor from "@/components/ArticleEditor";
import ArticleBodyBlock from "@/components/ArticleBodyBlock";
import CoAuthorInput from "@/components/CoAuthorInput";
import EditorHeader from "@/components/EditorHeader";
import EditorRailTabs, { type EditorTab } from "@/components/EditorRailTabs";
import FeatureImagePicker, { type PickedImage } from "@/components/FeatureImagePicker";
import InfoTip from "@/components/InfoTip";
import Modal from "@/components/Modal";
import { ADULT_WORDS_MESSAGE, findAdultWords, hasAdultWords } from "@/lib/censor";
import { proofread, type ProofIssue } from "@/lib/proofread";
import type { EditableArticle, Section } from "@/lib/api";
import { uploadArticleImage } from "@/lib/image";
import type { ImageMeta } from "@/lib/queries";
import { ARTICLE_TYPES, DEFAULT_ARTICLE_TYPE } from "@/lib/taxonomy";
import { staticLocationOptions, type LocationOptions } from "@/lib/locations";
import { joinByline } from "@/lib/attribution";
import {
  ACCESS_LEVELS,
  EARLY_ACCESS_FINAL_LEVELS,
  EARLY_ACCESS_PRESETS,
  MAX_KEY_TAKEAWAYS,
  MAX_PREVIEW_BLOCKS,
  isAccessLevel,
  storedAccessLevel,
} from "@/lib/entitlements";

const DRAFT_KEY = "meridian-cms-draft";
const REVISIONS_KEY = "meridian-cms-revisions";
const MAX_REVISIONS = 10;
const MAX_TAGS = 8;
const MAX_SOURCES = 8;
const MAX_RELATED = 3;
const MIN_TITLE = 10;
const MIN_DEK = 10;
const MIN_LEAD = 30;

type FieldName =
  | "title"
  | "section"
  | "subsection"
  | "dek"
  | "author"
  | "city"
  | "lead"
  | "body"
  | "related";

type Source = { label: string; url: string };
type ExternalAuthorPick = { name: string; organisation: string; profileUrl: string };
type AuthorTypePick = "registered" | "external" | "desk";

// A registered account the story can be credited to — the picker's option
// shape (the same one lib/queries.ts listRegisteredAuthors returns).
type FormAuthor = {
  userId: string;
  name: string;
  slug: string;
  designation?: string;
  photo?: string;
};

// Editor picks — sections and subsection slugs, locations as catalogue ids.
// The server resolves them into canonical references on save.
type RelatedSubPick = { section: string; slug: string };
type LocationPick = {
  countryId?: string;
  stateId?: string;
  cityId?: string;
  regionId?: string;
  district?: string;
};

type Snapshot = {
  savedAt: number;
  title: string;
  dek: string;
  lead: string;
  body: string[];
  section: string;
  subsection?: string;
  tags: string[];
  author: string;
  city: string;
};

type Draft = Snapshot & {
  slug: string;
  slugTouched: boolean;
  authorType?: AuthorTypePick;
  authorId?: string;
  externalAuthors?: ExternalAuthorPick[];
  editorialDeskId?: string;
  coAuthors?: string[];
  publishAt: string;
  breaking: boolean;
  premium: boolean;
  commentsEnabled: boolean;
  commentModeration: "inherit" | "pre" | "post";
  articleType?: string;
  relatedSections?: string[];
  relatedSubsections?: RelatedSubPick[];
  locations?: LocationPick[];
  topics?: string[];
  series?: string;
  sponsored?: boolean;
  accessLevel?: string;
  earlyAccess?: { enabled: boolean; startAt?: string; releaseAt?: string; finalAccess?: string };
  executiveSummary?: string;
  keyTakeaways?: string[];
  previewBlocks?: number;
  quoteMode: "auto" | "custom" | "off";
  pullQuote: string;
  seoTitle: string;
  seoDesc: string;
  related: RelatedPick[];
  sources: Source[];
  imageData: string | null;
  imageAlt: string;
  imageCaption: string;
  imageCredit: string;
  imageMeta: ImageMeta | null;
  discoveryId?: string;
};

const slugify = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const stripHtml = (html: string) => html.replace(/<[^>]*>/g, " ");

const timeLabel = (savedAt: number) =>
  new Date(savedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

const readJson = <T,>(key: string): T | null => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
};

// localStorage is ~5 MB and drafts can carry embedded images, so writes fail
// soft — the draftFull note tells the writer autosave has stopped.
const writeJson = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
};

const hint = (text: string) => <small className="compose-hint">{text}</small>;

const Req = () => (
  <span className="req" aria-hidden="true">
    *
  </span>
);

function Panel({
  title,
  children,
  className = "",
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`cms-panel${className ? ` ${className}` : ""}`}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function SeoChecklistItem({
  label,
  complete,
  advice,
}: {
  label: string;
  complete: boolean;
  advice: string;
}) {
  return (
    <li>
      <strong>{label}: {complete ? "Ready" : "Needs attention"}</strong>
      <span>{advice}</span>
    </li>
  );
}

type DiscoveryPrefill = EditableArticle & {
  discoveryId: string;
  discoverySource?: { name: string; url: string };
  ai?: {
    generationId: string;
    modelName?: string;
    warnings?: string[];
    imageSuggestion?: string;
    insufficient?: boolean;
  };
};

// With `initial` the form edits an existing story: it starts from the stored
// values and never touches the new-story draft in localStorage. `prefill`
// seeds a new story from News Discovery without switching into edit mode.
export default function ArticleForm({
  sections,
  initial,
  prefill,
  studio = false,
  notifyPerms = { desk: false, global: false, breaking: false },
  canPublish = false,
  seriesList = [],
  locationOptions = staticLocationOptions(),
  me,
  registeredAuthors = [],
}: {
  sections: Section[];
  initial?: EditableArticle;
  prefill?: DiscoveryPrefill;
  studio?: boolean;
  notifyPerms?: { desk: boolean; global: boolean; breaking: boolean };
  // Admins may still publish directly; everyone else submits for review.
  canPublish?: boolean;
  seriesList?: { slug: string; name: string }[];
  locationOptions?: LocationOptions;
  // The signed-in filer — shown as Created By (internal accountability) and
  // the default registered author.
  me: { id: string; name: string; role?: string };
  // Registered accounts an admin may credit the story to (empty for other
  // roles — they can only file under themselves).
  registeredAuthors?: FormAuthor[];
}) {
  const seed = initial ?? prefill;
  const editing = Boolean(initial);
  const initialAccessLevel = storedAccessLevel(seed ?? {});
  const [title, setTitle] = useState(seed?.title ?? "");
  const [slug, setSlug] = useState(seed?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(editing);
  const [dek, setDek] = useState(seed?.dek ?? "");
  const [lead, setLead] = useState(seed?.lead ?? "");
  const [blocks, setBlocks] = useState<string[]>(seed?.body ?? []);
  const [section, setSection] = useState(seed?.section ?? "");
  const [subsection, setSubsection] = useState(seed?.subsection ?? "");
  const [articleType, setArticleType] = useState(seed?.articleType ?? DEFAULT_ARTICLE_TYPE);
  const [relatedSections, setRelatedSections] = useState<string[]>(seed?.relatedSections ?? []);
  const [relatedSubs, setRelatedSubs] = useState<RelatedSubPick[]>(
    seed?.relatedSubsections ?? [],
  );
  const [relatedSectionPick, setRelatedSectionPick] = useState("");
  const [locations, setLocations] = useState<LocationPick[]>(seed?.locations ?? []);
  const [locCountry, setLocCountry] = useState("");
  const [locState, setLocState] = useState("");
  const [locCity, setLocCity] = useState("");
  const [locRegion, setLocRegion] = useState("");
  const [locDistrict, setLocDistrict] = useState("");
  const [topics, setTopics] = useState<string[]>(seed?.topics ?? []);
  const [topicInput, setTopicInput] = useState("");
  const [series, setSeries] = useState(seed?.series ?? "");
  const [sponsored, setSponsored] = useState(seed?.sponsored ?? false);
  const [accessLevel, setAccessLevel] = useState(initialAccessLevel);
  const [eaEnabled, setEaEnabled] = useState(seed?.earlyAccess?.enabled ?? false);
  const [eaStartAt, setEaStartAt] = useState(seed?.earlyAccess?.startAt ?? "");
  const [eaReleaseAt, setEaReleaseAt] = useState(seed?.earlyAccess?.releaseAt ?? "");
  const [eaFinalAccess, setEaFinalAccess] = useState(seed?.earlyAccess?.finalAccess ?? "public");
  const [executiveSummary, setExecutiveSummary] = useState(seed?.executiveSummary ?? "");
  const [keyTakeawaysText, setKeyTakeawaysText] = useState(
    (seed?.keyTakeaways ?? []).join("\n"),
  );
  const [previewBlocks, setPreviewBlocks] = useState(
    seed?.previewBlocks !== undefined ? String(seed.previewBlocks) : "",
  );
  // Attribution — the derived byline shown in the preview only; the server
  // re-derives it from these picks on save.
  const [authorType, setAuthorType] = useState<AuthorTypePick>(
    seed?.authorType === "external" || seed?.authorType === "desk"
      ? seed.authorType
      : "registered",
  );
  const [authorId, setAuthorId] = useState(seed?.authorId ?? "");
  const [externalAuthors, setExternalAuthors] = useState<ExternalAuthorPick[]>(
    (seed?.externalAuthors ?? []).map((a) => ({
      name: a.name ?? "",
      organisation: a.organisation ?? "",
      profileUrl: a.profileUrl ?? "",
    })),
  );
  const [editorialDeskId, setEditorialDeskId] = useState(seed?.editorialDeskId ?? "");
  const [coAuthors, setCoAuthors] = useState<string[]>(seed?.coAuthors ?? []);
  const [city, setCity] = useState(seed?.city ?? "");
  const [tags, setTags] = useState<string[]>(seed?.tags ?? []);
  const [tagInput, setTagInput] = useState("");
  const [publishAt, setPublishAt] = useState("");
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [studioTab, setStudioTab] = useState<EditorTab>("publish");
  const [breaking, setBreaking] = useState(seed?.breaking ?? false);
  const [premium, setPremium] = useState(initialAccessLevel !== "public");
  const [commentsEnabled, setCommentsEnabled] = useState(seed?.commentsEnabled !== false);
  const [commentModeration, setCommentModeration] = useState<"inherit" | "pre" | "post">(
    seed?.commentModeration === "pre" || seed?.commentModeration === "post"
      ? seed.commentModeration
      : "inherit",
  );
  const [quoteMode, setQuoteMode] = useState<"auto" | "custom" | "off">(
    seed?.pullQuote === false ? "off" : typeof seed?.pullQuote === "string" ? "custom" : "auto",
  );
  const [pullQuote, setPullQuote] = useState(
    typeof seed?.pullQuote === "string" ? seed.pullQuote : "",
  );
  const [imageData, setImageData] = useState<string | null>(seed?.image ?? null);
  const [imageUrl, setImageUrl] = useState("");
  const [imageAlt, setImageAlt] = useState(seed?.imageAlt ?? "");
  const [imageCaption, setImageCaption] = useState(seed?.imageCaption ?? "");
  const [imageCredit, setImageCredit] = useState(seed?.imageCredit ?? "");
  const [imageMeta, setImageMeta] = useState<ImageMeta | null>(seed?.imageMeta ?? null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [seoTitle, setSeoTitle] = useState(seed?.seo.title ?? "");
  const [seoDesc, setSeoDesc] = useState(seed?.seo.description ?? "");
  const [related, setRelated] = useState<RelatedPick[]>(seed?.related ?? []);
  const [sources, setSources] = useState<Source[]>(seed?.sources ?? []);
  const [discoveryId, setDiscoveryId] = useState(prefill?.discoveryId ?? "");
  const [notifyOn, setNotifyOn] = useState(seed?.notify?.enabled ?? false);
  const [notifyTitle, setNotifyTitle] = useState(seed?.notify?.title ?? "");
  const [notifyBody, setNotifyBody] = useState(seed?.notify?.body ?? "");
  const [notifyAudience, setNotifyAudience] = useState(
    seed?.notify?.audience.kind === "all-push"
      ? "all-push"
      : seed?.notify?.audience.kind === "authenticated"
        ? "authenticated"
        : "desks",
  );
  const [notifyInApp, setNotifyInApp] = useState(
    seed?.notify ? seed.notify.channels.includes("IN_APP") : true,
  );
  const [notifyPush, setNotifyPush] = useState(
    seed?.notify ? seed.notify.channels.includes("WEB_PUSH") : true,
  );
  const [notifyBreaking, setNotifyBreaking] = useState(seed?.notify?.breaking ?? false);

  const [revisions, setRevisions] = useState<Snapshot[]>([]);
  const [autosavedAt, setAutosavedAt] = useState<Date | null>(null);
  const [draftFull, setDraftFull] = useState(false);
  const [restored, setRestored] = useState<number | null>(null);
  // When a discovery/AI prefill meets an existing unsaved draft, autosave stays
  // paused until the writer picks which version to keep.
  const [prefillConflict, setPrefillConflict] = useState<Draft | null>(null);
  const [preview, setPreview] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [activeIntent, setActiveIntent] = useState<"draft" | "submit" | "publish" | null>(null);
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [flagged, setFlagged] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [pending, startTransition] = useTransition();
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return;
    const handle = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(handle);
  }, [toast]);

  const [picks, setPicks] = useState<RelatedPick[]>([]);
  const [pickQuery, setPickQuery] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const restoredOnce = useRef(false);
  const lastSnapshot = useRef(0);
  const lastDiscoveryId = useRef<string | undefined>(prefill?.discoveryId);

  // The byline the public page will show — preview only; the server derives
  // the real one from the same picks on save.
  const pickedAuthor = registeredAuthors.find((a) => a.userId === (authorId || me.id));
  const authorCard = pickedAuthor ?? { userId: me.id, name: me.name, slug: "" };
  const deskByline = sections.find((s) => s.id === editorialDeskId)?.name ?? "";
  const bylinePreview =
    authorType === "external"
      ? joinByline(externalAuthors.map((a) => a.name))
      : authorType === "desk"
        ? deskByline
        : authorCard.name;

  const currentDraft = (savedAt: number): Draft => ({
    savedAt,
    title,
    dek,
    lead,
    body: blocks,
    section,
    subsection,
    tags,
    author: bylinePreview,
    authorType,
    authorId,
    externalAuthors,
    editorialDeskId,
    coAuthors,
    city,
    slug,
    slugTouched,
    publishAt,
    breaking,
    premium,
    commentsEnabled,
    commentModeration,
    articleType,
    relatedSections,
    relatedSubsections: relatedSubs,
    locations,
    topics,
    series,
    sponsored,
    accessLevel,
    earlyAccess: {
      enabled: eaEnabled,
      ...(eaStartAt ? { startAt: eaStartAt } : {}),
      ...(eaReleaseAt ? { releaseAt: eaReleaseAt } : {}),
      finalAccess: eaFinalAccess,
    },
    executiveSummary,
    keyTakeaways: keyTakeawaysText
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean),
    ...(previewBlocks.trim() ? { previewBlocks: Number(previewBlocks) } : {}),
    quoteMode,
    pullQuote,
    seoTitle,
    seoDesc,
    related,
    sources,
    imageData,
    imageAlt,
    imageCaption,
    imageCredit,
    imageMeta,
    discoveryId,
  });

  // Restore any saved draft once, after hydration. The flag lives inside the
  // timeout so StrictMode's remount (which cancels the first one) doesn't
  // permanently block the restore.
  useEffect(() => {
    const handle = setTimeout(() => {
      if (restoredOnce.current) return;
      restoredOnce.current = true;
      const stored = readJson<Draft>(DRAFT_KEY);
      const saved = editing ? null : stored;
      if (prefill && stored && (stored.title || stored.body?.length)) {
        setPrefillConflict(stored);
      } else if (saved && !prefill && (saved.title || saved.body?.length)) {
        setTitle(saved.title);
        setSlug(saved.slug);
        setSlugTouched(saved.slugTouched);
        setDek(saved.dek);
        setLead(saved.lead);
        setBlocks(saved.body ?? []);
        setSection(saved.section);
        setSubsection(saved.subsection ?? "");
        if (
          saved.authorType === "external" ||
          saved.authorType === "desk" ||
          saved.authorType === "registered"
        ) {
          setAuthorType(saved.authorType);
        }
        setAuthorId(saved.authorId ?? "");
        setExternalAuthors(saved.externalAuthors ?? []);
        setEditorialDeskId(saved.editorialDeskId ?? "");
        setCoAuthors(saved.coAuthors ?? []);
        setCity(saved.city);
        setTags(saved.tags ?? []);
        setPublishAt(saved.publishAt ?? "");
        setScheduleEnabled(Boolean(saved.publishAt));
        setBreaking(Boolean(saved.breaking));
        const savedAccessLevel = storedAccessLevel(saved);
        setPremium(savedAccessLevel !== "public");
        setArticleType(saved.articleType ?? DEFAULT_ARTICLE_TYPE);
        setRelatedSections(saved.relatedSections ?? []);
        setRelatedSubs(saved.relatedSubsections ?? []);
        setLocations(saved.locations ?? []);
        setTopics(saved.topics ?? []);
        setSeries(saved.series ?? "");
        setSponsored(Boolean(saved.sponsored));
        setAccessLevel(savedAccessLevel);
        setEaEnabled(Boolean(saved.earlyAccess?.enabled));
        setEaStartAt(saved.earlyAccess?.startAt ?? "");
        setEaReleaseAt(saved.earlyAccess?.releaseAt ?? "");
        setEaFinalAccess(saved.earlyAccess?.finalAccess ?? "public");
        setExecutiveSummary(saved.executiveSummary ?? "");
        setKeyTakeawaysText((saved.keyTakeaways ?? []).join("\n"));
        setPreviewBlocks(
          saved.previewBlocks !== undefined ? String(saved.previewBlocks) : "",
        );
        setQuoteMode(saved.quoteMode ?? "auto");
        setPullQuote(saved.pullQuote ?? "");
        setSeoTitle(saved.seoTitle ?? "");
        setSeoDesc(saved.seoDesc ?? "");
        setRelated(saved.related ?? []);
        setSources(saved.sources ?? []);
        setImageData(saved.imageData ?? null);
        setImageAlt(saved.imageAlt ?? "");
        setImageCaption(saved.imageCaption ?? "");
        setImageCredit(saved.imageCredit ?? "");
        setImageMeta(saved.imageMeta ?? null);
        setDiscoveryId(saved.discoveryId ?? "");
        setRestored(saved.savedAt);
      }
      setRevisions(readJson<Snapshot[]>(REVISIONS_KEY) ?? []);
    }, 0);
    return () => clearTimeout(handle);
  }, [editing, prefill]);

  // When navigating to a different discovery/AI draft, clear the previous draft
  // and re-initialize with the new prefill data.
  useEffect(() => {
    const currentDiscoveryId = prefill?.discoveryId;
    if (currentDiscoveryId === undefined || currentDiscoveryId === lastDiscoveryId.current) {
      return;
    }
    lastDiscoveryId.current = currentDiscoveryId;

    // Clear the previous draft from localStorage
    localStorage.removeItem(DRAFT_KEY);
    localStorage.removeItem(REVISIONS_KEY);
    setRevisions([]);
    setRestored(null);
    setAutosavedAt(null);
    setDraftFull(false);
    setPrefillConflict(null);

    // Reset the restoredOnce flag so the form can be re-initialized
    restoredOnce.current = false;

    // Re-initialize form state with the new prefill
    const seed = prefill;
    setTitle(seed?.title ?? "");
    setSlug(seed?.slug ?? "");
    setSlugTouched(false);
    setDek(seed?.dek ?? "");
    setLead(seed?.lead ?? "");
    setBlocks(seed?.body ?? []);
    setSection(seed?.section ?? "");
    setSubsection(seed?.subsection ?? "");
    setArticleType(seed?.articleType ?? DEFAULT_ARTICLE_TYPE);
    setRelatedSections(seed?.relatedSections ?? []);
    setRelatedSubs(seed?.relatedSubsections ?? []);
    setLocations(seed?.locations ?? []);
    setTopics(seed?.topics ?? []);
    setSeries(seed?.series ?? "");
    setSponsored(Boolean(seed?.sponsored));
    const seedAccessLevel = storedAccessLevel(seed ?? {});
    setAccessLevel(seedAccessLevel);
    setEaEnabled(Boolean(seed?.earlyAccess?.enabled));
    setEaStartAt(seed?.earlyAccess?.startAt ?? "");
    setEaReleaseAt(seed?.earlyAccess?.releaseAt ?? "");
    setEaFinalAccess(seed?.earlyAccess?.finalAccess ?? "public");
    setExecutiveSummary(seed?.executiveSummary ?? "");
    setKeyTakeawaysText((seed?.keyTakeaways ?? []).join("\n"));
    setPreviewBlocks(
      seed?.previewBlocks !== undefined ? String(seed.previewBlocks) : "",
    );
    setAuthorType(
      seed?.authorType === "external" || seed?.authorType === "desk"
        ? seed.authorType
        : "registered",
    );
    setAuthorId(seed?.authorId ?? "");
    setExternalAuthors(
      (seed?.externalAuthors ?? []).map((a) => ({
        name: a.name ?? "",
        organisation: a.organisation ?? "",
        profileUrl: a.profileUrl ?? "",
      })),
    );
    setEditorialDeskId(seed?.editorialDeskId ?? "");
    setCoAuthors([]);
    setCity(seed?.city ?? "");
    setTags(seed?.tags ?? []);
    setPublishAt("");
    setScheduleEnabled(false);
    setBreaking(Boolean(seed?.breaking));
    setPremium(seedAccessLevel !== "public");
    setQuoteMode(
      seed?.pullQuote === false ? "off" : typeof seed?.pullQuote === "string" ? "custom" : "auto",
    );
    setPullQuote(typeof seed?.pullQuote === "string" ? seed.pullQuote : "");
    setImageData(seed?.image ?? null);
    setImageAlt(seed?.imageAlt ?? "");
    setImageCaption(seed?.imageCaption ?? "");
    setImageCredit(seed?.imageCredit ?? "");
    setImageMeta(seed?.imageMeta ?? null);
    setSeoTitle(seed?.seo.title ?? "");
    setSeoDesc(seed?.seo.description ?? "");
    setRelated(seed?.related ?? []);
    setSources(seed?.sources ?? []);
    setDiscoveryId(currentDiscoveryId);
  }, [prefill?.discoveryId, prefill]);

  // Drops the oldest snapshots until the list fits localStorage.
  const storeRevisions = (snapshot: Snapshot) =>
    setRevisions((current) => {
      for (
        let next = [snapshot, ...current].slice(0, MAX_REVISIONS);
        next.length;
        next = next.slice(0, -1)
      ) {
        if (writeJson(REVISIONS_KEY, next)) return next;
      }
      return current;
    });

  // Debounced autosave: the current draft plus a dated revision snapshot.
  useEffect(() => {
    if (!restoredOnce.current || editing || prefillConflict) return;
    const handle = setTimeout(() => {
      if (!title && !blocks.length && !dek && !lead) return;
      const draft = currentDraft(Date.now());
      const saved = writeJson(DRAFT_KEY, draft);
      setAutosavedAt(saved ? new Date() : null);
      setDraftFull(!saved);
      if (saved && Date.now() - lastSnapshot.current > 30_000) {
        lastSnapshot.current = Date.now();
        storeRevisions({
          savedAt: draft.savedAt,
          title,
          dek,
          lead,
          body: blocks,
          section,
          subsection,
          tags,
          author: bylinePreview,
          city,
        });
      }
    }, 1200);
    return () => clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, dek, lead, blocks, section, subsection, articleType, relatedSections, relatedSubs, locations, topics, series, sponsored, accessLevel, eaEnabled, eaStartAt, eaReleaseAt, eaFinalAccess, executiveSummary, keyTakeawaysText, previewBlocks, tags, authorType, authorId, externalAuthors, editorialDeskId, coAuthors, city, slug, publishAt, breaking, premium, quoteMode, pullQuote, seoTitle, seoDesc, related, sources, imageData, imageAlt, prefillConflict]);

  // Debounced related-article search.
  useEffect(() => {
    const handle = setTimeout(async () => {
      setPicks((await searchArticles(pickQuery)).filter((p) => !related.some((r) => r.slug === p.slug)));
    }, 300);
    return () => clearTimeout(handle);
  }, [pickQuery, related]);

  const discardDraft = () => {
    localStorage.removeItem(DRAFT_KEY);
    localStorage.removeItem(REVISIONS_KEY);
    setRevisions([]);
    setRestored(null);
    setAutosavedAt(null);
    setDraftFull(false);
  };

  // The writer confirmed the generated/discovery draft should replace the
  // unsaved one — clearing the conflict resumes autosave over the stored copy.
  const usePrefillDraft = () => setPrefillConflict(null);

  // Keep the unsaved draft: reload /write without the prefill param, so the
  // normal draft-restore path picks the saved copy back up.
  const keepSavedDraft = () => {
    setPrefillConflict(null);
    router.replace("/write");
  };

  // Empties every field and deletes the saved draft + revision snapshots so a
  // cleared story doesn't reappear on refresh.
  const clearForm = () => {
    setTitle("");
    setSlug("");
    setSlugTouched(false);
    setDek("");
    setLead("");
    setBlocks([]);
    setSection("");
    setSubsection("");
    setArticleType(DEFAULT_ARTICLE_TYPE);
    setRelatedSections([]);
    setRelatedSubs([]);
    setRelatedSectionPick("");
    setLocations([]);
    setLocCountry("");
    setLocState("");
    setLocCity("");
    setLocRegion("");
    setLocDistrict("");
    setTopics([]);
    setTopicInput("");
    setSeries("");
    setSponsored(false);
    setAccessLevel("public");
    setEaEnabled(false);
    setEaStartAt("");
    setEaReleaseAt("");
    setEaFinalAccess("public");
    setExecutiveSummary("");
    setKeyTakeawaysText("");
    setPreviewBlocks("");
    setAuthorType("registered");
    setAuthorId("");
    setExternalAuthors([]);
    setEditorialDeskId("");
    setCoAuthors([]);
    setCity("");
    setTags([]);
    setTagInput("");
    setPublishAt("");
    setBreaking(false);
    setPremium(false);
    setQuoteMode("auto");
    setPullQuote("");
    setImageData(null);
    setImageUrl("");
    setSeoTitle("");
    setSeoDesc("");
    setRelated([]);
    setSources([]);
    setDiscoveryId("");
    setError(null);
    setPreview(false);
    discardDraft();
    setConfirmClear(false);
  };

  const restoreRevision = (revision: Snapshot) => {
    setTitle(revision.title);
    setDek(revision.dek);
    setLead(revision.lead);
    setBlocks(revision.body);
    setSection(revision.section);
    setSubsection(revision.subsection ?? "");
    setTags(revision.tags);
    setCity(revision.city);
    setPreview(false);
  };

  const addTag = () => {
    const tag = tagInput.trim();
    if (tag && !tags.includes(tag) && tags.length < MAX_TAGS) setTags([...tags, tag]);
    setTagInput("");
  };

  const addTopic = () => {
    const topic = topicInput.trim().toLowerCase().replace(/\s+/g, "-");
    if (topic && !topics.includes(topic) && topics.length < 10) setTopics([...topics, topic]);
    setTopicInput("");
  };

  // Location catalogue lookups — names render from the option tree the
  // server supplied (static list + admin-managed rows).
  const locationName = (() => {
    const byId = new Map<string, string>();
    for (const e of locationOptions.countries) byId.set(e.id, e.name);
    for (const e of locationOptions.regions) byId.set(e.id, e.name);
    for (const list of Object.values(locationOptions.statesByCountry))
      for (const e of list) byId.set(e.id, e.name);
    for (const list of Object.values(locationOptions.citiesByParent))
      for (const e of list) byId.set(e.id, e.name);
    return (id: string) => byId.get(id) ?? id;
  })();

  const locationLabel = (pick: LocationPick) =>
    [
      pick.cityId ? locationName(pick.cityId) : undefined,
      pick.stateId ? locationName(pick.stateId) : undefined,
      pick.regionId ? locationName(pick.regionId) : undefined,
      pick.countryId ? locationName(pick.countryId) : undefined,
      pick.district?.trim() || undefined,
    ]
      .filter(Boolean)
      .join(", ");

  const addLocation = () => {
    if (locRegion) {
      if (!locations.some((l) => l.regionId === locRegion)) {
        setLocations([...locations, { regionId: locRegion }]);
      }
      setLocRegion("");
      return;
    }
    if (!locCountry) return;
    const pick: LocationPick = { countryId: locCountry };
    if (locState) pick.stateId = locState;
    if (locCity) pick.cityId = locCity;
    if (locDistrict.trim()) pick.district = locDistrict.trim();
    const key = pick.cityId ?? pick.stateId ?? pick.countryId;
    if (!locations.some((l) => (l.cityId ?? l.stateId ?? l.countryId) === key)) {
      setLocations([...locations, pick]);
    }
    setLocCountry("");
    setLocState("");
    setLocCity("");
    setLocDistrict("");
  };

  const locStates = locCountry ? (locationOptions.statesByCountry[locCountry] ?? []) : [];
  const locCities = locState
    ? (locationOptions.citiesByParent[locState] ?? [])
    : locCountry
      ? (locationOptions.citiesByParent[locCountry] ?? [])
      : [];

  // A manually changed image loses any imported provenance — the desk owns
  // or licenses it outright.
  const clearImageMeta = () => {
    setImageMeta(null);
    setImageCaption("");
    setImageCredit("");
  };

  const pickImage = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 20 * 1024 * 1024) {
      setError("Choose an image under 20 MB.");
      return;
    }
    setError(null);
    try {
      setImageData(await uploadArticleImage(file));
      setImageUrl("");
      clearImageMeta();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The image couldn't be uploaded. Try again.");
    }
  };

  // The pasted URL is stored on the story at publish — the server fetches it
  // into Cloudinary then, so the article never hotlinks someone else's host.
  const applyImageUrl = () => {
    const url = imageUrl.trim();
    if (!url) return;
    if (!/^https:\/\//i.test(url)) {
      setError("Image links must start with https:// — or upload the file instead.");
      return;
    }
    setError(null);
    setImageData(url);
    setImageUrl("");
    clearImageMeta();
  };

  // The editor's rights confirmation clears the article and — for discovery
  // stories — records the same decision on the story for the triage desk.
  const confirmImageRights = () => {
    setImageMeta((current) => (current ? { ...current, usageStatus: "cleared" } : current));
    if (discoveryId) updateStoryImageUsage(discoveryId, "cleared").catch(() => {});
  };

  // A picker selection carries its provenance: source, licence, credit and
  // the reuse decision that gates publishing.
  const applyPicked = (picked: PickedImage) => {
    setError(null);
    setImageData(picked.url);
    setImageUrl("");
    setImageAlt(picked.alt);
    setImageCaption(picked.caption);
    setImageCredit(picked.credit);
    setImageMeta(picked.meta);
    setPickerOpen(false);
  };

  const bodyText = stripHtml(blocks.join(" "));
  const wordCount = bodyText.split(/\s+/).filter(Boolean).length;
  const resolvedSlug = slug.trim() || slugify(title.trim());
  const resolvedSeoTitle = seoTitle.trim() || title.trim();
  const resolvedSeoDescription = seoDesc.trim() || dek.trim();
  const completeSources = sources.filter((source) => source.label.trim() && source.url.trim());
  const hasByline = Boolean(bylinePreview.trim());

  const validate = () => {
    const problems: Partial<Record<FieldName, string>> = {};
    if (title.trim().length < MIN_TITLE)
      problems.title = `At least ${MIN_TITLE} characters — ${title.trim().length} so far.`;
    if (!section) problems.section = "Choose a section.";
    const subsectionOptions = sections.find((s) => s.slug === section)?.children ?? [];
    if (subsection && !subsectionOptions.some((s) => s.slug === subsection)) {
      problems.subsection = "Choose a subsection from the selected section.";
    }
    if (relatedSections.includes(section)) {
      problems.related = "The primary section can't also be a related section.";
    }
    for (const pick of relatedSubs) {
      if (!relatedSections.includes(pick.section)) {
        problems.related = "A related subsection belongs to a section that isn't selected.";
        break;
      }
      const kids = sections.find((s) => s.slug === pick.section)?.children ?? [];
      if (!kids.some((s) => s.slug === pick.slug)) {
        problems.related = "A related subsection doesn't belong to its section.";
        break;
      }
    }
    if (dek.trim().length < MIN_DEK)
      problems.dek = `At least ${MIN_DEK} characters — ${dek.trim().length} so far.`;
    if (authorType === "external" && !externalAuthors.some((a) => a.name.trim())) {
      problems.author = "Add at least one author name.";
    }
    if (authorType === "desk" && !editorialDeskId) {
      problems.author = "Choose an editorial desk.";
    }
    if (lead.trim().length < MIN_LEAD)
      problems.lead = `At least ${MIN_LEAD} characters — ${lead.trim().length} so far.`;
    if (!blocks.length) problems.body = "Write at least one body block after the lead.";
    return problems;
  };

  // Field errors only render after the first publish attempt, then update live
  // as each field is fixed — same pattern as the banned-words flag below.
  const fieldErrors = attempted ? validate() : {};
  const problemEntries = Object.entries(fieldErrors) as [FieldName, string][];
  const issues = proofread({ title, dek, lead, body: stripHtml(blocks.join(" ")) });

  const FIELD_LABELS: Record<FieldName, string> = {
    title: "Headline",
    section: "Section",
    subsection: "Subsection",
    dek: "Standfirst",
    author: "Byline",
    city: "City",
    lead: "Lead",
    body: "Story body",
    related: "Related classification",
  };

  const replaceFirst = (text: string, find: string, fix: string) => {
    const i = text.indexOf(find);
    return i < 0 ? text : text.slice(0, i) + fix + text.slice(i + find.length);
  };

  // Replace `find` inside a text node of an HTML block so markup stays intact.
  const fixInHtml = (html: string, find: string, fix: string): string => {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const text = node.textContent ?? "";
      const i = text.indexOf(find);
      if (i >= 0) {
        node.textContent = text.slice(0, i) + fix + text.slice(i + find.length);
        return doc.body.innerHTML;
      }
    }
    return html;
  };

  const applyFix = (issue: ProofIssue) => {
    if (!issue.fix) return;
    const fix = issue.fix;
    if (issue.key === "title") setTitle((v) => replaceFirst(v, issue.find, fix));
    else if (issue.key === "dek") setDek((v) => replaceFirst(v, issue.find, fix));
    else if (issue.key === "lead") setLead((v) => replaceFirst(v, issue.find, fix));
    else setBlocks((prev) => prev.map((block) => fixInHtml(block, issue.find, fix)));
  };

  const flagNote = (text: string) => {
    const words = flagged ? findAdultWords(text) : [];
    return words.length ? (
      <small className="compose-hint error" role="alert">
        Not allowed: {words.join(", ")}
      </small>
    ) : null;
  };

  // A field's length/required error plus its banned-word note, or the hint.
  const fieldNote = (field: FieldName, text: string, hintText?: string) => {
    const problem = fieldErrors[field];
    const flag = flagNote(text);
    if (!problem && !flag) return hintText ? hint(hintText) : null;
    return (
      <>
        {problem && (
          <small className="compose-hint error" role="alert">
            {problem}
          </small>
        )}
        {flag}
      </>
    );
  };

  const publish = (intent: "draft" | "submit" | "publish") => {
    if (hasAdultWords([title, dek, lead, ...blocks, ...tags, seoTitle, seoDesc].join(" "))) {
      setFlagged(true);
      setAttempted(true);
      setToast(ADULT_WORDS_MESSAGE);
      return;
    }
    setFlagged(false);
    // Drafts persist whatever exists — only a headline is required. Full
    // editorial validation runs on submit and publish.
    if (intent === "draft") {
      if (title.trim().length < 2) {
        setAttempted(true);
        setError("Give the story a headline first.");
        return;
      }
    } else {
      const problems = validate();
      if (Object.keys(problems).length) {
        setAttempted(true);
        setError("Fix the highlighted fields below.");
        return;
      }
    }
    setAttempted(false);
    setError(null);
    setActiveIntent(intent);
    if (!editing) discardDraft();
    const payload: ArticleInput = {
      title: title.trim(),
      slug: slug.trim() || undefined,
      section,
      subsection: subsection || undefined,
      articleType,
      relatedSections,
      relatedSubsections: relatedSubs,
      locations,
      topics,
      series: series || undefined,
      sponsored,
      accessLevel,
      earlyAccess: {
        enabled: eaEnabled,
        ...(eaStartAt ? { startAt: eaStartAt } : {}),
        ...(eaReleaseAt ? { releaseAt: eaReleaseAt } : {}),
        finalAccess: eaFinalAccess,
      },
      executiveSummary: executiveSummary.trim() || undefined,
      keyTakeaways: keyTakeawaysText
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .slice(0, MAX_KEY_TAKEAWAYS),
      previewBlocks: previewBlocks.trim() ? Number(previewBlocks) : undefined,
      dek: dek.trim(),
      author: bylinePreview,
      authorType,
      // authorId only rides along when an admin picked another account —
      // otherwise the server credits the filer.
      ...(authorType === "registered" && authorId && authorId !== me.id
        ? { authorId }
        : {}),
      ...(authorType === "external"
        ? {
            externalAuthors: externalAuthors
              .map((a) => ({
                name: a.name.trim(),
                organisation: a.organisation.trim(),
                profileUrl: a.profileUrl.trim(),
              }))
              .filter((a) => a.name),
          }
        : {}),
      ...(authorType === "desk" && editorialDeskId ? { editorialDeskId } : {}),
      coAuthors:
        authorType === "registered"
          ? coAuthors.map((name) => name.trim()).filter(Boolean)
          : [],
      city: city.trim(),
      lead: lead.trim(),
      body: blocks,
      tags,
      sources: sources.filter((s) => s.label.trim() && s.url.trim()),
      discoveryId: discoveryId || undefined,
      related: related.map((r) => r.slug),
      seo: {
        title: seoTitle.trim() || undefined,
        description: seoDesc.trim() || undefined,
      },
      breaking,
      premium,
      // "off" hides the pull quote; a filled custom line is used verbatim;
      // anything else restores the automatic pick.
      pullQuote:
        quoteMode === "off"
          ? false
          : quoteMode === "custom" && pullQuote.trim()
            ? pullQuote.trim()
            : null,
      publishAt: publishAt || null,
      // An unchanged image is left out so the update keeps the stored one.
      image: imageData === (seed?.image ?? null) ? undefined : imageData ? { data: imageData } : null,
      imageAlt: imageAlt.trim(),
      imageCaption: imageCaption.trim(),
      imageCredit: imageCredit.trim(),
      imageMeta: imageMeta ?? null,
      notify: notifyOn
        ? {
            enabled: true,
            title: notifyTitle.trim() || undefined,
            body: notifyBody.trim() || undefined,
            audience:
              notifyAudience === "desks"
                ? { kind: "desks", desks: section ? [section] : [] }
                : { kind: notifyAudience as "all-push" | "authenticated" },
            channels: [
              ...(notifyInApp ? ["IN_APP" as const] : []),
              ...(notifyPush ? ["WEB_PUSH" as const] : []),
            ],
            breaking: notifyBreaking && notifyPerms.breaking,
          }
        : undefined,
    };
    startTransition(async () => {
      const result = initial
        ? await saveStoryEdits(initial.slug, payload, intent)
        : await saveStory(payload, intent);
      if (result?.message) setToast(result.message);
    });
  };

  const sectionDoc = sections.find((s) => s.slug === section);
  const sectionName = sectionDoc?.name ?? section;
  const subsectionName = sectionDoc?.children?.find((s) => s.slug === subsection)?.name;
  // Shown as the kicker in the preview, e.g. "Entertainment > Bollywood".
  const categoryPath = subsectionName ? `${sectionName} > ${subsectionName}` : sectionName;

  // Cancel only warns when there's something to lose.
  const dirty = Boolean(
    title.trim() || dek.trim() || lead.trim() || blocks.length || imageData,
  );
  const exitTo = initial ? `/article/${initial.slug}` : "/";
  const cancel = () => (dirty ? setConfirmCancel(true) : router.push(exitTo));
  const submitLabel = canPublish
    ? editing
      ? "Save changes"
      : "Publish"
    : editing
      ? "Submit changes for review"
      : "Submit for review";
  const busyLabel =
    activeIntent === "draft"
      ? "Saving draft…"
      : activeIntent === "publish"
        ? editing
          ? "Saving…"
          : "Publishing…"
        : "Submitting…";

  const previewBody = [`<p>${lead.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p>`, ...blocks];
  // Same pick the article page makes — a custom line wins, "off" hides it,
  // otherwise the opening sentence of the closing paragraph.
  const autoQuote =
    previewBody.length >= 4
      ? previewBody[previewBody.length - 1].replace(/<[^>]*>/g, " ").match(/^.+?[.!?](?=\s|$)/)?.[0]
      : undefined;
  const previewQuote =
    quoteMode === "off" ? undefined : quoteMode === "custom" && pullQuote.trim() ? pullQuote.trim() : autoQuote;

  return (
    <section className={`cms${studio ? " studio-cms" : ""}`}>
      {toast && (
        <div className="toast" role="alert" onClick={() => setToast(null)}>
          {toast}
        </div>
      )}
      {pending && (
        <div className="publish-overlay" role="alert" aria-busy="true">
          <div className="publish-loader">
            <span className="spinner" aria-hidden="true" />
            <p>{busyLabel}</p>
          </div>
        </div>
      )}
      {studio ? (
        <EditorHeader
          autosavedAt={autosavedAt}
          draftFull={draftFull}
          pending={pending}
          canPublish={canPublish}
          editing={editing}
          onPreview={() => setPreview(true)}
          onSaveDraft={() => publish("draft")}
          onPublish={() => publish("publish")}
          onSubmitReview={() => setConfirmSubmit(true)}
          onSchedule={() => {
            setStudioTab("publish");
            setScheduleEnabled(true);
          }}
          onCancel={cancel}
          onClear={() => setConfirmClear(true)}
        />
      ) : (
      <div className="cms-top">
        <div>
          <p className="kicker">Newsroom</p>
          <h1>{editing ? "Edit story" : "Article page"}</h1>
        </div>
        <div className="cms-actions">
          {autosavedAt && <span className="cms-saved">Saved {timeLabel(autosavedAt.getTime())}</span>}
          {initial?.slug && <Link className="button outline" href={`/admin/web-stories/new?article=${encodeURIComponent(initial.slug)}`}>Create Web Story</Link>}
          <button
            type="button"
            className="button outline"
            onClick={() => publish("draft")}
            disabled={pending}
          >
            {pending && activeIntent === "draft" ? "Saving…" : "Save draft"}
          </button>
          <button type="button" className="button outline" onClick={() => setPreview(true)}>
            Preview
          </button>
          <button type="button" className="button outline" onClick={cancel}>
            Cancel
          </button>
          {!editing && (
            <button type="button" className="button outline" onClick={() => setConfirmClear(true)}>
              Clear
            </button>
          )}
          {!canPublish && (
            <button
              type="button"
              className="button"
              onClick={() => setConfirmSubmit(true)}
              disabled={pending}
            >
              {pending && activeIntent === "submit" ? "Submitting…" : submitLabel}
            </button>
          )}
          {canPublish && (
            <>
              <button
                type="button"
                className="button outline"
                onClick={() => setConfirmSubmit(true)}
                disabled={pending}
              >
                Submit for review
              </button>
              <button
                type="button"
                className="button"
                onClick={() => publish("publish")}
                disabled={pending}
              >
                {pending && activeIntent === "publish" ? busyLabel : submitLabel}
              </button>
            </>
          )}
        </div>
      </div>
      )}

      {prefill && discoveryId && (
        <p className="cms-note" role="status">
          Prefilled from {prefill.discoverySource?.name ?? "News Discovery"}. Use the linked
          original as a source and write the story in your own words.{" "}
          {prefill.discoverySource?.url && (
            <a href={prefill.discoverySource.url} target="_blank" rel="noreferrer">
              View original
            </a>
          )}
        </p>
      )}

      {prefill?.ai && (
        <div className="cms-note ai-note" role="status">
          <p>
            Generated with AI
            {prefill.ai.modelName ? ` (${prefill.ai.modelName})` : ""} — verify every fact,
            quote, number and date against the linked original before submitting.
          </p>
          {prefill.ai.imageSuggestion && (
            <p>Image suggestion: {prefill.ai.imageSuggestion}</p>
          )}
          {prefill.ai.insufficient && (
            <p>The source material was thin — this draft is shorter on purpose. Add reporting or trim the scope.</p>
          )}
          {prefill.ai.warnings?.map((warning) => (
            <p key={warning}>{warning}</p>
          ))}
        </div>
      )}

      {restored && (
        <p className="cms-note" role="status">
          Restored your draft from {timeLabel(restored)}.
          <button type="button" onClick={discardDraft}>
            Discard
          </button>
        </p>
      )}
      {draftFull && (
        <p className="cms-note" role="status">
          This draft is too large for browser storage, so it isn&apos;t being autosaved. Publish
          soon or remove an image.
        </p>
      )}
      {error &&
        (studio ? (
          <div className="studio-validation-summary">
            <p className="form-note error" role="alert">
              {error}
            </p>
            {problemEntries.length > 0 && (
              <ul className="compose-problems" role="alert">
                {problemEntries.map(([field, message]) => (
                  <li key={field}>
                    <strong>{FIELD_LABELS[field]}</strong> — {message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <>
            <p className="form-note error" role="alert">
              {error}
            </p>
            {problemEntries.length > 0 && (
              <ul className="compose-problems" role="alert">
                {problemEntries.map(([field, message]) => (
                  <li key={field}>
                    <strong>{FIELD_LABELS[field]}</strong> — {message}
                  </li>
                ))}
              </ul>
            )}
          </>
        ))}

      <div className={`cms-grid${studio ? " studio-grid" : ""}`}>
        <div className="cms-main">
          <label className="cms-field" data-invalid={fieldErrors.title || undefined}>
            <span>
              {studio ? "Title / Headline" : "Headline"} <Req />
              <em>Name your story · min {MIN_TITLE} characters</em>
            </span>
            <input
              type="text"
              value={title}
              maxLength={200}
              required
              spellCheck={false}
              placeholder="The story in one line"
              onChange={(event) => {
                setTitle(event.target.value);
                if (!slugTouched) setSlug(slugify(event.target.value).slice(0, 80));
              }}
            />
            {studio && (
              <span className="studio-title-meta">
                {title.length}/200 characters
                <span aria-hidden="true">·</span>
                {autosavedAt ? `Last saved ${timeLabel(autosavedAt.getTime())}` : "Last edited just now"}
              </span>
            )}
            {fieldNote("title", title, "Clear, specific and informative — skip clever wordplay that hides the news.")}
          </label>

          <label className="cms-field" data-invalid={fieldErrors.dek || undefined}>
            <span>
              {studio ? "Subtitle / Standfirst" : "Standfirst"} <Req />
              <em>A short excerpt shown under the headline · min {MIN_DEK} characters</em>
            </span>
            <textarea
              value={dek}
              maxLength={300}
              rows={2}
              required
              spellCheck={false}
              placeholder="One or two sentences summarizing the story"
              onChange={(event) => setDek(event.target.value)}
            />
            {fieldNote("dek", dek)}
          </label>

          <label className="cms-field" data-invalid={fieldErrors.lead || undefined}>
            <span>
              {studio ? "Summary / Excerpt (Lead)" : "Lead"} <Req />
              <em>The opening paragraph · min {MIN_LEAD} characters</em>
              <InfoTip label="How the lead looks on the story">
                <span className="lead-demo">
                  <span className="lead-demo-cap">I</span>ndia reached a milestone
                  in its nuclear programme on Monday, when Unit 8 achieved first
                  criticality.
                </span>
                Your lead opens the story — it becomes the first paragraph, set
                with a large drop-cap first letter.
              </InfoTip>
            </span>
            <textarea
              value={lead}
              maxLength={600}
              rows={4}
              required
              spellCheck={false}
              placeholder="Who did what, where, when, why and how — the whole story in one paragraph"
              onChange={(event) => setLead(event.target.value)}
            />
            {fieldNote("lead", lead, "A reader who only reads this paragraph should still know the news.")}
          </label>

          <div className="cms-field" data-invalid={fieldErrors.body || undefined}>
            <span>
              Content <Req />
              <em>Write your story</em>
            </span>
            <ArticleEditor html={blocks.join("")} onChange={setBlocks} />
            {fieldNote("body", blocks.join(" "))}
            {hint(`${wordCount} words · about ${Math.max(1, Math.round(wordCount / 60))} min to read`)}
            {studio && (
              <div className="studio-editor-meta" aria-live="polite">
                <span>{wordCount} words</span>
                <span>{bodyText.length} characters</span>
                <span>About {Math.max(1, Math.round(wordCount / 60))} min read</span>
                <span>{autosavedAt ? `Autosaved ${timeLabel(autosavedAt.getTime())}` : "Autosave ready"}</span>
              </div>
            )}
          </div>

          {issues.length > 0 && (
            <section className="compose-check" aria-label="Writing suggestions">
              <p className="compose-check-head">
                Writing check{" "}
                <em>
                  · {issues.length} suggestion{issues.length === 1 ? "" : "s"}
                </em>
              </p>
              <ul>
                {issues.slice(0, 12).map((issue, i) => (
                  <li key={i}>
                    <span>
                      <strong>{issue.field}</strong> — {issue.message}: &ldquo;{issue.find}
                      &rdquo;
                      {issue.fix && (
                        <>
                          {" "}
                          → <em>{issue.fix}</em>
                        </>
                      )}
                    </span>
                    {issue.fix && (
                      <button
                        type="button"
                        className="compose-fix"
                        onClick={() => applyFix(issue)}
                      >
                        Fix
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {issues.length > 12 && (
                <small className="compose-hint">…and {issues.length - 12} more.</small>
              )}
            </section>
          )}
        </div>

        <aside className="cms-side">
          {studio && (
            <EditorRailTabs activeTab={studioTab} onChange={setStudioTab} />
          )}
          <div
            className={studio ? "studio-tab-group" : "cms-side-group"}
            data-studio-tab="publish"
            hidden={studio && studioTab !== "publish"}
          >
          <Panel title={studio ? "Status & Visibility" : "Publish"}>
            {studio && (
              <p className="studio-status-badge">
                <span aria-hidden="true" />
                Draft · Not published
              </p>
            )}
            {studio ? (
              <>
                <label className="cms-switch">
                  <input
                    type="checkbox"
                    checked={scheduleEnabled}
                    onChange={(event) => {
                      setScheduleEnabled(event.target.checked);
                      if (!event.target.checked) setPublishAt("");
                    }}
                  />
                  <span className="switch" aria-hidden="true" />
                  <span>Schedule publish</span>
                </label>
                {scheduleEnabled && (
                  <label className="cms-field small">
                    <span>Publish date and time</span>
                    <input
                      type="datetime-local"
                      value={publishAt}
                      onChange={(event) => setPublishAt(event.target.value)}
                    />
                    {hint("Choose when this story should go live.")}
                  </label>
                )}
              </>
            ) : (
              <label className="cms-field small">
                <span>Publish date</span>
                <input
                  type="datetime-local"
                  value={publishAt}
                  onChange={(event) => setPublishAt(event.target.value)}
                />
                {hint("Leave empty for now; a future date schedules the story.")}
              </label>
            )}
            <label className="cms-switch">
              <input
                type="checkbox"
                checked={breaking}
                onChange={(event) => setBreaking(event.target.checked)}
              />
              <span className="switch" aria-hidden="true" />
              <span>
                Breaking news <em>Pins the story to the live ticker</em>
              </span>
            </label>
            <label className="cms-switch">
              <input
                type="checkbox"
                checked={premium}
                onChange={(event) => {
                  const checked = event.target.checked;
                  setPremium(checked);
                  setAccessLevel(
                    checked
                      ? accessLevel === "premium-plus"
                        ? accessLevel
                        : "premium"
                      : "public",
                  );
                }}
              />
              <span className="switch" aria-hidden="true" />
              <span>
                Premium story <em>Marks the story for paying subscribers</em>
              </span>
            </label>
            <label className="cms-field small">
              <span>Visibility / Access level</span>
              <select
                value={accessLevel}
                onChange={(event) => {
                  const value = event.target.value;
                  if (!isAccessLevel(value)) return;
                  setAccessLevel(value);
                  setPremium(value !== "public");
                }}
              >
                {ACCESS_LEVELS.map((level) => (
                  <option key={level} value={level}>
                    {level === "public"
                      ? "Public — free for everyone"
                      : level === "premium"
                        ? "Premium — subscribers only"
                        : "Premium Plus — top tier only"}
                  </option>
                ))}
              </select>
              {hint("Who can read the full story once it goes live.")}
            </label>
          </Panel>

          <Panel title={studio ? "Comments & Feedback" : "Discussion"}>
            <label className="cms-switch">
              <input
                type="checkbox"
                checked={commentsEnabled}
                onChange={(event) => setCommentsEnabled(event.target.checked)}
              />
              <span className="switch" aria-hidden="true" />
              <span>{studio ? "Allow reader comments" : "Enable comments"} <em>Existing discussions remain stored when disabled</em></span>
            </label>
            <label className="cms-field small">
              <span>Moderation</span>
              <select value={commentModeration} onChange={(event) => setCommentModeration(event.target.value as "inherit" | "pre" | "post")}>
                <option value="inherit">Inherit global setting</option>
                <option value="pre">Require approval before publication</option>
                <option value="post">Allow immediate publication</option>
              </select>
            </label>
          </Panel>

          {(notifyPerms.desk || notifyPerms.global) && (
            <Panel title="Notify Readers">
              <label className="cms-switch">
                <input
                  type="checkbox"
                  checked={notifyOn}
                  onChange={(event) => setNotifyOn(event.target.checked)}
                />
                <span className="switch" aria-hidden="true" />
                <span>
                  Send notification when published{" "}
                  <em>In-app and browser push, sent after the story goes live</em>
                </span>
              </label>
              {notifyOn && (
                <>
                  <label className="cms-field small">
                    <span>
                      Notification title <em>{120 - notifyTitle.length} left · leave empty for the headline</em>
                    </span>
                    <input
                      type="text"
                      value={notifyTitle}
                      maxLength={120}
                      placeholder={title || "Same as the headline"}
                      onChange={(event) => setNotifyTitle(event.target.value)}
                    />
                  </label>
                  <label className="cms-field small">
                    <span>
                      Notification description{" "}
                      <em>{320 - notifyBody.length} left · leave empty for the standfirst</em>
                    </span>
                    <textarea
                      value={notifyBody}
                      maxLength={320}
                      rows={2}
                      placeholder={dek || "Same as the standfirst"}
                      onChange={(event) => setNotifyBody(event.target.value)}
                    />
                  </label>
                  <label className="cms-field small">
                    <span>Audience</span>
                    <select
                      value={notifyAudience}
                      onChange={(event) => setNotifyAudience(event.target.value)}
                    >
                      <option value="desks">Readers who follow {sectionDoc?.name ?? "this desk"}</option>
                      {notifyPerms.global && <option value="all-push">All push subscribers</option>}
                      {notifyPerms.global && <option value="authenticated">Signed-in readers</option>}
                    </select>
                  </label>
                  <div className="cms-checks">
                    <label>
                      <input
                        type="checkbox"
                        checked={notifyInApp}
                        onChange={(event) => setNotifyInApp(event.target.checked)}
                      />
                      In-app inbox
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={notifyPush}
                        onChange={(event) => setNotifyPush(event.target.checked)}
                      />
                      Browser push
                    </label>
                  </div>
                  {notifyPerms.breaking && (
                    <label className="cms-switch">
                      <input
                        type="checkbox"
                        checked={notifyBreaking}
                        onChange={(event) => setNotifyBreaking(event.target.checked)}
                      />
                      <span className="switch" aria-hidden="true" />
                      <span>
                        Breaking news alert <em>Urgent priority — use sparingly</em>
                      </span>
                    </label>
                  )}
                  <div className="notify-preview" aria-label="Notification preview">
                    {notifyBreaking && <span className="notif-breaking">Breaking</span>}
                    <strong>{notifyTitle || title || "Headline goes here"}</strong>
                    <span>{notifyBody || dek || "Standfirst goes here"}</span>
                  </div>
                  {hint("Sends once, after the story is actually published — edits can't re-notify.")}
                </>
              )}
            </Panel>
          )}

          <Panel title={studio ? "URL Slug" : "Slug"}>
            <label className="cms-field small">
              <span>URL</span>
              {studio && <small className="studio-url-prefix">goodmorningindian.com/article/</small>}
              <input
                type="text"
                value={slug}
                maxLength={200}
                disabled={editing}
                placeholder="auto-generated"
                onChange={(event) => {
                  setSlugTouched(true);
                  setSlug(slugify(event.target.value).slice(0, 200));
                }}
              />
              {hint(`/article/${slug || "…"}`)}
            </label>
          </Panel>

          <Panel
            title="Category & Subcategory"
            className={studio ? "studio-category-panel" : ""}
          >
            <label className="cms-field small" data-invalid={fieldErrors.section || undefined}>
              <span>
                Category / Primary section <Req />
              </span>
              <select
                value={section}
                required
                onChange={(event) => {
                  setSection(event.target.value);
                  // A new section means the previous subsection can't apply.
                  setSubsection("");
                  setRelatedSections((current) =>
                    current.filter((slug) => slug !== event.target.value),
                  );
                }}
              >
                <option value="" disabled>
                  Choose a section
                </option>
                {sections.map((s) => (
                  <option key={s.slug} value={s.slug}>
                    {s.name}
                  </option>
                ))}
              </select>
              {fieldNote("section", "")}
            </label>
            <label className="cms-field small" data-invalid={fieldErrors.subsection || undefined}>
              <span>Primary subsection</span>
              <select
                value={subsection}
                disabled={!section}
                onChange={(event) => setSubsection(event.target.value)}
              >
                <option value="">No subsection</option>
                {(sections.find((s) => s.slug === section)?.children ?? []).map((s) => (
                  <option key={s.slug} value={s.slug}>
                    {s.name}
                  </option>
                ))}
              </select>
              {fieldNote("subsection", "", "Pick a section first to choose a subsection.")}
            </label>
          </Panel>

          <details className={studio ? "studio-advanced" : undefined} open={!studio}>
            {studio && <summary>Advanced publishing options</summary>}
          <Panel title="Publishing Options">
            <label className="cms-field small">
              <span>Article type</span>
              <select
                value={articleType}
                onChange={(event) => setArticleType(event.target.value)}
              >
                {ARTICLE_TYPES.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.label}
                  </option>
                ))}
              </select>
              {hint("How the desk describes the story — shown as a label on public pages.")}
            </label>
            <label className="cms-switch">
              <input
                type="checkbox"
                checked={sponsored}
                onChange={(event) => setSponsored(event.target.checked)}
              />
              <span className="switch" aria-hidden="true" />
              <span>
                Sponsored content <em>Always labelled — never styled as news</em>
              </span>
            </label>
            <label className="cms-switch">
              <input
                type="checkbox"
                checked={eaEnabled}
                disabled={breaking}
                onChange={(event) => setEaEnabled(event.target.checked)}
              />
              <span className="switch" aria-hidden="true" />
              <span>
                Members-first window{" "}
                <em>
                  {breaking
                    ? "Not available on breaking stories"
                    : "Subscribers read it before the public release"}
                </em>
              </span>
            </label>
            {eaEnabled && (
              <>
                <div className="ea-window-fields">
                  <label className="cms-field small">
                    <span>Early access starts</span>
                    <input
                      type="datetime-local"
                      value={eaStartAt}
                      onChange={(event) => setEaStartAt(event.target.value)}
                    />
                    {hint("Blank uses the publish time.")}
                  </label>
                  <label className="cms-field small">
                    <span>Public release</span>
                    <input
                      type="datetime-local"
                      value={eaReleaseAt}
                      required
                      onChange={(event) => setEaReleaseAt(event.target.value)}
                    />
                    {hint("When it opens to everyone — within a week of the start.")}
                  </label>
                </div>
                <div className="ea-presets" role="group" aria-label="Duration presets">
                  <span>Window length</span>
                  {EARLY_ACCESS_PRESETS.map((hours) => (
                    <button
                      key={hours}
                      type="button"
                      className="button ghost"
                      onClick={() => {
                        // Release = start (or publish time, or now) + preset.
                        const base =
                          (eaStartAt && new Date(eaStartAt)) ||
                          (publishAt && new Date(publishAt)) ||
                          new Date();
                        const release = new Date(base.getTime() + hours * 3_600_000);
                        const local = new Date(release.getTime() - release.getTimezoneOffset() * 60_000);
                        setEaReleaseAt(local.toISOString().slice(0, 16));
                      }}
                    >
                      {hours}h
                    </button>
                  ))}
                </div>
                <label className="cms-field small">
                  <span>After the window</span>
                  <select
                    value={eaFinalAccess}
                    onChange={(event) => setEaFinalAccess(event.target.value)}
                  >
                    {EARLY_ACCESS_FINAL_LEVELS.map((level) => (
                      <option key={level} value={level}>
                        {level === "public" ? "Opens to everyone" : "Stays Premium"}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            {articleType === "deep-dive" && (
              <>
                <label className="cms-field small">
                  <span>Executive summary</span>
                  <textarea
                    value={executiveSummary}
                    maxLength={600}
                    rows={3}
                    placeholder="Two or three sentences a busy reader can act on."
                    onChange={(event) => setExecutiveSummary(event.target.value)}
                  />
                  {hint("Shown above the story and to readers who only get the preview.")}
                </label>
                <label className="cms-field small">
                  <span>Key takeaways — one per line, up to {MAX_KEY_TAKEAWAYS}</span>
                  <textarea
                    value={keyTakeawaysText}
                    maxLength={2000}
                    rows={4}
                    placeholder={"The finding in one line\nWhy it matters\nWhat happens next"}
                    onChange={(event) => setKeyTakeawaysText(event.target.value)}
                  />
                  {hint("Bulleted at the top of the report.")}
                </label>
                <label className="cms-field small">
                  <span>Preview blocks for non-members</span>
                  <input
                    type="number"
                    min={0}
                    max={MAX_PREVIEW_BLOCKS}
                    value={previewBlocks}
                    placeholder="default"
                    onChange={(event) => setPreviewBlocks(event.target.value)}
                  />
                  {hint(`How many story blocks an under-entitled reader sees — up to ${MAX_PREVIEW_BLOCKS}.`)}
                </label>
              </>
            )}
          </Panel>
          </details>
          </div>

          <div
            className={studio ? "studio-tab-group" : "cms-side-group"}
            data-studio-tab="tags"
            hidden={studio && studioTab !== "tags"}
          >
          <Panel title="Sections, Topics & Tags">
            <div className="cms-field small" data-invalid={fieldErrors.related || undefined}>
              <span>Also appears under</span>
              <div className="chips">
                {relatedSections.map((slug) => (
                  <span key={slug} className="chip">
                    {sections.find((s) => s.slug === slug)?.name ?? slug}
                    <button
                      type="button"
                      aria-label={`Remove ${slug}`}
                      onClick={() => {
                        setRelatedSections(relatedSections.filter((s) => s !== slug));
                        setRelatedSubs(relatedSubs.filter((p) => p.section !== slug));
                      }}
                    >
                      ×
                    </button>
                  </span>
                ))}
                <select
                  value={relatedSectionPick}
                  aria-label="Add a related section"
                  onChange={(event) => {
                    const slug = event.target.value;
                    if (slug && slug !== section && !relatedSections.includes(slug)) {
                      setRelatedSections([...relatedSections, slug]);
                    }
                    setRelatedSectionPick("");
                  }}
                >
                  <option value="">Add section…</option>
                  {sections
                    .filter((s) => s.slug !== section && !relatedSections.includes(s.slug))
                    .map((s) => (
                      <option key={s.slug} value={s.slug}>
                        {s.name}
                      </option>
                    ))}
                </select>
              </div>
              {fieldNote("related", "", "The same story is listed on these desks — one record, many sections.")}
            </div>
            {relatedSections.map((relSection) => {
              const doc = sections.find((s) => s.slug === relSection);
              const kids = doc?.children ?? [];
              if (!kids.length) return null;
              return (
                <div className="cms-field small" key={relSection}>
                  <span>
                    Related subsections — {doc?.name ?? relSection}{" "}
                    <em>Ctrl/⌘-click to pick several</em>
                  </span>
                  <select
                    multiple
                    size={Math.min(6, Math.max(3, kids.length))}
                    value={relatedSubs
                      .filter((p) => p.section === relSection)
                      .map((p) => p.slug)}
                    onChange={(event) => {
                      const chosen = new Set(
                        Array.from(event.target.selectedOptions).map((o) => o.value),
                      );
                      setRelatedSubs([
                        ...relatedSubs.filter((p) => p.section !== relSection),
                        ...[...chosen].map((slug) => ({ section: relSection, slug })),
                      ]);
                    }}
                  >
                    {kids.map((s) => (
                      <option key={s.slug} value={s.slug}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })}

            <div className="cms-field small">
              <span>Locations</span>
              <label className="sr-only" htmlFor="loc-region">
                World region
              </label>
              <select
                id="loc-region"
                value={locRegion}
                onChange={(event) => setLocRegion(event.target.value)}
              >
                <option value="">World region…</option>
                {locationOptions.regions.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
              <label className="sr-only" htmlFor="loc-country">
                Country
              </label>
              <select
                id="loc-country"
                value={locCountry}
                onChange={(event) => {
                  setLocCountry(event.target.value);
                  setLocState("");
                  setLocCity("");
                }}
              >
                <option value="">Country…</option>
                {locationOptions.countries.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
              {locStates.length > 0 && (
                <>
                  <label className="sr-only" htmlFor="loc-state">
                    State or union territory
                  </label>
                  <select
                    id="loc-state"
                    value={locState}
                    onChange={(event) => {
                      setLocState(event.target.value);
                      setLocCity("");
                    }}
                  >
                    <option value="">State / UT…</option>
                    {locStates.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.name}
                      </option>
                    ))}
                  </select>
                </>
              )}
              {locCities.length > 0 && (
                <>
                  <label className="sr-only" htmlFor="loc-city">
                    City
                  </label>
                  <select
                    id="loc-city"
                    value={locCity}
                    onChange={(event) => setLocCity(event.target.value)}
                  >
                    <option value="">City…</option>
                    {locCities.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.name}
                      </option>
                    ))}
                  </select>
                </>
              )}
              {(locCountry || locRegion) && (
                <>
                  <input
                    type="text"
                    value={locDistrict}
                    maxLength={80}
                    placeholder="District (optional)"
                    aria-label="District (optional)"
                    onChange={(event) => setLocDistrict(event.target.value)}
                  />
                  <button type="button" className="button outline" onClick={addLocation}>
                    Add location
                  </button>
                </>
              )}
              <div className="chips">
                {locations.map((pick, i) => (
                  <span key={`${pick.regionId ?? pick.cityId ?? pick.stateId ?? pick.countryId}-${i}`} className="chip">
                    {locationLabel(pick)}
                    <button
                      type="button"
                      aria-label={`Remove ${locationLabel(pick)}`}
                      onClick={() => setLocations(locations.filter((_, j) => j !== i))}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
              {hint("Where the story is set — state and country pages pick it up automatically.")}
            </div>

            <label className="cms-field small">
              <span>Series</span>
              <select value={series} onChange={(event) => setSeries(event.target.value)}>
                <option value="">None</option>
                {seriesList.map((s) => (
                  <option key={s.slug} value={s.slug}>
                    {s.name}
                  </option>
                ))}
              </select>
              {hint("Files the story under an ongoing editorial series.")}
            </label>

            <div className="cms-field small">
              <span>Topics</span>
              <div className="chips">
                {topics.map((topic) => (
                  <span key={topic} className="chip">
                    {topic}
                    <button
                      type="button"
                      aria-label={`Remove ${topic}`}
                      onClick={() => setTopics(topics.filter((t) => t !== topic))}
                    >
                      ×
                    </button>
                  </span>
                ))}
                {topics.length < 10 && (
                  <input
                    type="text"
                    value={topicInput}
                    placeholder="Add topic"
                    onChange={(event) => setTopicInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === ",") {
                        event.preventDefault();
                        addTopic();
                      }
                    }}
                    onBlur={addTopic}
                  />
                )}
              </div>
              {hint("Cross-desk subjects — e.g. reader-poll, budget-2026, monsoon.")}
            </div>

            <div className="cms-field small">
              <span>Tags</span>
              <div className="chips">
                {tags.map((tag) => (
                  <span key={tag} className="chip">
                    {tag}
                    <button
                      type="button"
                      aria-label={`Remove ${tag}`}
                      onClick={() => setTags(tags.filter((t) => t !== tag))}
                    >
                      ×
                    </button>
                  </span>
                ))}
                {tags.length < MAX_TAGS && (
                  <input
                    type="text"
                    value={tagInput}
                    placeholder="Add tag"
                    onChange={(event) => setTagInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === ",") {
                        event.preventDefault();
                        addTag();
                      }
                    }}
                    onBlur={addTag}
                  />
                )}
              </div>
              {flagNote(tags.join(" "))}
            </div>

            <p className="compose-hint classification-summary">
              Filed as{" "}
              <strong>{ARTICLE_TYPES.find((t) => t.id === articleType)?.label ?? "News"}</strong>
              {" · "}
              {sectionName || "—"}
              {subsectionName ? ` › ${subsectionName}` : ""}
              {relatedSections.length > 0 &&
                ` · also under ${relatedSections
                  .map((slug) => sections.find((s) => s.slug === slug)?.name ?? slug)
                  .join(", ")}`}
              {relatedSubs.length > 0 &&
                ` (+${relatedSubs.length} related subsection${relatedSubs.length === 1 ? "" : "s"})`}
              {locations.length > 0 && ` · ${locations.map(locationLabel).join("; ")}`}
              {topics.length > 0 && ` · topics: ${topics.join(", ")}`}
              {series &&
                ` · series: ${seriesList.find((s) => s.slug === series)?.name ?? series}`}
              {sponsored && " · Sponsored"}
            </p>
          </Panel>
          </div>

          <div
            className={studio ? "studio-tab-group" : "cms-side-group"}
            data-studio-tab="media"
            hidden={studio && studioTab !== "media"}
          >
          <Panel title={studio ? "Featured Image" : "Featured image"}>
            <div
              className="cms-drop"
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                pickImage(event.dataTransfer.files[0]);
              }}
            >
              {imageData ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={imageData} alt="Featured preview" />
                  <button
                    type="button"
                    className="button outline"
                    onClick={() => {
                      setImageData(null);
                      setImageUrl("");
                      clearImageMeta();
                    }}
                  >
                    Remove image
                  </button>
                </>
              ) : (
                <>
                  <p>{studio ? "Drop your featured image here" : "Drag and drop an image, or"}</p>
                  <button
                    type="button"
                    className="button outline"
                    onClick={() => fileInput.current?.click()}
                  >
                    {studio ? "Browse Media" : "Upload image"}
                  </button>
                </>
              )}
              {studio && <small className="studio-image-size">1200×675px (16:9)</small>}
              <input
                ref={fileInput}
                type="file"
                accept="image/*"
                hidden
                onChange={(event) => pickImage(event.target.files?.[0])}
              />
            </div>
            {!imageData && (
              <label className="cms-field small">
                <span>Image URL</span>
                <input
                  type="url"
                  value={imageUrl}
                  placeholder="https://example.com/photo.jpg"
                  onChange={(event) => setImageUrl(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      applyImageUrl();
                    }
                  }}
                  onBlur={applyImageUrl}
                />
                {hint("Paste a direct link to the image instead of uploading a file.")}
              </label>
            )}
            <button
              type="button"
              className="button outline"
              onClick={() => setPickerOpen(true)}
            >
              {studio ? "Browse Media" : "Browse image options"}
            </button>
            {imageData && imageMeta?.usageStatus === "unverified" && (
              <div className="image-rights-warning" role="alert">
                <p className="form-note error">
                  This image came from {imageMeta.providerLabel || "an external source"} and its
                  reuse rights are unverified — the story can&apos;t publish until you confirm them
                  or pick another image.
                </p>
                <button
                  type="button"
                  className="button outline small"
                  onClick={confirmImageRights}
                >
                  I confirm we may reuse this image
                </button>
              </div>
            )}
            {imageData && imageMeta?.usageStatus === "cleared" && (
              <p className="form-note ok">
                Reuse confirmed
                {imageMeta.providerLabel ? ` — ${imageMeta.providerLabel}` : ""}
                {imageMeta.license ? ` (${imageMeta.license})` : ""}.
              </p>
            )}
            <label className="cms-field small">
              <span>Alt text</span>
              <input
                type="text"
                value={imageAlt}
                placeholder="Describe the image for screen readers"
                onChange={(event) => setImageAlt(event.target.value)}
                maxLength={200}
              />
            </label>
            {imageData && (
              <>
                <label className="cms-field small">
                  <span>Caption</span>
                  <input
                    type="text"
                    value={imageCaption}
                    placeholder="Shown under the photo on the story page"
                    onChange={(event) => setImageCaption(event.target.value)}
                    maxLength={300}
                  />
                </label>
                <label className="cms-field small">
                  <span>Photo credit</span>
                  <input
                    type="text"
                    value={imageCredit}
                    placeholder="Photographer / agency"
                    onChange={(event) => setImageCredit(event.target.value)}
                    maxLength={200}
                  />
                </label>
              </>
            )}
            {hint("Optional — a generated photo is used when none is uploaded.")}
          </Panel>

          <Panel title="Pull quote">
            <label className="cms-field small">
              <span>Shown mid-story</span>
              <select
                value={quoteMode}
                onChange={(event) =>
                  setQuoteMode(event.target.value as "auto" | "custom" | "off")
                }
              >
                <option value="auto">Auto — a line picked from the story</option>
                <option value="custom">Write my own</option>
                <option value="off">Don&apos;t show one</option>
              </select>
            </label>
            {quoteMode === "custom" && (
              <label className="cms-field small">
                <span>
                  Quote text <em>{200 - pullQuote.length} left</em>
                </span>
                <textarea
                  value={pullQuote}
                  maxLength={200}
                  rows={2}
                  placeholder="The line that pulls readers deeper into the story"
                  onChange={(event) => setPullQuote(event.target.value)}
                />
              </label>
            )}
            {hint(
              quoteMode === "auto"
                ? "The opening sentence of your last paragraph, quoted mid-story."
                : quoteMode === "custom"
                  ? "Shown as a highlighted quote part-way through the story."
                  : "No pull quote is shown in this story.",
            )}
          </Panel>
          </div>

          <div
            className={studio ? "studio-tab-group" : "cms-side-group"}
            data-studio-tab="publish"
            hidden={studio && studioTab !== "publish"}
          >
          <Panel title="Author" className={studio ? "studio-author-panel" : ""}>
            <p className="field-note">
              Created by <strong>{me.name}</strong> — filed under your account for
              internal editorial accountability, separate from the public byline.
            </p>
            <div className="cms-field small" data-invalid={fieldErrors.author || undefined}>
              <span>
                Author type <Req />
              </span>
              <div className="cms-author-types" role="radiogroup" aria-label="Author type">
                {(
                  [
                    ["registered", "Registered author"],
                    ["external", "External author"],
                    ["desk", "Editorial desk"],
                  ] as const
                ).map(([value, label]) => (
                  <label key={value} className={`cms-author-type${authorType === value ? " active" : ""}`}>
                    <input
                      type="radio"
                      name="authorType"
                      value={value}
                      checked={authorType === value}
                      onChange={() => setAuthorType(value)}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </div>

            {authorType === "registered" && (
              <div className="cms-field small">
                <span>Credited author</span>
                {canPublish && registeredAuthors.length > 1 ? (
                  <select
                    value={authorId || me.id}
                    onChange={(event) => setAuthorId(event.target.value)}
                  >
                    {registeredAuthors.map((a) => (
                      <option key={a.userId} value={a.userId}>
                        {a.name}
                        {a.designation ? ` — ${a.designation}` : ""}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="cms-author-card">
                    <span className="avatar" aria-hidden="true">
                      {authorCard.photo ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img src={authorCard.photo} alt="" />
                      ) : (
                        authorCard.name.slice(0, 1)
                      )}
                    </span>
                    <span>
                      <strong>{authorCard.name}</strong>
                      {authorCard.designation && <em>{authorCard.designation}</em>}
                    </span>
                  </div>
                )}
                <p className="field-note">
                  The byline and the public author page come from this account — it
                  can&apos;t be replaced with a typed name.
                </p>
              </div>
            )}

            {authorType === "external" && (
              <div className="cms-field small">
                <span>External authors</span>
                {externalAuthors.map((pick, index) => (
                  <div key={index} className="cms-external-author">
                    <div className="cms-inline">
                      <input
                        type="text"
                        value={pick.name}
                        maxLength={80}
                        placeholder="Author name"
                        onChange={(event) =>
                          setExternalAuthors((list) =>
                            list.map((a, i) =>
                              i === index ? { ...a, name: event.target.value } : a,
                            ),
                          )
                        }
                      />
                      <button
                        type="button"
                        className="button ghost small"
                        aria-label={`Remove ${pick.name || "author"}`}
                        onClick={() =>
                          setExternalAuthors((list) => list.filter((_, i) => i !== index))
                        }
                      >
                        ×
                      </button>
                    </div>
                    <div className="cms-inline">
                      <input
                        type="text"
                        value={pick.organisation}
                        maxLength={120}
                        placeholder="Organisation (optional)"
                        onChange={(event) =>
                          setExternalAuthors((list) =>
                            list.map((a, i) =>
                              i === index ? { ...a, organisation: event.target.value } : a,
                            ),
                          )
                        }
                      />
                      <input
                        type="url"
                        value={pick.profileUrl}
                        maxLength={500}
                        placeholder="Profile URL (optional)"
                        onChange={(event) =>
                          setExternalAuthors((list) =>
                            list.map((a, i) =>
                              i === index ? { ...a, profileUrl: event.target.value } : a,
                            ),
                          )
                        }
                      />
                    </div>
                  </div>
                ))}
                {externalAuthors.length < 8 && (
                  <button
                    type="button"
                    className="button ghost small"
                    onClick={() =>
                      setExternalAuthors((list) => [
                        ...list,
                        { name: "", organisation: "", profileUrl: "" },
                      ])
                    }
                  >
                    Add external author
                  </button>
                )}
                <p className="field-note">
                  Names render as plain text — a profile URL adds an external link.
                  No account is created and no internal profile page is generated.
                </p>
              </div>
            )}

            {authorType === "desk" && (
              <div className="cms-field small">
                <span>Editorial desk</span>
                <select
                  value={editorialDeskId}
                  onChange={(event) => setEditorialDeskId(event.target.value)}
                >
                  <option value="">Choose a desk</option>
                  {sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <p className="field-note">
                  The desk name is the byline and links to the desk&apos;s public page.
                </p>
              </div>
            )}

            <p className="cms-byline-preview" aria-live="polite">
              Public byline: <strong>{bylinePreview || "—"}</strong>
            </p>
            {fieldErrors.author && <p className="field-note error">{fieldErrors.author}</p>}

            {authorType === "registered" && (
              <div className="cms-field small">
                <span>Co-authors</span>
                {coAuthors.map((name, index) => (
                  <div key={index} className="cms-inline">
                    <CoAuthorInput
                      value={name}
                      onChange={(nextName) =>
                        setCoAuthors((names) =>
                          names.map((n, i) => (i === index ? nextName : n)),
                        )
                      }
                    />
                    <button
                      type="button"
                      className="button ghost small"
                      aria-label={`Remove ${name || "co-author"}`}
                      onClick={() => setCoAuthors((names) => names.filter((_, i) => i !== index))}
                    >
                      ×
                    </button>
                  </div>
                ))}
                {coAuthors.length < 4 && (
                  <button
                    type="button"
                    className="button ghost small"
                    onClick={() => setCoAuthors((names) => [...names, ""])}
                  >
                    Add co-author
                  </button>
                )}
                <p className="field-note">Up to four additional writers sharing the byline and notifications.</p>
              </div>
            )}
            <label className="cms-field small" data-invalid={fieldErrors.city || undefined}>
              <span>Dateline</span>
              <input
                type="text"
                value={city}
                maxLength={80}
                placeholder="City (optional)"
                onChange={(event) => setCity(event.target.value)}
              />
              {fieldNote("city", city, "Where the story is reported from — optional.")}
            </label>
          </Panel>
          </div>

          <div
            className={studio ? "studio-tab-group" : "cms-side-group"}
            data-studio-tab="seo"
            hidden={studio && studioTab !== "seo"}
          >
          <Panel title="SEO">
            <label className="cms-field small">
              <span>Meta title</span>
              <input
                type="text"
                value={seoTitle}
                maxLength={70}
                placeholder="Defaults to the headline"
                onChange={(event) => setSeoTitle(event.target.value)}
              />
              {flagNote(seoTitle) ?? hint(`${seoTitle.length}/70`)}
            </label>
            <label className="cms-field small">
              <span>Meta description</span>
              <textarea
                value={seoDesc}
                maxLength={160}
                rows={3}
                placeholder="Defaults to the standfirst"
                onChange={(event) => setSeoDesc(event.target.value)}
              />
              {flagNote(seoDesc) ?? hint(`${seoDesc.length}/160`)}
            </label>
            <h3>SEO checklist</h3>
            <ul className="cms-seo-checklist">
              <SeoChecklistItem
                label="SEO title"
                complete={Boolean(resolvedSeoTitle)}
                advice={resolvedSeoTitle ? "The headline is used when no custom title is set." : "Add a headline or SEO title."}
              />
              <SeoChecklistItem
                label="Meta description"
                complete={Boolean(resolvedSeoDescription)}
                advice={resolvedSeoDescription ? "The standfirst is used when no custom description is set." : "Add a standfirst or meta description."}
              />
              <SeoChecklistItem
                label="URL slug"
                complete={Boolean(resolvedSlug)}
                advice={resolvedSlug ? `/article/${resolvedSlug}` : "Add a headline to generate the article URL."}
              />
              <SeoChecklistItem
                label="Feature image"
                complete={Boolean(imageData)}
                advice={imageData ? "An editorial image is selected." : "Select a genuine, high-resolution feature image."}
              />
              <SeoChecklistItem
                label="Image alt text"
                complete={!imageData || Boolean(imageAlt.trim())}
                advice={
                  !imageData
                    ? "Add a feature image first."
                    : imageAlt.trim()
                      ? "Describe the image accurately for screen readers."
                      : "Describe the image's relevant visual content."
                }
              />
              <SeoChecklistItem
                label="Image caption and credit"
                complete={!imageData || Boolean(imageCaption.trim() && imageCredit.trim())}
                advice={
                  !imageData
                    ? "Add a feature image first."
                    : imageCaption.trim() && imageCredit.trim()
                      ? "Caption and attribution will appear with the image."
                      : "Add a factual caption and the correct photographer or source."
                }
              />
              <SeoChecklistItem
                label="Author attribution"
                complete={hasByline}
                advice={hasByline ? `Byline: ${bylinePreview}.` : "Choose the registered author, desk, or external byline."}
              />
              <SeoChecklistItem
                label="Source references"
                complete={completeSources.length > 0}
                advice={
                  completeSources.length
                    ? `${completeSources.length} complete source link${completeSources.length === 1 ? "" : "s"} added.`
                    : "Add source links for reported claims where applicable."
                }
              />
              <SeoChecklistItem
                label="Internal links"
                complete={related.length > 0}
                advice={
                  related.length
                    ? `${related.length} related article link${related.length === 1 ? "" : "s"} added.`
                    : "Link a relevant earlier or related story when one exists."
                }
              />
              <SeoChecklistItem
                label="Canonical URL"
                complete={Boolean(resolvedSlug)}
                advice={resolvedSlug ? `/article/${resolvedSlug} is the canonical article path.` : "A canonical URL is generated from the saved slug."}
              />
              <SeoChecklistItem
                label="Structured data"
                complete={Boolean(title.trim() && section && hasByline)}
                advice="NewsArticle, author and breadcrumb JSON-LD are rendered from the published story; the publication date is assigned on publish."
              />
            </ul>
            <div className="cms-search-preview" aria-label="Search result preview">
              <strong>Search result preview</strong>
              <p>{resolvedSeoTitle || "Your headline will appear here"}</p>
              <small>{resolvedSeoDescription || "Your standfirst or meta description will appear here."}</small>
              <small>{resolvedSlug ? `/article/${resolvedSlug}` : "/article/your-story-slug"}</small>
            </div>
          </Panel>
          </div>

          <div
            className={studio ? "studio-tab-group" : "cms-side-group"}
            data-studio-tab="tags"
            hidden={studio && studioTab !== "tags"}
          >
          <Panel title="Related articles">
            <div className="cms-field small">
              <span>Search stories</span>
              <input
                type="text"
                value={pickQuery}
                placeholder="Find a story to link"
                onChange={(event) => setPickQuery(event.target.value)}
              />
            </div>
            {picks.length > 0 && related.length < MAX_RELATED && (
              <ul className="cms-picks">
                {picks.map((pick) => (
                  <li key={pick.slug}>
                    <button
                      type="button"
                      onClick={() => {
                        setRelated([...related, pick]);
                        setPickQuery("");
                      }}
                    >
                      <strong>{pick.title}</strong>
                      <em>{pick.sectionName}</em>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <ul className="chips list">
              {related.map((pick) => (
                <li key={pick.slug} className="chip">
                  {pick.title}
                  <button
                    type="button"
                    aria-label={`Remove ${pick.title}`}
                    onClick={() => setRelated(related.filter((r) => r.slug !== pick.slug))}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
            {hint(`Up to ${MAX_RELATED} stories; empty means automatic picks from the same desk.`)}
          </Panel>

          <Panel title="Sources">
            {sources.map((source, index) => (
              <div className="source-row" key={index}>
                <input
                  type="text"
                  value={source.label}
                  placeholder="Label"
                  onChange={(event) =>
                    setSources(
                      sources.map((s, i) => (i === index ? { ...s, label: event.target.value } : s)),
                    )
                  }
                />
                <input
                  type="url"
                  value={source.url}
                  placeholder="https://"
                  onChange={(event) =>
                    setSources(
                      sources.map((s, i) => (i === index ? { ...s, url: event.target.value } : s)),
                    )
                  }
                />
                <button
                  type="button"
                  aria-label="Remove source"
                  onClick={() => setSources(sources.filter((_, i) => i !== index))}
                >
                  ×
                </button>
              </div>
            ))}
            {sources.length < MAX_SOURCES && (
              <button
                type="button"
                className="button outline"
                onClick={() => setSources([...sources, { label: "", url: "" }])}
              >
                Add source
              </button>
            )}
            {hint("Links listed at the end of the story.")}
          </Panel>

          <details className={studio ? "studio-advanced" : undefined} open={!studio}>
            {studio && <summary>Advanced · Revisions</summary>}
          <Panel title="Revisions">
            {revisions.length === 0 ? (
              hint("Snapshots appear here as you write.")
            ) : (
              <ul className="cms-revisions">
                {revisions.map((revision, index) => (
                  <li key={revision.savedAt}>
                    <span>
                      {index === 0 ? "Latest · " : ""}
                      {timeLabel(revision.savedAt)}
                    </span>
                    <button type="button" onClick={() => restoreRevision(revision)}>
                      Restore
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          </details>
          </div>
        </aside>
      </div>

      {prefillConflict && (
        <Modal label="Unsaved draft found" onClose={keepSavedDraft}>
          <div className="modal-confirm">
            <h2>Keep your unsaved draft?</h2>
            <p>
              You have an unsaved story draft from {timeLabel(prefillConflict.savedAt)}. Using
              this generated draft replaces it — your unsaved version can&apos;t be recovered
              afterwards.
            </p>
            <div className="modal-confirm-actions">
              <button type="button" className="button outline" onClick={keepSavedDraft}>
                Keep my draft
              </button>
              <button type="button" className="button danger" onClick={usePrefillDraft}>
                Use generated draft
              </button>
            </div>
          </div>
        </Modal>
      )}

      {confirmCancel && (
        <Modal label="Discard changes" onClose={() => setConfirmCancel(false)}>
          <div className="modal-confirm">
            <h2>Discard your changes?</h2>
            <p>
              Your changes will be lost — the story hasn&apos;t been published or saved to
              drafts.
            </p>
            <div className="modal-confirm-actions">
              <button
                type="button"
                className="button outline"
                onClick={() => setConfirmCancel(false)}
              >
                Keep editing
              </button>
              <button type="button" className="button danger" onClick={() => router.push(exitTo)}>
                Discard changes
              </button>
            </div>
          </div>
        </Modal>
      )}

      {confirmClear && (
        <Modal label="Clear story" onClose={() => setConfirmClear(false)}>
          <div className="modal-confirm">
            <h2>Clear everything?</h2>
            <p>
              This empties every field and deletes the saved draft and its
              revision history. This can&apos;t be undone.
            </p>
            <div className="modal-confirm-actions">
              <button
                type="button"
                className="button outline"
                onClick={() => setConfirmClear(false)}
              >
                Keep editing
              </button>
              <button type="button" className="button danger" onClick={clearForm}>
                Clear story
              </button>
            </div>
          </div>
        </Modal>
      )}

      {confirmSubmit && (
        <Modal label="Submit for editorial review" onClose={() => setConfirmSubmit(false)}>
          <div className="modal-confirm">
            <h2>Submit story for editorial review?</h2>
            <p>
              Your story will be reviewed by an editor or administrator before it is published.
            </p>
            <div className="modal-confirm-actions">
              <button
                type="button"
                className="button outline"
                onClick={() => setConfirmSubmit(false)}
              >
                Continue editing
              </button>
              <button
                type="button"
                className="button"
                disabled={pending}
                onClick={() => {
                  setConfirmSubmit(false);
                  publish("submit");
                }}
              >
                Submit for review
              </button>
            </div>
          </div>
        </Modal>
      )}

      {pickerOpen && (
        <FeatureImagePicker
          discoveryId={discoveryId || undefined}
          headline={title}
          onSelect={applyPicked}
          onClose={() => setPickerOpen(false)}
        />
      )}

      {preview && (
        <Modal label="Story preview" size="wide" onClose={() => setPreview(false)}>
          <div className="modal-preview">
            <div className="cms-top">
              <div>
                <p className="kicker">Newsroom</p>
                <h1>Preview</h1>
              </div>
              <div className="cms-actions">
                <button
                  type="button"
                  className="button outline"
                  onClick={() => setPreview(false)}
                >
                  Back to editing
                </button>
                <button
                  type="button"
                  className="button"
                  onClick={() => {
                    setPreview(false);
                    if (canPublish) publish("publish");
                    else setConfirmSubmit(true);
                  }}
                  disabled={pending}
                >
                  {pending ? busyLabel : submitLabel}
                </button>
              </div>
            </div>
            {error && (
              <p className="form-note error" role="alert">
                {error}
              </p>
            )}
            <article className="story cms-preview">
              <header className="story-head">
                <p className="story-kicker">
                  <span className="tag solid">{categoryPath || "Desk"}</span>
                  {articleType !== DEFAULT_ARTICLE_TYPE && (
                    <span className="tag type">
                      {ARTICLE_TYPES.find((t) => t.id === articleType)?.label}
                    </span>
                  )}
                  {sponsored && <span className="tag sponsored">Sponsored</span>}
                  {breaking && <span className="tag live">Breaking</span>}
                  {city}
                </p>
                <h1>{title || "Untitled story"}</h1>
                <p className="dek">{dek}</p>
                <div className="byrow">
                  <span className="avatar" aria-hidden="true">
                    {(bylinePreview || "?").slice(0, 1)}
                  </span>
                  <div className="by-info">
                    <p className="by-name">By {bylinePreview || "—"}</p>
                    <p className="by-meta">
                      {city} · {Math.max(1, Math.round((wordCount + lead.split(/\s+/).filter(Boolean).length) / 60))} min read
                    </p>
                  </div>
                </div>
              </header>
              {imageData && (
                <figure className="story-cover">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={imageData} alt="" />
                  <figcaption className="figcap">
                    {imageCaption || `${city || "The city"}.`} Photograph: {imageCredit || "Good Morning Indian"}
                  </figcaption>
                </figure>
              )}
              <div className="story-body">
                {previewBody.map((block, index) => (
                  <Fragment key={index}>
                    {previewQuote && index === 2 && (
                      <blockquote className="pull-quote">
                        <p>{previewQuote}</p>
                        <cite>From the story</cite>
                      </blockquote>
                    )}
                    <ArticleBodyBlock html={block} />
                  </Fragment>
                ))}
                {tags.length > 0 && (
                  <ul className="story-tags" aria-label="Topics">
                    {tags.map((tag) => (
                      <li key={tag} className="tag ink">
                        {tag}
                      </li>
                    ))}
                  </ul>
                )}
                {sources.some((s) => s.label && s.url) && (
                  <section className="story-sources">
                    <h2>Sources</h2>
                    <ul>
                      {sources
                        .filter((s) => s.label && s.url)
                        .map((source, index) => (
                          <li key={index}>
                            <a href={source.url} target="_blank" rel="noopener">
                              {source.label}
                            </a>
                          </li>
                        ))}
                    </ul>
                  </section>
                )}
              </div>
            </article>
          </div>
        </Modal>
      )}
    </section>
  );
}
