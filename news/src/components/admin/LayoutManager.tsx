"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  previewPageLayout,
  previewSectionLayout,
  resetPageLayout,
  resetSectionLayout,
  savePageLayout,
  saveSectionLayout,
} from "@/app/actions";
import SectionBlock from "@/components/editorial/SectionBlock";
import SubsectionTabs from "@/components/editorial/SubsectionTabs";
import SportsLayoutSettings from "@/components/admin/SportsLayoutSettings";
import type { Section } from "@/lib/api";
import {
  ANIMATION_TYPES,
  ARTICLE_SOURCES,
  BLOCK_SORTS,
  DEFAULT_ANIMATION_DURATION,
  DEFAULT_STAGGER_DELAY,
  LAYOUT_TYPES,
  LAYOUTS,
  MARKET_GROUPS,
  SPORTS_WIDGET_TYPES,
  blockAnimation,
  defaultMarketConfig,
  defaultPageConfig,
  defaultSectionConfig,
  type CollectionsConfig,
  type LayoutBlock,
  type LayoutType,
  type MarketConfig,
  type PageLayoutSlug,
  type SectionLayoutConfig,
  type SportsExploreConfig,
} from "@/lib/layouts";
import type { SectionBundle } from "@/lib/queries";
import type { Article } from "@/lib/api";
import type { Sport } from "@/lib/sports/types";

const SOURCE_LABELS: Record<string, string> = {
  featured: "Featured / editors' picks",
  latest: "Latest",
  subsection: "Subsection",
  "most-read": "Most read",
  premium: "Premium / exclusive",
  manual: "Manual selection",
  all: "All articles (paginated feed)",
};

let seq = 0;
const newId = () => `b${Date.now().toString(36)}${(seq += 1).toString(36)}`;
type SportsTeamOption = { id: string; name: string };

// Tiny wireframe sketch of a layout's structure for the picker.
function LayoutThumb({ layout }: { layout: LayoutType }) {
  const cell = <i />;
  switch (layout) {
    case "lead-story":
      return (
        <span className="lthumb">
          <b /> <i /> <i />
        </span>
      );
    case "balanced-editorial":
      return (
        <span className="lthumb balanced">
          <b /> <i /> <i /> <i /> <i />
        </span>
      );
    case "three-column":
      return (
        <span className="lthumb cols3">
          <i /> <i /> <i />
        </span>
      );
    case "four-column":
      return (
        <span className="lthumb cols4">
          <i /> <i /> <i /> <i />
        </span>
      );
    case "featured-headlines":
      return (
        <span className="lthumb headlines">
          <b /> <u /> <u /> <u /> <u />
        </span>
      );
    case "horizontal-feed":
      return (
        <span className="lthumb feed">
          <u /> <u /> <u />
        </span>
      );
    case "visual-mosaic":
      return (
        <span className="lthumb mosaic">
          <b /> <i /> <i /> <i />
        </span>
      );
    case "magazine":
      return (
        <span className="lthumb mag">
          <b /> <b />
        </span>
      );
    case "opinion-columns":
      return (
        <span className="lthumb opinion">
          <i /> <i /> <i />
        </span>
      );
    case "premium-collection":
      return (
        <span className="lthumb premium">
          <i /> <i /> <i />
        </span>
      );
    case "market-pulse":
      return (
        <span className="lthumb market-pulse">
          <svg viewBox="0 0 88 56" fill="none" aria-hidden="true">
            <rect x="1" y="1" width="40" height="24" rx="3" />
            <rect x="45" y="1" width="42" height="24" rx="3" />
            <rect x="1" y="29" width="40" height="26" rx="3" />
            <rect x="45" y="29" width="42" height="26" rx="3" />
            <path d="m5 18 7-7 6 4 8-8 9 4" />
            <path d="m49 19 8-8 7 4 7-9 11 6" />
          </svg>
        </span>
      );
    case "adaptive":
      return (
        <span className="lthumb adaptive">
          <b /> <i /> <i /> <i />
        </span>
      );
    default:
      return cell;
  }
}

function MarketSettings({
  config,
  onChange,
}: {
  config: MarketConfig;
  onChange: (value: MarketConfig) => void;
}) {
  const groups = config.groups ?? [...MARKET_GROUPS];
  return (
    <section className="lm-market-settings" aria-label="Market dashboard settings">
      <h3>Market dashboard settings</h3>
      <div className="lm-market-groups">
        {MARKET_GROUPS.map((group) => (
          <label className="cms-switch" key={group}>
            <input
              type="checkbox"
              checked={groups.includes(group)}
              onChange={(event) => onChange({
                ...config,
                groups: event.target.checked
                  ? [...new Set([...groups, group])]
                  : groups.filter((item) => item !== group),
              })}
            />
            <span className="switch" aria-hidden="true" />
            <span>{group.split("_").map((part) => part[0].toUpperCase() + part.slice(1)).join(" ")}</span>
          </label>
        ))}
      </div>
      <div className="lm-fields">
        <label className="cms-field small">
          <span>Default dashboard tab</span>
          <select
            value={config.defaultTab ?? "overview"}
            onChange={(event) => onChange({ ...config, defaultTab: event.target.value })}
          >
            <option value="overview">Overview</option>
            {groups.map((group) => <option key={group} value={group}>{group.split("_").join(" ")}</option>)}
            <option value="news">Latest news</option>
          </select>
        </label>
        {([
          ["showLiveBadge", "Show data freshness badge"],
          ["showDaysRange", "Show day's range"],
          ["showVolume", "Show volume"],
          ["compactSidebarLists", "Compact sidebar list layout"],
        ] as const).map(([field, label]) => (
          <label className="cms-switch" key={field}>
            <input
              type="checkbox"
              checked={config[field] !== false}
              onChange={(event) => onChange({ ...config, [field]: event.target.checked })}
            />
            <span className="switch" aria-hidden="true" />
            <span>{label}</span>
          </label>
        ))}
      </div>
      <p className="side-note">Groups without current live data are automatically omitted.</p>
    </section>
  );
}

// The /admin/layouts editor — pick a scope, arrange blocks, preview, save.
export default function LayoutManager({
  sections,
  docs,
}: {
  sections: Section[];
  docs: Record<string, SectionLayoutConfig> | null;
}) {
  const router = useRouter();

  // Flattened scope list: each section, then each of its subsections.
  const scopes = useMemo(
    () => [
      { key: "page:home", label: "Homepage", page: "home" as const },
      { key: "page:latest", label: "Latest News", page: "latest" as const },
      ...sections.flatMap((section) => [
        { key: section.slug, label: section.name, section, subsection: undefined as Section | undefined },
        ...(section.children ?? []).map((child) => ({
          key: `${section.slug}/${child.slug}`,
          label: `${section.name} — ${child.name}`,
          section,
          subsection: child as Section | undefined,
        })),
      ]),
    ],
    [sections],
  );

  const configFor = (key: string): SectionLayoutConfig => {
    const stored = docs?.[key];
    if (stored) {
      const config = structuredClone(stored);
      const selected = scopes.find((item) => item.key === key);
      if (
        selected &&
        "section" in selected &&
        selected.section?.slug === "sports" &&
        (!("subsection" in selected) || !selected.subsection)
      ) {
        config.sportsExplore ??= defaultSectionConfig("sports").sportsExplore;
      }
      return config;
    }
    if (key === "page:home" || key === "page:latest") {
      return defaultPageConfig(key.slice(5) as PageLayoutSlug);
    }
    const scope = scopes.find((item) => item.key === key);
    const name =
      scope && "subsection" in scope
        ? scope.subsection?.name ?? scope.section.name
        : key;
    const sectionSlug = scope && "section" in scope ? scope.section.slug : key;
    const config = defaultSectionConfig(sectionSlug, name);
    if (scope && "subsection" in scope && scope.subsection) {
      config.subsectionSlug = scope.subsection.slug;
    }
    return config;
  };

  const [key, setKey] = useState(scopes[0]?.key ?? "");
  const [draft, setDraft] = useState<SectionLayoutConfig>(() => configFor(scopes[0]?.key ?? ""));
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<SectionBundle | null>(null);
  const [pagePreview, setPagePreview] = useState<{
    page: PageLayoutSlug;
    blocks: LayoutBlock[];
    articles: Article[];
  } | null>(null);
  const [previewCount, setPreviewCount] = useState(6);
  const [viewport, setViewport] = useState<"desktop" | "tablet" | "mobile">("desktop");
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [collapsedBlocks, setCollapsedBlocks] = useState<Set<string>>(new Set());
  const [activeSubsections, setActiveSubsections] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const [sportsTeams, setSportsTeams] = useState<Partial<Record<Sport, SportsTeamOption[]>>>({});
  const [sportsTeamsError, setSportsTeamsError] = useState("");

  const scope = scopes.find((item) => item.key === key);
  const sportsScope = Boolean(scope && "section" in scope && scope.section?.slug === "sports");
  const sportsSubsection = sportsScope && scope && "subsection" in scope
    ? scope.subsection
    : undefined;
  const subOptions = scope && "section" in scope ? scope.section?.children ?? [] : [];
  const page = scope && "page" in scope ? scope.page : undefined;
  const previewHref = page === "home"
    ? "/"
    : page === "latest"
      ? "/latest"
      : `/${key}`;

  useEffect(() => {
    if (!sportsScope) return;
    let active = true;
    Promise.all((["cricket", "football"] as const).map(async (sport) => {
      const response = await fetch(`/api/admin/sports/teams?sport=${sport}`);
      const data = await response.json() as { teams?: SportsTeamOption[]; error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not load sports teams.");
      return [sport, data.teams ?? []] as const;
    })).then((entries) => {
      if (active) {
        setSportsTeams(Object.fromEntries(entries));
        setSportsTeamsError("");
      }
    }).catch((reason: unknown) => {
      if (active) setSportsTeamsError(reason instanceof Error ? reason.message : "Could not load sports teams.");
    });
    return () => { active = false; };
  }, [sportsScope]);

  const pickScope = (next: string) => {
    setKey(next);
    setDraft(configFor(next));
    setDirty(false);
    setPreview(null);
    setPagePreview(null);
    setCollapsedBlocks(new Set());
    setActiveSubsections({});
    setMessage(null);
    setError(null);
  };

  const update = (fn: (config: SectionLayoutConfig) => SectionLayoutConfig) => {
    setDraft((current) => fn(structuredClone(current)));
    setDirty(true);
  };

  const setBlock = (index: number, patch: Partial<LayoutBlock>) =>
    update((config) => {
      config.blocks[index] = { ...config.blocks[index], ...patch };
      return config;
    });

  const setSubsection = (blockIndex: number, subsectionIndex: number, patch: Partial<LayoutBlock>) =>
    update((config) => {
      const subsections = [...(config.blocks[blockIndex].subsections ?? [])];
      subsections[subsectionIndex] = { ...subsections[subsectionIndex], ...patch };
      config.blocks[blockIndex] = { ...config.blocks[blockIndex], subsections };
      return config;
    });

  const addSubsection = (blockIndex: number) => {
    const subsection: LayoutBlock = {
      id: newId(),
      title: "New subsection",
      layout: "three-column",
      source: "latest",
      articleCount: 3,
      displayOrder: (draft.blocks[blockIndex].subsections?.length ?? 0) + 1,
      enabled: true,
    };
    setActiveSubsections((current) => ({
      ...current,
      [draft.blocks[blockIndex].id]: subsection.id,
    }));
    update((config) => {
      const parent = config.blocks[blockIndex];
      const subsections = parent.subsections ?? [];
      config.blocks[blockIndex] = {
        ...parent,
        structureType: parent.structureType === "single" ? "tabbed" : parent.structureType ?? "tabbed",
        subsections: [...subsections, subsection],
      };
      return config;
    });
  };

  const removeSubsection = (blockIndex: number, subsectionIndex: number) =>
    update((config) => {
      const parent = config.blocks[blockIndex];
      config.blocks[blockIndex] = {
        ...parent,
        subsections: (parent.subsections ?? [])
          .filter((_, index) => index !== subsectionIndex)
          .map((subsection, index) => ({ ...subsection, displayOrder: index + 1 })),
      };
      return config;
    });

  const moveSubsection = (blockIndex: number, from: number, to: number) =>
    update((config) => {
      const parent = config.blocks[blockIndex];
      const subsections = [...(parent.subsections ?? [])];
      const [item] = subsections.splice(from, 1);
      subsections.splice(to, 0, item);
      config.blocks[blockIndex] = {
        ...parent,
        subsections: subsections.map((subsection, index) => ({
          ...subsection,
          displayOrder: index + 1,
        })),
      };
      return config;
    });

  const moveBlock = (from: number, to: number) =>
    update((config) => {
      const [item] = config.blocks.splice(from, 1);
      config.blocks.splice(to, 0, item);
      config.blocks.forEach((block, i) => (block.displayOrder = i + 1));
      return config;
    });

  const addBlock = () =>
    update((config) => {
      config.blocks.push({
        id: newId(),
        title: page === "home" ? "New homepage block" : "New block",
        layout: page === "home" ? "adaptive" : "three-column",
        source: "latest",
        articleCount: page === "home" ? 4 : 3,
        ...(page === "home" ? { homepageBlockType: "latest-news" as const } : {}),
        sort: "newest",
        displayOrder: config.blocks.length + 1,
        enabled: true,
      });
      return config;
    });

  const removeBlock = (index: number) =>
    update((config) => {
      config.blocks.splice(index, 1);
      config.blocks.forEach((block, i) => (block.displayOrder = i + 1));
      return config;
    });

  const setCollections = (patch: Partial<CollectionsConfig>) =>
    update((config) => {
      config.collections = { ...config.collections, ...patch };
      return config;
    });

  const setSportsExplore = (sportsExplore: SportsExploreConfig) =>
    update((config) => ({ ...config, sportsExplore }));

  const setHeroBanner = (heroBanner: string) =>
    update((config) => ({ ...config, heroBanner }));

  const save = () =>
    startTransition(async () => {
      setError(null);
      setMessage(null);
      if (page) {
        const result = await savePageLayout({
          page,
          blocks: draft.blocks,
          collections: draft.collections,
        });
        if ("error" in result) setError(result.error);
        else {
          setMessage("Layout saved.");
          setDirty(false);
          router.refresh();
        }
        return;
      }
      const result = await saveSectionLayout({
        sectionSlug: scope && "section" in scope ? scope.section?.slug ?? "" : "",
        subsectionSlug: scope && "subsection" in scope ? scope.subsection?.slug ?? null : null,
        blocks: draft.blocks,
        collections: draft.collections,
        sportsExplore: draft.sportsExplore,
        heroBanner: draft.heroBanner,
      });
      if ("error" in result) setError(result.error);
      else {
        setMessage("Layout saved.");
        setDirty(false);
        router.refresh();
      }
    });

  const reset = () =>
    startTransition(async () => {
      setError(null);
      setMessage(null);
      if (page) {
        const result = await resetPageLayout({ page });
        if ("error" in result) setError(result.error);
        else {
          setDraft(defaultPageConfig(page));
          setDirty(false);
          setPreview(null);
          setPagePreview(null);
          setMessage("Back to the default layout.");
          router.refresh();
        }
        return;
      }
      const result = await resetSectionLayout({
        sectionSlug: scope && "section" in scope ? scope.section?.slug ?? "" : "",
        subsectionSlug: scope && "subsection" in scope ? scope.subsection?.slug ?? null : null,
      });
      if ("error" in result) setError(result.error);
      else {
        setDraft(configFor(key));
        setDirty(false);
        setPagePreview(null);
        setMessage("Back to the default layout.");
        router.refresh();
      }
    });

  const runPreview = () =>
    startTransition(async () => {
      setError(null);
      if (page) {
        setPreview(null);
        const result = await previewPageLayout({
          page,
          blocks: draft.blocks,
          collections: draft.collections,
          articleCount: previewCount,
        });
        if ("error" in result) setError(result.error);
        else {
          setPreview(null);
          setPagePreview({ page, ...result });
        }
        return;
      }
      setPagePreview(null);
      const result = await previewSectionLayout({
        sectionSlug: scope && "section" in scope ? scope.section?.slug ?? "" : "",
        subsectionSlug: scope && "subsection" in scope ? scope.subsection?.slug ?? null : null,
        blocks: draft.blocks,
        collections: draft.collections,
        articleCount: previewCount,
      });
      if (result && "error" in result) setError(result.error);
      else {
        setPagePreview(null);
        setPreview(result);
      }
    });

  // Draft blocks that resolved to zero stories in the latest preview run —
  // they stay hidden on the live page too, so name them for the admin.
  const previewShown = new Set(
    pagePreview
      ? pagePreview.articles.length
        ? pagePreview.blocks
            .filter((block) => block.homepageBlockType !== "markets" && block.homepageBlockType !== "morning-briefing")
            .map((block) => block.id)
        : []
      : preview?.blocks.flatMap((resolved) => {
          const shown = (entry: typeof resolved): string[] => {
            const childIds = (entry.subsections ?? []).flatMap(shown);
            const hasStories = entry.articles.length > 0 ||
              entry.block.layout === "market-pulse" ||
              entry.block.hideEmptyBlocks === false ||
              childIds.length > 0;
            return [...(hasStories ? [entry.block.id] : []), ...childIds];
          };
          return shown(resolved);
        }) ?? [],
  );
  const emptyPreviewBlocks = preview || pagePreview
    ? draft.blocks.filter((block) =>
        block.enabled &&
        block.source !== "all" &&
        !block.sportsWidgetType &&
        block.homepageBlockType !== "markets" &&
        block.homepageBlockType !== "morning-briefing" &&
        !previewShown.has(block.id),
      )
    : [];

  const layoutPicker = (value: LayoutType, onPick: (layout: LayoutType) => void) => (
    <div className="lm-layouts" role="radiogroup" aria-label="Layout">
      {LAYOUT_TYPES.map((type) => (
        <button
          key={type}
          type="button"
          role="radio"
          aria-checked={value === type}
          className={`lm-layout${value === type ? " sel" : ""}`}
          onClick={() => onPick(type)}
          title={LAYOUTS[type].blurb}
        >
          <LayoutThumb layout={type} />
          <span>{LAYOUTS[type].name}</span>
        </button>
      ))}
    </div>
  );

  const renderPreviewBlock = (
    resolved: NonNullable<typeof preview>["blocks"][number],
    hideHeading = false,
  ): ReactNode => {
    const { block, articles, viewAll, subsections } = resolved;
    if (block.sportsWidgetType) {
      return <div key={block.id} className="section-block"><h2>{block.title}</h2><p className="side-note">Sports component preview · {block.sportsWidgetType}</p></div>;
    }
    if (subsections?.length && (block.structureType ?? "single") !== "single") {
      const contents = subsections.map((subsection) => ({
        id: subsection.block.id,
        title: subsection.block.title,
        content: renderPreviewBlock(subsection, block.structureType === "tabbed"),
      }));
      const structuredContent = block.structureType === "tabbed"
        ? <SubsectionTabs sections={contents} />
        : <div className="ed-subsection-stack">{contents.map((section) => (
            <div key={section.id}>{section.content}</div>
          ))}</div>;
      return (
        <SectionBlock
          key={block.id}
          title={block.title}
          viewAll={viewAll}
          layout={block.layout}
          articles={[]}
          block={{ ...block, hideEmptyBlocks: false }}
          structuredContent={structuredContent}
          hideHeading={hideHeading}
        />
      );
    }
    return (
      <SectionBlock
        key={block.id}
        title={block.title}
        viewAll={viewAll}
        layout={block.layout}
        articles={articles}
        block={{ ...block, hideEmptyBlocks: false }}
        hideHeading={hideHeading}
      />
    );
  };

  return (
    <div className="lm">
      <nav className="lm-breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Good Morning Indian</Link>
        <span aria-hidden="true">/</span>
        <Link href="/admin">CMS</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Page Layout Manager</span>
      </nav>
      <div className="lm-toolbar">
        <label className="cms-field small">
          <span>Page, section or subsection</span>
          <select value={key} onChange={(event) => pickScope(event.target.value)}>
            {scopes.map((item) => (
              <option key={item.key} value={item.key}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <div className="lm-actions">
          <span className={`lm-save-status${dirty ? " unsaved" : ""}`} role="status" aria-live="polite">
            <i aria-hidden="true" />{pending ? "Saving…" : dirty ? "Unsaved changes" : "Saved changes"}
          </span>
          <button type="button" className="button outline" onClick={reset} disabled={pending}>
            Reset to default
          </button>
          <label className="cms-field small lm-preview-count">
            <span>Preview article count</span>
            <select value={previewCount} onChange={(event) => setPreviewCount(Number(event.target.value))}>
              {[0, 1, 2, 3, 4, 5, 6].map((count) => <option key={count} value={count}>{count}</option>)}
            </select>
          </label>
          <button type="button" className="button outline" onClick={runPreview} disabled={pending}>
            Preview
          </button>
          <Link href={previewHref} target="_blank" rel="noreferrer" className="button outline">
            Preview Page
          </Link>
          <button type="button" className="button lm-save" onClick={save} disabled={pending || !dirty}>
            Save layout
          </button>
        </div>
      </div>

      {error && (
        <p className="form-note error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="form-note" role="status">
          {message}
        </p>
      )}

      {sportsScope && (
        <SportsLayoutSettings
          subsection={sportsSubsection
            ? { name: sportsSubsection.name, slug: sportsSubsection.slug }
            : undefined}
          heroBanner={draft.heroBanner}
          explore={draft.sportsExplore ?? defaultSectionConfig("sports").sportsExplore!}
          onExploreChange={setSportsExplore}
          onHeroBannerChange={setHeroBanner}
        />
      )}

      <div className="lm-blocks" aria-label="Content blocks">
        {draft.blocks.map((block, index) => {
          const animation = blockAnimation(block);
          const activeSubsectionId = (block.subsections ?? []).some(
            (subsection) => subsection.id === activeSubsections[block.id],
          )
            ? activeSubsections[block.id]
            : block.subsections?.[0]?.id;
          const otherDeskSelections = new Set(
            draft.blocks.flatMap((otherBlock, otherIndex) =>
              otherIndex !== index &&
              otherBlock.enabled &&
              otherBlock.homepageBlockType === "desk-collections"
                ? otherBlock.deskCollectionSlugs ?? []
                : [],
            ),
          );
          const hasAllDesksElsewhere = draft.blocks.some(
            (otherBlock, otherIndex) =>
              otherIndex !== index &&
              otherBlock.enabled &&
              otherBlock.homepageBlockType === "desk-collections" &&
              !otherBlock.deskCollectionSlugs?.length,
          );
          return (
          <div
            key={block.id}
            className={`lm-block${block.enabled ? "" : " off"}${dragIndex === index ? " dragging" : ""}`}
            draggable
            onDragStart={() => setDragIndex(index)}
            onDragEnd={() => setDragIndex(null)}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              if (dragIndex !== null && dragIndex !== index) moveBlock(dragIndex, index);
              setDragIndex(null);
            }}
          >
            <div className="lm-block-head">
              <span className="lm-grip" aria-hidden="true" title="Drag to reorder">
                ⠿
              </span>
              <span className="lm-ord">#{index + 1}</span>
              <input
                type="text"
                className="lm-title"
                value={block.title}
                maxLength={60}
                aria-label="Block heading"
                onChange={(event) => setBlock(index, { title: event.target.value })}
              />
              <label className="cms-switch">
                <input
                  type="checkbox"
                  checked={block.enabled}
                  onChange={(event) => setBlock(index, { enabled: event.target.checked })}
                />
                <span className="switch" aria-hidden="true" />
                <span>Enabled</span>
              </label>
              <div className="lm-block-tools">
                <button
                  type="button"
                  className="cat-move"
                  aria-expanded={!collapsedBlocks.has(block.id)}
                  aria-label={collapsedBlocks.has(block.id) ? "Expand block settings" : "Collapse block settings"}
                  onClick={() => setCollapsedBlocks((current) => {
                    const next = new Set(current);
                    if (next.has(block.id)) next.delete(block.id);
                    else next.add(block.id);
                    return next;
                  })}
                >
                  {collapsedBlocks.has(block.id) ? "Edit" : "Hide"}
                </button>
                <button
                  type="button"
                  className="cat-move"
                  aria-label="Move up"
                  disabled={index === 0}
                  onClick={() => moveBlock(index, index - 1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="cat-move"
                  aria-label="Move down"
                  disabled={index === draft.blocks.length - 1}
                  onClick={() => moveBlock(index, index + 1)}
                >
                  ↓
                </button>
                <button type="button" className="cat-delete" onClick={() => removeBlock(index)}>
                  Remove
                </button>
              </div>
            </div>

            {collapsedBlocks.has(block.id) ? (
              <p className="lm-block-summary">
                {LAYOUTS[block.layout].name} · {block.source} · {block.articleCount} articles
                {block.subsections?.length ? ` · ${block.subsections.length} subsections` : ""}
              </p>
            ) : (
            <div className="lm-block-body">
              {page === "home" && (
                <label className="cms-field small">
                  <span>Homepage component</span>
                  <select
                    value={block.homepageBlockType ?? "latest-news"}
                    onChange={(event) => {
                      const type = event.target.value as NonNullable<LayoutBlock["homepageBlockType"]>;
                      const label = type.split("-").map((part) => part[0].toUpperCase() + part.slice(1)).join(" ");
                      setBlock(index, { homepageBlockType: type, title: label });
                    }}
                  >
                    {[
                      ["main-hero", "Main Hero"],
                      ["latest-news", "Latest News"],
                      ["more-top-stories", "More Top Stories"],
                      ["following", "From Your Following"],
                      ["across-desks", "Across the Desks"],
                      ["news-this-week", "News This Week"],
                      ["desk-collections", "Desk Collections"],
                      ["most-read", "Most Read"],
                      ["markets", "Markets"],
                      ["morning-briefing", "Morning Briefing"],
                      ["web-stories", "Web Stories"],
                    ].map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </label>
              )}
              {page === "home" && block.homepageBlockType === "desk-collections" && (
                <label className="cms-field small lm-wide">
                  <span>Desk collection</span>
                  <select
                    value={block.deskCollectionSlugs?.[0] ?? ""}
                    onChange={(event) => setBlock(index, {
                      deskCollectionSlugs: event.target.value ? [event.target.value] : [],
                    })}
                  >
                    <option value="" disabled={otherDeskSelections.size > 0}>
                      All available desks
                    </option>
                    {sections
                      .filter((section) => section.slug !== "world" && section.slug !== "longform")
                      .map((section) => (
                        <option
                          key={section.slug}
                          value={section.slug}
                          disabled={hasAllDesksElsewhere || otherDeskSelections.has(section.slug)}
                        >
                          {section.name}
                        </option>
                      ))}
                  </select>
                  <small>Choose one desk to display, or keep all desks selected.</small>
                </label>
              )}
              {page === "home" && block.homepageBlockType === "web-stories" && (
                <div className="lm-fields">
                  <label className="cms-field small">
                    <span>Story sorting</span>
                    <select
                      value={block.webStoriesSort ?? "latest"}
                      onChange={(event) => setBlock(index, { webStoriesSort: event.target.value as "featured" | "latest" })}
                    >
                      <option value="latest">Latest</option>
                      <option value="featured">Featured first</option>
                    </select>
                  </label>
                  <label className="cms-field small">
                    <span>Card layout</span>
                    <select
                      value={block.webStoriesLayout ?? "carousel"}
                      onChange={(event) => setBlock(index, { webStoriesLayout: event.target.value as "carousel" | "grid" })}
                    >
                      <option value="carousel">Horizontal carousel</option>
                      <option value="grid">Grid</option>
                    </select>
                  </label>
                  <label className="cms-field small">
                    <span>Desk filters (comma-separated slugs)</span>
                    <input
                      value={(block.webStoriesDeskSlugs ?? []).join(", ")}
                      onChange={(event) => setBlock(index, {
                        webStoriesDeskSlugs: event.target.value.split(",").map((slug) => slug.trim()).filter(Boolean).slice(0, 20),
                      })}
                      placeholder="business, technology"
                    />
                  </label>
                </div>
              )}
              {page === "home" && (
                <div className="lm-fields">
                  <label className="cms-switch">
                    <input
                      type="checkbox"
                      checked={animation.enabled}
                      disabled={block.homepageBlockType === "main-hero"}
                      onChange={(event) => setBlock(index, { animationEnabled: event.target.checked })}
                    />
                    <span className="switch" aria-hidden="true" />
                    <span>
                      Animation enabled
                      {block.homepageBlockType === "main-hero" && <em>Lead hero stays immediate</em>}
                    </span>
                  </label>
                  <label className="cms-field small">
                    <span>Animation type</span>
                    <select
                      value={animation.type}
                      disabled={!animation.enabled || block.homepageBlockType === "main-hero"}
                      onChange={(event) =>
                        setBlock(index, { animationType: event.target.value as LayoutBlock["animationType"] })
                      }
                    >
                      {ANIMATION_TYPES.map((type) => (
                        <option key={type} value={type}>
                          {type === "none"
                            ? "None"
                            : type === "fade-in"
                              ? "Fade In"
                              : type === "fade-up"
                                ? "Fade Up"
                                : "Staggered"}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="cms-field small">
                    <span>Animation duration (ms)</span>
                    <input
                      type="number"
                      min={100}
                      max={2000}
                      step={50}
                      value={animation.duration ?? DEFAULT_ANIMATION_DURATION}
                      disabled={!animation.enabled || animation.type === "none"}
                      onChange={(event) =>
                        setBlock(index, { animationDuration: Number(event.target.value) })
                      }
                    />
                  </label>
                  <label className="cms-field small">
                    <span>Stagger delay (ms)</span>
                    <input
                      type="number"
                      min={0}
                      max={500}
                      step={10}
                      value={animation.staggerDelay ?? DEFAULT_STAGGER_DELAY}
                      disabled={!animation.enabled || animation.type !== "staggered"}
                      onChange={(event) => setBlock(index, { staggerDelay: Number(event.target.value) })}
                    />
                  </label>
                </div>
              )}
              {sportsScope && page !== "home" && (
                <label className="cms-field small lm-sports-widget">
                  <span>Sports component</span>
                  <select
                    value={block.sportsWidgetType ?? ""}
                    onChange={(event) => {
                      const type = event.target.value as LayoutBlock["sportsWidgetType"];
                      const title = type ? type.split("-").map((part) => part[0].toUpperCase() + part.slice(1)).join(" ") : block.title;
                      setBlock(index, { sportsWidgetType: type || undefined, title });
                    }}
                  >
                    <option value="">Article block</option>
                    {SPORTS_WIDGET_TYPES.map((type) => (
                      <option key={type} value={type}>{type.split("-").map((part) => part[0].toUpperCase() + part.slice(1)).join(" ")}</option>
                    ))}
                  </select>
                </label>
              )}
              {block.sportsWidgetType && (
                <div className="lm-fields lm-sports-fields">
                  <label className="cms-field small">
                    <span>Sport</span>
                    <select value={block.sport ?? "cricket"} onChange={(event) => setBlock(index, { sport: event.target.value as LayoutBlock["sport"] })}>
                      <option value="cricket">Cricket</option><option value="football">Football</option>
                      <option value="tennis">Tennis</option><option value="formula-1">Formula 1</option>
                      <option value="badminton">Badminton</option><option value="kabaddi">Kabaddi</option>
                    </select>
                  </label>
                  <label className="cms-field small">
                    <span>Competition ID (optional)</span>
                    <input type="text" maxLength={100} value={block.competitionId ?? ""} onChange={(event) => setBlock(index, { competitionId: event.target.value || undefined })} />
                  </label>
                  <label className="cms-field small">
                    <span>Maximum matches</span>
                    <input type="number" min={1} max={50} value={block.maximumMatches ?? 12} onChange={(event) => setBlock(index, { maximumMatches: Number(event.target.value) })} />
                  </label>
                  <label className="cms-field small">
                    <span>Refresh interval (seconds)</span>
                    <input type="number" min={15} max={3600} step={15} value={block.refreshIntervalSeconds ?? 30} onChange={(event) => setBlock(index, { refreshIntervalSeconds: Number(event.target.value) })} />
                  </label>
                  <label className="cms-field small">
                    <span>Sports layout</span>
                    <select value={block.sportsLayout ?? "expanded"} onChange={(event) => setBlock(index, { sportsLayout: event.target.value as LayoutBlock["sportsLayout"] })}>
                      <option value="compact">Compact</option><option value="expanded">Expanded</option>
                    </select>
                  </label>
                </div>
              )}
              {block.sportsWidgetType === "head-to-head" && (
                <div className="lm-fields lm-sports-fields">
                  {[0, 1].map((teamIndex) => {
                    const selectedSport = block.sport ?? "cricket";
                    const currentTeamId = block.teamIds?.[teamIndex] ?? "";
                    const options = sportsTeams[selectedSport] ?? [];
                    const selectedTeamExists = options.some((team) => team.id === currentTeamId);
                    return (
                      <label className="cms-field small" key={teamIndex}>
                        <span>{teamIndex === 0 ? "First team" : "Second team"}</span>
                        <select
                          value={currentTeamId}
                          onChange={(event) => {
                            const teamIds = [block.teamIds?.[0] ?? "", block.teamIds?.[1] ?? ""];
                            teamIds[teamIndex] = event.target.value;
                            setBlock(index, { teamIds });
                          }}
                        >
                          <option value="">Select a team</option>
                          {!selectedTeamExists && currentTeamId && <option value={currentTeamId}>{currentTeamId}</option>}
                          {options.map((team) => <option value={team.id} key={team.id}>{team.name}</option>)}
                        </select>
                      </label>
                    );
                  })}
                  {sportsTeamsError && <p className="form-note error">{sportsTeamsError}</p>}
                </div>
              )}
              {block.layout === "market-pulse" && (
                <MarketSettings
                  config={block.marketConfig ?? defaultMarketConfig()}
                  onChange={(marketConfig) => setBlock(index, { marketConfig })}
                />
              )}
              {page !== "home" && block.layout !== "market-pulse" && !block.sportsWidgetType && (
                <section className="lm-structure-settings" aria-label="Block structure">
                  <div className="lm-fields">
                    <div className="lm-structure-control">
                      <span>Content structure</span>
                      <div className="lm-structure-options" role="radiogroup" aria-label="Content structure">
                        {([
                          ["single", "Single Section"],
                          ["tabbed", "Tabbed Subsections"],
                          ["stacked", "Stacked Subsections"],
                        ] as const).map(([value, label]) => (
                          <button
                            key={value}
                            type="button"
                            role="radio"
                            aria-checked={(block.structureType ?? "single") === value}
                            className={`lm-structure-option${(block.structureType ?? "single") === value ? " active" : ""}`}
                            onClick={() => setBlock(index, { structureType: value })}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="button outline lm-subsection-add"
                      disabled={(block.subsections?.length ?? 0) >= 12}
                      onClick={() => addSubsection(index)}
                    >
                      + Add Subsection
                    </button>
                  </div>
                  {(block.structureType ?? "single") !== "single" && (
                    <div className="lm-subsections">
                      <div className="lm-subsection-nav" role="tablist" aria-label={`${block.title} subsections`}>
                        {(block.subsections ?? []).map((subsection, subsectionIndex) => (
                          <button
                            key={subsection.id}
                            type="button"
                            role="tab"
                            aria-selected={activeSubsectionId === subsection.id}
                            className={activeSubsectionId === subsection.id ? "active" : ""}
                            onClick={() => setActiveSubsections((current) => ({
                              ...current,
                              [block.id]: subsection.id,
                            }))}
                          >
                            #{index + 1}.{subsectionIndex + 1} {subsection.title}
                          </button>
                        ))}
                      </div>
                      {(block.subsections ?? [])
                        .map((subsection, subsectionIndex) => ({ subsection, subsectionIndex }))
                        .filter(({ subsection }) => subsection.id === activeSubsectionId)
                        .map(({ subsection, subsectionIndex }) => (
                        <div className="lm-subsection" key={subsection.id}>
                          <div className="lm-subsection-head">
                            <strong>Subsection {subsectionIndex + 1}</strong>
                            <span className="lm-subsection-tools">
                              <button
                                type="button"
                                className="cat-move"
                                aria-label="Move subsection up"
                                disabled={subsectionIndex === 0}
                                onClick={() => moveSubsection(index, subsectionIndex, subsectionIndex - 1)}
                              >
                                ↑
                              </button>
                              <button
                                type="button"
                                className="cat-move"
                                aria-label="Move subsection down"
                                disabled={subsectionIndex === (block.subsections?.length ?? 0) - 1}
                                onClick={() => moveSubsection(index, subsectionIndex, subsectionIndex + 1)}
                              >
                                ↓
                              </button>
                            <button
                              type="button"
                              className="cat-delete"
                              onClick={() => removeSubsection(index, subsectionIndex)}
                            >
                              Remove
                            </button>
                            </span>
                          </div>
                          {layoutPicker(subsection.layout, (layout) => setSubsection(index, subsectionIndex, {
                            layout,
                            articleCount: layout === "market-pulse"
                              ? 0
                              : Math.max(subsection.articleCount, LAYOUTS[layout].ideal),
                          }))}
                          {subsection.layout === "market-pulse" && (
                            <MarketSettings
                              config={subsection.marketConfig ?? defaultMarketConfig()}
                              onChange={(marketConfig) => setSubsection(index, subsectionIndex, { marketConfig })}
                            />
                          )}
                          <div className="lm-fields">
                            <label className="cms-field small">
                              <span>Heading</span>
                              <input
                                value={subsection.title}
                                maxLength={60}
                                onChange={(event) => setSubsection(index, subsectionIndex, { title: event.target.value })}
                              />
                            </label>
                            {subsection.layout !== "market-pulse" && (
                              <>
                              <label className="cms-field small">
                                <span>Source</span>
                                <select
                                  value={subsection.source}
                                  onChange={(event) => setSubsection(index, subsectionIndex, {
                                    source: event.target.value as LayoutBlock["source"],
                                  })}
                                >
                                  {ARTICLE_SOURCES.map((source) => (
                                    <option key={source} value={source}>{SOURCE_LABELS[source]}</option>
                                  ))}
                                </select>
                              </label>
                              {subsection.source === "subsection" && (
                              <label className="cms-field small">
                                <span>Subsection filter</span>
                                <select
                                  value={subsection.subsectionSlug ?? ""}
                                  onChange={(event) => setSubsection(index, subsectionIndex, { subsectionSlug: event.target.value })}
                                >
                                  <option value="">Choose…</option>
                                  {subOptions.map((sub) => <option key={sub.slug} value={sub.slug}>{sub.name}</option>)}
                                </select>
                              </label>
                              )}
                            <label className="cms-field small">
                              <span>Max articles</span>
                              <input
                                type="number"
                                min={1}
                                max={24}
                                value={subsection.articleCount}
                                onChange={(event) => setSubsection(index, subsectionIndex, { articleCount: Number(event.target.value) })}
                              />
                            </label>
                              </>
                            )}
                            <label className="cms-switch">
                              <input
                                type="checkbox"
                                checked={subsection.enabled !== false}
                                onChange={(event) => setSubsection(index, subsectionIndex, { enabled: event.target.checked })}
                              />
                              <span className="switch" aria-hidden="true" /><span>Enabled</span>
                            </label>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}
              {block.homepageBlockType !== "markets" && block.homepageBlockType !== "morning-briefing" &&
                (block.homepageBlockType !== "following" || block.followingPresentation === "legacy") &&
                layoutPicker(block.layout, (layout) =>
                // Raise the count to the arrangement's ideal — a short count
                // would degrade to the fallback table at render time and the
                // picked layout would never show.
                setBlock(index, {
                  layout,
                  articleCount: layout === "market-pulse"
                    ? 0
                    : Math.max(block.articleCount, LAYOUTS[layout].ideal),
                }),
              )}
              {page === "home" && block.homepageBlockType === "following" && (
                <div className="lm-fields">
                  <label className="cms-field small">
                    <span>Following layout</span>
                    <select
                      value={block.followingPresentation ?? "featured-compact-list"}
                      onChange={(event) =>
                        setBlock(index, {
                          followingPresentation: event.target.value as LayoutBlock["followingPresentation"],
                        })
                      }
                    >
                      <option value="featured-compact-list">Featured + Compact List</option>
                      <option value="legacy">Existing article layout</option>
                    </select>
                  </label>
                  {block.followingPresentation !== "legacy" && (
                    <>
                      <label className="cms-field small">
                        <span>Maximum articles (up to 5)</span>
                        <input
                          type="number"
                          min={1}
                          max={5}
                          value={Math.min(block.articleCount || 5, 5)}
                          onChange={(event) =>
                            setBlock(index, {
                              articleCount: Math.min(Math.max(Number(event.target.value) || 1, 1), 5),
                            })
                          }
                        />
                      </label>
                      <label className="cms-switch">
                        <input
                          type="checkbox"
                          checked={block.followingFeatured !== false}
                          onChange={(event) => setBlock(index, { followingFeatured: event.target.checked })}
                        />
                        <span className="switch" aria-hidden="true" />
                        <span>Show featured article</span>
                      </label>
                      <label className="cms-switch">
                        <input
                          type="checkbox"
                          checked={block.followingFilters !== false}
                          onChange={(event) => setBlock(index, { followingFilters: event.target.checked })}
                        />
                        <span className="switch" aria-hidden="true" />
                        <span>Show feed filters</span>
                      </label>
                      <label className="cms-switch">
                        <input
                          type="checkbox"
                          checked={block.followingReasons !== false}
                          onChange={(event) => setBlock(index, { followingReasons: event.target.checked })}
                        />
                        <span className="switch" aria-hidden="true" />
                        <span>Show personalization reason</span>
                      </label>
                    </>
                  )}
                </div>
              )}
              <div className="lm-fields">
                {block.layout !== "market-pulse" && (
                  <>
                {page !== "home" && (
                <label className="cms-field small">
                  <span>Source</span>
                  <select
                    value={block.source}
                    onChange={(event) =>
                      setBlock(index, { source: event.target.value as LayoutBlock["source"] })
                    }
                  >
                    {ARTICLE_SOURCES.map((source) => (
                      <option key={source} value={source}>
                        {SOURCE_LABELS[source] ?? source}
                      </option>
                    ))}
                  </select>
                </label>
                )}
                {block.source === "subsection" && (
                  <label className="cms-field small">
                    <span>Subsection</span>
                    <select
                      value={block.subsectionSlug ?? ""}
                      onChange={(event) => setBlock(index, { subsectionSlug: event.target.value })}
                    >
                      <option value="">Choose…</option>
                      {subOptions.map((sub) => (
                        <option key={sub.slug} value={sub.slug}>
                          {sub.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {!(page === "home" &&
                  block.homepageBlockType === "following" &&
                  block.followingPresentation !== "legacy") && (
                  <label className="cms-field small">
                    <span>Max articles</span>
                    <input
                      type="number"
                      min={block.homepageBlockType === "markets" || block.homepageBlockType === "morning-briefing" ? 0 : 1}
                      max={24}
                      value={block.articleCount}
                      onChange={(event) =>
                        setBlock(index, { articleCount: Number(event.target.value) })
                      }
                    />
                  </label>
                )}
                <label className="cms-field small">
                  <span>Sort</span>
                  <select
                    value={block.sort ?? "newest"}
                    onChange={(event) =>
                      setBlock(index, { sort: event.target.value as LayoutBlock["sort"] })
                    }
                  >
                    {BLOCK_SORTS.map((sort) => (
                      <option key={sort} value={sort}>
                        {sort === "newest" ? "Newest first" : sort === "oldest" ? "Oldest first" : "Most read"}
                      </option>
                    ))}
                  </select>
                </label>
                {(block.source === "most-read" || block.sort === "most-read") && (
                  <label className="cms-field small">
                    <span>Time range (days, blank = all time)</span>
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={block.timeRangeDays ?? ""}
                      onChange={(event) =>
                        setBlock(index, {
                          timeRangeDays: event.target.value ? Number(event.target.value) : undefined,
                        })
                      }
                    />
                  </label>
                )}
                {(block.source === "featured" || block.source === "manual") && (
                  <label className="cms-field small lm-wide">
                    <span>Pinned article slugs (comma separated, shown first)</span>
                    <input
                      type="text"
                      value={(block.selectedArticles ?? []).join(", ")}
                      placeholder="e.g. monsoon-pact-signed, budget-2026"
                      onChange={(event) =>
                        setBlock(index, {
                          selectedArticles: event.target.value
                            .split(",")
                            .map((slug) => slug.trim())
                            .filter(Boolean),
                        })
                      }
                    />
                  </label>
                )}
                <label className="cms-field small">
                  <span>Minimum article count</span>
                  <input type="number" min={0} max={24} value={block.minArticleCount ?? 0}
                    onChange={(event) => setBlock(index, { minArticleCount: Number(event.target.value) })} />
                </label>
                <label className="cms-switch">
                  <input type="checkbox" checked={block.adaptiveFallback ?? false}
                    onChange={(event) => setBlock(index, { adaptiveFallback: event.target.checked })} />
                  <span className="switch" aria-hidden="true" /><span>Adaptive fallback</span>
                </label>
                <label className="cms-switch">
                  <input type="checkbox" checked={block.hideEmptyBlocks !== false}
                    onChange={(event) => setBlock(index, { hideEmptyBlocks: event.target.checked })} />
                  <span className="switch" aria-hidden="true" /><span>Hide empty blocks</span>
                </label>
                <label className="cms-switch">
                  <input type="checkbox" checked={block.excludePreviouslyDisplayedArticles !== false}
                    onChange={(event) => setBlock(index, { excludePreviouslyDisplayedArticles: event.target.checked })} />
                  <span className="switch" aria-hidden="true" /><span>Exclude articles shown earlier</span>
                </label>
                <label className="cms-field small">
                  <span>Image aspect ratio</span>
                  <select value={block.imageAspectRatio ?? "16/9"} onChange={(event) => setBlock(index, { imageAspectRatio: event.target.value as LayoutBlock["imageAspectRatio"] })}>
                    <option value="auto">Theme default</option><option value="16/9">16:9</option><option value="4/3">4:3</option><option value="3/2">3:2</option><option value="1/1">1:1</option>
                  </select>
                </label>
                <label className="cms-switch">
                  <input type="checkbox" checked={block.showDescription !== false}
                    onChange={(event) => setBlock(index, { showDescription: event.target.checked })} />
                  <span className="switch" aria-hidden="true" /><span>Show description</span>
                </label>
                <label className="cms-field small">
                  <span>Description line clamp</span>
                  <input type="number" min={1} max={8} value={block.descriptionLineClamp ?? ""}
                    onChange={(event) => setBlock(index, { descriptionLineClamp: event.target.value ? Number(event.target.value) : undefined })} />
                </label>
                <label className="cms-switch">
                  <input type="checkbox" checked={block.showAuthor !== false}
                    onChange={(event) => setBlock(index, { showAuthor: event.target.checked })} />
                  <span className="switch" aria-hidden="true" /><span>Show author</span>
                </label>
                <label className="cms-switch">
                  <input type="checkbox" checked={block.showReadingTime !== false}
                    onChange={(event) => setBlock(index, { showReadingTime: event.target.checked })} />
                  <span className="switch" aria-hidden="true" /><span>Show reading time</span>
                </label>
                  </>
                )}
                <label className="cms-field small">
                  <span>Section background</span>
                  <select value={block.sectionBackground ?? "default"} onChange={(event) => setBlock(index, { sectionBackground: event.target.value as LayoutBlock["sectionBackground"] })}>
                    <option value="default">Theme default</option><option value="surface">Surface</option><option value="muted">Muted</option><option value="crimson">Crimson</option><option value="dark">Dark</option>
                  </select>
                </label>
                <label className="cms-field small">
                  <span>Section spacing</span>
                  <select value={block.sectionSpacing ?? "normal"} onChange={(event) => setBlock(index, { sectionSpacing: event.target.value as LayoutBlock["sectionSpacing"] })}>
                    <option value="compact">Compact</option><option value="normal">Normal</option><option value="relaxed">Relaxed</option>
                  </select>
                </label>
                <label className="cms-field small">
                  <span>Device visibility</span>
                  <select value={block.deviceVisibility ?? "all"} onChange={(event) => setBlock(index, { deviceVisibility: event.target.value as LayoutBlock["deviceVisibility"] })}>
                    <option value="all">All devices</option><option value="desktop">Desktop only</option><option value="tablet">Tablet only</option><option value="mobile">Mobile only</option>
                  </select>
                </label>
                {block.layout !== "market-pulse" && block.source === "all" && (
                  <>
                    <label className="cms-switch">
                      <input type="checkbox" checked={block.paginationEnabled !== false}
                        onChange={(event) => setBlock(index, { paginationEnabled: event.target.checked })} />
                      <span className="switch" aria-hidden="true" /><span>Enable pagination</span>
                    </label>
                    <label className="cms-field small">
                      <span>Page size</span>
                      <input type="number" min={1} max={50} value={block.pageSize ?? block.articleCount}
                        onChange={(event) => setBlock(index, { pageSize: Number(event.target.value) })} />
                    </label>
                  </>
                )}
              </div>
            </div>
            )}
          </div>
          );
        })}

        <button type="button" className="button outline lm-add" onClick={addBlock}>
          + Add block
        </button>
      </div>

      <section className="lm-collections" aria-label="Subsection collections">
        <div className="section-head">
          <h2>Subsection collections</h2>
        </div>
        <div className="lm-block">
          <div className="lm-block-head">
            <label className="cms-switch">
              <input
                type="checkbox"
                checked={draft.collections.enabled}
                onChange={(event) => setCollections({ enabled: event.target.checked })}
              />
              <span className="switch" aria-hidden="true" />
              <span>
                Auto collections <em>Featured subsections get their own block</em>
              </span>
            </label>
          </div>
          {draft.collections.enabled && (
            <div className="lm-block-body">
              {layoutPicker(draft.collections.layout, (layout) =>
                setCollections({
                  layout,
                  articleCount: Math.max(
                    draft.collections.articleCount,
                    LAYOUTS[layout].ideal,
                  ),
                }),
              )}
              <div className="lm-fields">
                <label className="cms-field small">
                  <span>Max collections</span>
                  <input
                    type="number"
                    min={1}
                    max={8}
                    value={draft.collections.max}
                    onChange={(event) => setCollections({ max: Number(event.target.value) })}
                  />
                </label>
                <label className="cms-field small">
                  <span>Articles each</span>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={draft.collections.articleCount}
                    onChange={(event) => setCollections({ articleCount: Number(event.target.value) })}
                  />
                </label>
                <label className="cms-field small">
                  <span>Position (display order)</span>
                  <input
                    type="number"
                    min={0}
                    max={99}
                    value={draft.collections.displayOrder}
                    onChange={(event) => setCollections({ displayOrder: Number(event.target.value) })}
                  />
                </label>
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="lm-preview-wrap" aria-label="Preview">
        <div className="section-head">
          <h2>Preview</h2>
          <div className="lm-viewports" role="radiogroup" aria-label="Viewport">
            {(["desktop", "tablet", "mobile"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={viewport === mode}
                className={`cat-flag${viewport === mode ? " on" : ""}`}
                onClick={() => setViewport(mode)}
              >
                {mode[0].toUpperCase() + mode.slice(1)}
              </button>
            ))}
          </div>
        </div>
        {preview || pagePreview ? (
          <>
            <div
              className={`lm-preview lm-${viewport}`}
              style={{ maxWidth: viewport === "mobile" ? 400 : viewport === "tablet" ? 780 : "none" }}
            >
              {pagePreview ? pagePreview.blocks.map((block) => {
                if (block.homepageBlockType === "markets" || block.homepageBlockType === "morning-briefing") {
                  return <div key={block.id} className="section-block"><h2>{block.title}</h2><p className="side-note">Specialized homepage component preview.</p></div>;
                }
                const count = Math.min(previewCount, block.articleCount || previewCount);
                return (
                  <SectionBlock key={block.id} title={block.title} layout={block.layout}
                    articles={pagePreview.articles.slice(0, count)}
                    block={{ ...block, hideEmptyBlocks: false }} />
                );
              }                            ) : preview?.blocks.map((resolved) => renderPreviewBlock(resolved))}
              {preview?.feed && (
                <SectionBlock
                  title={preview.feed.block.title}
                  layout={preview.feed.block.layout}
                  articles={preview.feed.articles}
                  block={{ ...preview.feed.block, hideEmptyBlocks: false }}
                />
              )}
              {preview && !preview.blocks.length && !preview.feed?.articles.length && (
                <p className="side-note">No published stories to preview yet.</p>
              )}
              {pagePreview && previewCount === 0 && <p className="side-note">No published stories to preview yet.</p>}
            </div>
            {emptyPreviewBlocks.length > 0 && (
              <p className="side-note">
                {emptyPreviewBlocks.length === 1 ? "1 block has" : `${emptyPreviewBlocks.length} blocks have`}{" "}
                no stories ({emptyPreviewBlocks.map((block) => block.title).join(", ")}). Check its
                minimum article count and empty-block setting.
              </p>
            )}
          </>
        ) : (
          <p className="side-note">
            Press “Preview” to render this draft with live articles.
          </p>
        )}
      </section>
    </div>
  );
}
